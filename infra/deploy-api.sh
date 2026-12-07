#!/usr/bin/env bash
# Publicação da API (tarefas 5.2 e 5.3): preflight de armazenamento, build por
# digest, Job de migração com Neon Direct e promoção da candidata sem tráfego.
# Os smokes e o resumo entram na tarefa 5.4 e falham aqui com diagnóstico
# explícito até lá.
#
# Uso: bash infra/deploy-api.sh <comando> [argumento]
#   preflight          valida a margem do Artifact Registry antes do build
#   build              reusa o digest do SHA; senão exporta o OCI, mede o
#                      arquivo, bloqueia acima do limite e publica o MESMO OCI
#   release            atualiza o Job com a conexão Direct, aguarda a migração,
#                      publica a candidata com escala zero e promove por revisão
#   smoke <destino>    smoke de prontidão (tarefa 5.4)
#   summary            resumo da publicação (tarefa 5.4)
#
# A interface é por variáveis de ambiente. Nenhum valor de segredo é lido: as
# referências .../versions/N seguem para o Cloud Run em --set-secrets.

set -euo pipefail

DOCKERFILE="apps/api/Dockerfile"
BUILD_CONTEXT="apps/api"
PLATFORM="linux/amd64"
WORK_DIR=""
PROBE_LOG=""
PREVIOUS_REVISION=""
CANDIDATE_REVISION=""
SERVICE_SECRETS=""

cleanup() {
  if [ -n "${WORK_DIR}" ]; then
    rm -rf "${WORK_DIR}"
  fi
  if [ -n "${PROBE_LOG}" ]; then
    rm -f "${PROBE_LOG}"
  fi
}

trap cleanup EXIT

log() {
  printf '%s\n' "$*" >&2
}

fail() {
  local marker="$1"
  shift
  printf '%s: %s\n' "${marker}" "$*" >&2
  exit 1
}

pending() {
  local task="$1"
  shift
  printf 'PENDING_TASK_%s: %s\n' "${task}" "$*" >&2
  exit 3
}

set_output() {
  if [ -n "${GITHUB_OUTPUT:-}" ]; then
    printf '%s=%s\n' "$1" "$2" >> "${GITHUB_OUTPUT}"
  fi
}

require_vars() {
  local name
  for name in "$@"; do
    if [ -z "${!name:-}" ]; then
      fail "CONFIG_MISSING" "a variável ${name} é obrigatória para o comando ${COMMAND}."
    fi
  done
}

require_bytes() {
  local name="$1"
  local value="${!name:-}"
  case "${value}" in
    '' | *[!0-9]*)
      fail "CONFIG_INVALID" "${name} deve ser um inteiro de bytes, recebido '${value}'."
      ;;
  esac
}

is_digest() {
  [[ "${1:-}" =~ ^sha256:[0-9a-f]{64}$ ]]
}

emit_env() {
  if [ -n "${GITHUB_ENV:-}" ]; then
    printf '%s=%s\n' "$1" "$2" >> "${GITHUB_ENV}"
  fi
}

# Só referências versionadas entram em --set-secrets: nada de latest e nada de
# valor bruto de segredo.
is_secret_ref() {
  [[ "${1:-}" =~ ^projects/[^/]+/secrets/[^/]+/versions/[0-9]+$ ]]
}

require_secret_ref() {
  local name="$1"
  local value="${!name:-}"
  if [ -z "${value}" ]; then
    fail "CONFIG_MISSING" "a variável ${name} é obrigatória para a fase ${PHASE}."
  fi
  if ! is_secret_ref "${value}"; then
    fail "INVALID_SECRET_REF" "${name} deve ser projects/<projeto>/secrets/<recurso>/versions/<numero>, com versão numérica; recebido '${value}'."
  fi
}

preflight() {
  require_vars ARTIFACT_REPOSITORY_BYTES IMAGE_COMPRESSED_BYTES STORAGE_LIMIT_BYTES
  # ARTIFACT_REPOSITORY_BYTES é a ocupação total do repositório e já inclui o
  # que aguarda a limpeza assíncrona. PENDING_CLEANUP_BYTES só recebe bytes que
  # ainda não estejam nessa medição, para não contar o mesmo artefato duas vezes.
  PENDING_CLEANUP_BYTES="${PENDING_CLEANUP_BYTES:-0}"
  require_bytes ARTIFACT_REPOSITORY_BYTES
  require_bytes IMAGE_COMPRESSED_BYTES
  require_bytes PENDING_CLEANUP_BYTES
  require_bytes STORAGE_LIMIT_BYTES
  local total=$((ARTIFACT_REPOSITORY_BYTES + IMAGE_COMPRESSED_BYTES + PENDING_CLEANUP_BYTES))
  if [ "${total}" -gt "${STORAGE_LIMIT_BYTES}" ]; then
    fail "IMAGE_QUOTA_EXCEEDED" "o repositório ficaria com ${total} bytes (${ARTIFACT_REPOSITORY_BYTES} ocupados + ${IMAGE_COMPRESSED_BYTES} da imagem estimada + ${PENDING_CLEANUP_BYTES} ainda fora da medição), acima do limite de ${STORAGE_LIMIT_BYTES} bytes. O build e o push não foram iniciados."
  fi
  local margin=$((STORAGE_LIMIT_BYTES - total))
  log "Preflight de armazenamento ok: ${total} de ${STORAGE_LIMIT_BYTES} bytes, margem de ${margin}."
  set_output "total_bytes" "${total}"
  set_output "margin_bytes" "${margin}"
}

emit_digest() {
  local digest="$1"
  local reference="$2"
  set_output "digest" "${digest}"
  set_output "image" "${reference}"
  printf '%s\n' "${digest}"
}

export_oci() {
  local reference="$1"
  local archive="$2"
  log "Exportando o OCI de ${reference} em ${archive}."
  docker buildx build \
    --platform "${PLATFORM}" \
    --file "${DOCKERFILE}" \
    --tag "${reference}" \
    --output "type=oci,dest=${archive}" \
    "${BUILD_CONTEXT}" 1>&2
  if [ ! -f "${archive}" ]; then
    fail "EXPORT_MISSING" "o build de ${reference} não gerou ${archive}; o push foi bloqueado."
  fi
}

build_and_publish() {
  local reference="$1"
  local archive="${WORK_DIR}/image.tar"
  local digest_file="${WORK_DIR}/digest.txt"
  local archive_bytes digest total margin
  require_vars ARTIFACT_REPOSITORY_BYTES STORAGE_LIMIT_BYTES
  PENDING_CLEANUP_BYTES="${PENDING_CLEANUP_BYTES:-0}"
  require_bytes ARTIFACT_REPOSITORY_BYTES
  require_bytes STORAGE_LIMIT_BYTES
  require_bytes PENDING_CLEANUP_BYTES
  if ! command -v skopeo >/dev/null 2>&1; then
    fail "TOOL_MISSING" "skopeo não está no PATH; o push exige copiar o OCI medido sem segundo build."
  fi
  export_oci "${reference}" "${archive}"
  # O tar OCI já carrega os blobs comprimidos pelo exporter: medir o arquivo é
  # o limite superior da ocupação, sem recomprimir o que já está comprimido.
  archive_bytes="$(wc -c < "${archive}" | tr -d ' ')"
  require_bytes archive_bytes
  total=$((ARTIFACT_REPOSITORY_BYTES + archive_bytes + PENDING_CLEANUP_BYTES))
  if [ "${total}" -gt "${STORAGE_LIMIT_BYTES}" ]; then
    fail "IMAGE_QUOTA_EXCEEDED" "o OCI de ${reference} tem ${archive_bytes} bytes e o repositório ocupa ${ARTIFACT_REPOSITORY_BYTES} (+${PENDING_CLEANUP_BYTES} ainda fora da medição), total ${total} acima do limite de ${STORAGE_LIMIT_BYTES} bytes. O push não foi iniciado."
  fi
  margin=$((STORAGE_LIMIT_BYTES - total))
  log "OCI medido: ${archive_bytes} bytes; total ${total} de ${STORAGE_LIMIT_BYTES}, margem de ${margin}."
  skopeo copy --preserve-digests --digestfile "${digest_file}" "oci-archive:${archive}" "docker://${reference}"
  digest="$(tr -d '\r\n' < "${digest_file}")"
  if ! is_digest "${digest}"; then
    fail "DIGEST_MISSING" "a cópia de ${reference} não informou um digest sha256 com 64 hex em ${digest_file}."
  fi
  log "Imagem publicada: ${reference} (${digest})."
  emit_digest "${digest}" "${reference}"
}

build() {
  require_vars PROJECT_ID REGION IMAGE_URI COMMIT_SHA
  local commit="${COMMIT_SHA}"
  case "${commit}" in
    *[!0-9a-f]*)
      fail "INVALID_COMMIT" "COMMIT_SHA deve ser hexadecimal minúsculo, recebido '${commit}'."
      ;;
  esac
  if [ "${#commit}" -ne 40 ]; then
    fail "INVALID_COMMIT" "COMMIT_SHA deve ter 40 caracteres, recebido ${#commit}."
  fi
  local tag="${IMAGE_TAG:-sha-${commit}}"
  case "${tag}" in
    latest)
      fail "INVALID_TAG" "a tag latest é proibida; use a tag derivada do SHA."
      ;;
  esac
  local reference="${IMAGE_URI}:${tag}"
  local digest

  # Pré-checagem de reuso, separada da reserva de bytes: um digest já publicado
  # para este SHA é devolvido sem exportar, medir, reservar espaço ou enviar.
  PROBE_LOG="$(mktemp)"
  if digest="$(gcloud artifacts docker images describe "${reference}" --project "${PROJECT_ID}" --format='value(image_summary.digest)' 2>"${PROBE_LOG}")"; then
    if [ -z "${digest}" ]; then
      fail "REGISTRY_ANSWER_INVALID" "a consulta de ${reference} respondeu sem digest e sem NOT_FOUND."
    fi
    if ! is_digest "${digest}"; then
      fail "INVALID_DIGEST" "o registry devolveu '${digest}' para ${reference}; esperava sha256 com 64 hex."
    fi
    log "Digest já publicado para ${reference} (${digest}); reusando sem reservar imagem nova."
    emit_digest "${digest}" "${reference}"
    return 0
  fi
  if ! grep -qi 'NOT_FOUND' "${PROBE_LOG}"; then
    local detail
    detail="$(tr -d '\r\n' < "${PROBE_LOG}")"
    fail "REGISTRY_ACCESS_FAILED" "não foi possível consultar ${reference} para decidir entre reuso e build: ${detail}"
  fi

  WORK_DIR="$(mktemp -d)"
  log "Nenhum digest publicado para ${reference}; o push exige a medição do OCI."
  build_and_publish "${reference}"
}

# ---------------------------------------------------------------------------
# Release: migração com Direct e promoção da revisão candidata (tarefa 5.3)
# ---------------------------------------------------------------------------

# Matriz de fases do serviço (spec production-deployment, "Referências e ciclo
# de vida dos segredos"). O Job fica fora daqui: recebe só a conexão Direct.
#   bootstrap            Pooled, PFX, senha do PFX, código de setup
#   remove-admin-setup   Pooled, PFX e senha do PFX, sem código de setup
#   production           igual à remoção do setup, com Mercado Pago quando houver
# O segredo do Scheduler é comum às três fases e mantém o POST dedicado ativo.
# O bundle do Mercado Pago só entra fora do setup: no bootstrap o Pix continua
# sem credenciais de produção.
build_service_secrets() {
  require_secret_ref SECRET_DB_POOLED
  require_secret_ref SECRET_PFX
  require_secret_ref SECRET_PFX_PASSWORD
  local entries=(
    "ConnectionStrings__Default=${SECRET_DB_POOLED}"
    "DataProtection__CertificateBase64=${SECRET_PFX}"
    "DataProtection__CertificatePassword=${SECRET_PFX_PASSWORD}"
  )
  if [ "${PHASE}" = "bootstrap" ]; then
    require_secret_ref SECRET_SETUP_CODE
    entries+=("Seed__AdminSetupCode=${SECRET_SETUP_CODE}")
  fi
  if [ -n "${SECRET_SCHEDULER:-}" ]; then
    require_secret_ref SECRET_SCHEDULER
    entries+=("RegistrationSchedule__TriggerSecret=${SECRET_SCHEDULER}")
  fi
  if [ -n "${SECRET_MERCADOPAGO:-}" ]; then
    if [ "${PHASE}" = "bootstrap" ]; then
      # O setup mantém Pix sem credenciais de produção; a versão entra na
      # operação, quando a tarifa da conta permitir Pix a custo zero.
      log "Fase bootstrap: a referência do Mercado Pago é ignorada; Pix fica pendente até a operação."
    else
      require_secret_ref SECRET_MERCADOPAGO
      entries+=("MercadoPago__CredentialsJson=${SECRET_MERCADOPAGO}")
    fi
  fi
  if [ "${#entries[@]}" -gt 6 ]; then
    fail "SECRET_MATRIX_EXCEEDED" "a fase ${PHASE} levaria ${#entries[@]} referências ao serviço; o teto da instalação é seis."
  fi
  local IFS=','
  SERVICE_SECRETS="${entries[*]}"
}

capture_previous_revision() {
  PREVIOUS_REVISION=""
  local error_log detail output
  error_log="$(mktemp)"
  if output="$(gcloud run services describe "${SERVICE_NAME}" \
    --project "${PROJECT_ID}" \
    --region "${REGION}" \
    --format='value(status.traffic[0].revisionName)' 2>"${error_log}")"; then
    PREVIOUS_REVISION="$(printf '%s' "${output}" | tr -d '\r\n')"
  else
    detail="$(tr -d '\r\n' < "${error_log}")"
    rm -f "${error_log}"
    case "${detail}" in
      *NOT_FOUND* | *"not found"* | *"NOT FOUND"*)
        # Primeiro deploy: o serviço ainda não tem revisão servindo tráfego.
        PREVIOUS_REVISION=""
        ;;
      *)
        fail "REVISION_LOOKUP_FAILED" "não foi possível ler a revisão atual de ${SERVICE_NAME}: ${detail}"
        ;;
    esac
  fi
  rm -f "${error_log}"
}

update_migration_job() {
  # O Job executa a migração com o digest exato da candidata e enxerga somente a
  # conexão Direct. Uma tarefa, sem retentativa automática e com prazo finito.
  if ! gcloud run jobs deploy "${JOB_NAME}" \
    --project "${PROJECT_ID}" \
    --region "${REGION}" \
    --image "${IMAGE_URI}@${IMAGE_DIGEST}" \
    --args=--migrate-only \
    --tasks=1 \
    --max-retries=0 \
    --task-timeout=600s \
    --set-secrets "ConnectionStrings__Default=${SECRET_DB_DIRECT}" \
    --quiet; then
    fail "JOB_UPDATE_FAILED" "não foi possível preparar o Job ${JOB_NAME} com a conexão Direct; a migração não foi executada."
  fi
}

execute_migration() {
  # --wait é obrigatório: o tráfego só pode mudar depois do sucesso do Job.
  if ! gcloud run jobs execute "${JOB_NAME}" \
    --project "${PROJECT_ID}" \
    --region "${REGION}" \
    --wait; then
    fail "MIGRATION_FAILED" "o Job ${JOB_NAME} falhou ou excedeu o prazo; a revisão candidata não foi publicada e o tráfego continua na revisão anterior."
  fi
}

deploy_candidate() {
  local ingress_args=()
  if [ "${PHASE}" = "bootstrap" ]; then
    # O cutover do primeiro deploy abre o ingress externo, já configurado como
    # público no provisionamento, somente depois da migração.
    ingress_args=(--ingress=all)
  fi
  if ! CANDIDATE_REVISION="$(gcloud run deploy "${SERVICE_NAME}" \
    --project "${PROJECT_ID}" \
    --region "${REGION}" \
    --image "${IMAGE_URI}@${IMAGE_DIGEST}" \
    --no-traffic \
    --cpu-throttling \
    --min-instances=0 \
    --max-instances=2 \
    --set-secrets "${SERVICE_SECRETS}" \
    --update-env-vars=Database__InitializeOnStartup=false \
    --format='value(status.latestCreatedRevisionName)' \
    ${ingress_args[@]+"${ingress_args[@]}"})"; then
    fail "DEPLOY_FAILED" "não foi possível criar a revisão candidata de ${SERVICE_NAME} sem tráfego; o tráfego não foi alterado."
  fi
  CANDIDATE_REVISION="$(printf '%s' "${CANDIDATE_REVISION}" | tr -d '\r\n')"
  if [ -z "${CANDIDATE_REVISION}" ]; then
    fail "CANDIDATE_MISSING" "a publicação de ${SERVICE_NAME} não informou a revisão criada; o tráfego não foi alterado."
  fi
}

promote_candidate() {
  if ! gcloud run services update-traffic "${SERVICE_NAME}" \
    --project "${PROJECT_ID}" \
    --region "${REGION}" \
    --to-revisions="${CANDIDATE_REVISION}=100"; then
    fail "TRAFFIC_FAILED" "não foi possível mover 100% do tráfego para ${CANDIDATE_REVISION}; a revisão anterior continua servindo."
  fi
}

release() {
  case "${PHASE:-}" in
    bootstrap | remove-admin-setup | production) ;;
    "")
      fail "INVALID_PHASE" "PHASE é obrigatória: bootstrap, remove-admin-setup ou production."
      ;;
    *)
      fail "INVALID_PHASE" "PHASE '${PHASE}' não existe; use bootstrap, remove-admin-setup ou production."
      ;;
  esac
  require_vars COMMIT_SHA LATEST_COMMIT_SHA
  if [ "${#COMMIT_SHA}" -ne 40 ]; then
    fail "INVALID_COMMIT" "COMMIT_SHA deve ter 40 caracteres, recebido ${#COMMIT_SHA}."
  fi
  # Um run atrasado não pode migrar nem promover: o topo da main já é outro.
  if [ "${COMMIT_SHA}" != "${LATEST_COMMIT_SHA}" ]; then
    fail "STALE_RUN" "o run do commit ${COMMIT_SHA} ficou atrás da main (${LATEST_COMMIT_SHA}); nada foi migrado nem promovido."
  fi
  require_vars PROJECT_ID REGION SERVICE_NAME JOB_NAME IMAGE_URI IMAGE_DIGEST SECRET_DB_DIRECT
  if ! is_digest "${IMAGE_DIGEST}"; then
    fail "INVALID_DIGEST" "IMAGE_DIGEST deve ser o sha256 de 64 hex do build; recebido '${IMAGE_DIGEST}'."
  fi
  local image_tail="${IMAGE_URI##*/}"
  case "${image_tail}" in
    "" | *@* | *:*)
      fail "INVALID_IMAGE" "IMAGE_URI deve ser o repositório sem tag nem digest; recebido '${IMAGE_URI}'."
      ;;
  esac
  if ! is_secret_ref "${SECRET_DB_DIRECT}"; then
    fail "INVALID_SECRET_REF" "SECRET_DB_DIRECT deve ser projects/<projeto>/secrets/<recurso>/versions/<numero>; recebido '${SECRET_DB_DIRECT}'."
  fi

  build_service_secrets
  capture_previous_revision
  update_migration_job
  execute_migration
  deploy_candidate
  promote_candidate
  emit_env "PREVIOUS_REVISION" "${PREVIOUS_REVISION}"
  emit_env "CANDIDATE_REVISION" "${CANDIDATE_REVISION}"
  emit_env "IMAGE_DIGEST" "${IMAGE_DIGEST}"
  log "Migração concluída com ${JOB_NAME}; 100% do tráfego de ${SERVICE_NAME} foi para ${CANDIDATE_REVISION} (anterior: ${PREVIOUS_REVISION:-primeiro deploy})."
}

usage() {
  cat <<'USAGE'
uso: bash infra/deploy-api.sh <comando> [argumento]

comandos:
  preflight   valida a margem do Artifact Registry antes do build
  build       reusa o digest do SHA; senão exporta o OCI, mede o arquivo e
              bloqueia acima do limite antes de publicar o mesmo OCI
  release      atualiza o Job com a conexão Direct, aguarda a migração,
               publica a candidata com escala zero e promove por revisão
  smoke       smoke de prontidão: cloud-run ou vercel (tarefa 5.4)
  summary     resumo da publicação (tarefa 5.4)
USAGE
}

COMMAND="${1:-}"
case "${COMMAND}" in
  preflight)
    preflight
    ;;
  build)
    build
    ;;
  release)
    release
    ;;
  smoke)
    case "${2:-}" in
      cloud-run | vercel)
        pending 5_4 "o smoke ${2} roda na tarefa 5.4; o preflight e o build por digest já estão disponíveis."
        ;;
      *)
        fail "USAGE" "informe o destino do smoke: cloud-run ou vercel."
        ;;
    esac
    ;;
  summary)
    pending 5_4 "o resumo da publicação roda na tarefa 5.4."
    ;;
  help | -h | --help)
    usage
    ;;
  *)
    usage >&2
    exit 2
    ;;
esac
