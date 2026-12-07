#!/usr/bin/env bash
# Publicação da API (tarefas 5.2 a 5.4): preflight de armazenamento, build por
# digest, Job de migração com Neon Direct, promoção da candidata sem tráfego e
# smokes de prontidão nos dois destinos, com resumo do run para o rollback.
#
# Uso: bash infra/deploy-api.sh <comando> [argumento]
#   preflight          valida a margem do Artifact Registry antes do build
#   build              reusa o digest do SHA; senão exporta o OCI, mede o
#                      arquivo, bloqueia acima do limite e publica o MESMO OCI
#   release [migrate|promote|cutover]
#                      atualiza o Job com a conexão Direct e aguarda a migração;
#                      promote publica a candidata sem tráfego; cutover move
#                      100% à revisão exata; sem etapa roda as três
#   smoke <destino>    GET /health/ready em cloud-run ou vercel, com retentativa
#                      curta para cold start, orçamento total finito; só aceita
#                      200 com corpo Healthy
#   summary            resumo do run com revisões, digest, commit e os destinos
#
# A interface é por variáveis de ambiente. Nenhum valor de segredo é lido: as
# referências .../versions/N são validadas e convertidas para a forma da CLI do
# Cloud Run (projects/<projeto>/secrets/<recurso>:<numero>) antes de --set-secrets.

set -euo pipefail

DOCKERFILE="apps/api/Dockerfile"
BUILD_CONTEXT="apps/api"
PLATFORM="linux/amd64"
WORK_DIR=""
PROBE_LOG=""
SMOKE_BODY=""
PREVIOUS_REVISION="${PREVIOUS_REVISION:-}"
CANDIDATE_REVISION="${CANDIDATE_REVISION:-}"
SERVICE_SECRETS=""

cleanup() {
  if [ -n "${WORK_DIR}" ]; then
    rm -rf "${WORK_DIR}"
  fi
  if [ -n "${PROBE_LOG}" ]; then
    rm -f "${PROBE_LOG}"
  fi
  if [ -n "${SMOKE_BODY}" ] && [ -f "${SMOKE_BODY}" ]; then
    rm -f "${SMOKE_BODY}"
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

# As variáveis de entrada usam a forma versionada completa
# projects/<projeto>/secrets/<recurso>/versions/<numero>. A CLI do Cloud Run em
# --set-secrets recebe SECRET_NAME:VERSION ou, para segredo qualificado por
# projeto, projects/<projeto>/secrets/<recurso>:<numero>; a conversão abaixo
# prende a versão numérica na revisão publicada. Referências não são valores, e
# nenhuma mensagem de erro repete o conteúdo recebido.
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
    fail "INVALID_SECRET_REF" "${name} deve ser projects/<projeto>/secrets/<recurso>/versions/<numero>, com versão numérica e sem latest."
  fi
}

# Converte a referência completa validada (projects/P/secrets/S/versions/N) para
# a forma aceita pela CLI do Cloud Run em --set-secrets: projects/P/secrets/S:N.
# A versão numérica fica presa na revisão publicada.
secret_ref_to_cli() {
  local ref="$1"
  printf '%s:%s' "${ref%/versions/*}" "${ref##*/versions/}"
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
# O bundle do Mercado Pago só entra em production: no setup e na remoção do
# setup o Pix continua sem credenciais de produção.
build_service_secrets() {
  require_secret_ref SECRET_DB_POOLED
  require_secret_ref SECRET_PFX
  require_secret_ref SECRET_PFX_PASSWORD
  local entries=(
    "ConnectionStrings__Default=$(secret_ref_to_cli "${SECRET_DB_POOLED}")"
    "DataProtection__CertificateBase64=$(secret_ref_to_cli "${SECRET_PFX}")"
    "DataProtection__CertificatePassword=$(secret_ref_to_cli "${SECRET_PFX_PASSWORD}")"
  )
  if [ "${PHASE}" = "bootstrap" ]; then
    require_secret_ref SECRET_SETUP_CODE
    entries+=("Seed__AdminSetupCode=$(secret_ref_to_cli "${SECRET_SETUP_CODE}")")
  fi
  # O segredo do Scheduler é comum às três fases e mantém o POST dedicado ativo.
  require_secret_ref SECRET_SCHEDULER
  entries+=("RegistrationSchedule__TriggerSecret=$(secret_ref_to_cli "${SECRET_SCHEDULER}")")
  if [ -n "${SECRET_MERCADOPAGO:-}" ]; then
    if [ "${PHASE}" = "production" ]; then
      require_secret_ref SECRET_MERCADOPAGO
      entries+=("MercadoPago__CredentialsJson=$(secret_ref_to_cli "${SECRET_MERCADOPAGO}")")
    else
      log "Fase ${PHASE}: a referência do Mercado Pago é ignorada; o bundle só entra em production."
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
  # Lê a revisão que está servindo tráfego antes de qualquer mudança. O deploy
  # da candidata usa --no-traffic e o corte referencia a revisão exata, então a
  # anterior continua existindo (o Cloud Run não a apaga) e elegível a rollback.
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
  # Seed__AdminPhone é configuração operacional, nunca segredo nem log.
  if ! gcloud run jobs deploy "${JOB_NAME}" \
    --project "${PROJECT_ID}" \
    --region "${REGION}" \
    --image "${IMAGE_URI}@${IMAGE_DIGEST}" \
    --args=--migrate-only \
    --tasks=1 \
    --max-retries=0 \
    --task-timeout=600s \
    --set-secrets "ConnectionStrings__Default=$(secret_ref_to_cli "${SECRET_DB_DIRECT}")" \
    --update-env-vars "Seed__AdminPhone=${SEED_ADMIN_PHONE}" \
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
  # Identificadores públicos do job único do Scheduler. A configuração é
  # opcional para preservar dev e o harness offline; quando o job é informado,
  # projeto e região também são obrigatórios. Nenhum valor sensível entra aqui:
  # o segredo do gatilho continua exclusivamente em --set-secrets.
  local scheduler_env=""
  if [ -n "${CLOUD_SCHEDULER_JOB:-}" ]; then
    local scheduler_project="${GCP_PROJECT_ID:-${PROJECT_ID:-}}"
    local scheduler_region="${GCP_REGION:-${REGION:-}}"
    if [ -z "${scheduler_project}" ] || [ -z "${scheduler_region}" ]; then
      fail "CONFIG_MISSING" "GCP_PROJECT_ID e GCP_REGION são obrigatórios quando CLOUD_SCHEDULER_JOB está definido."
    fi
    scheduler_env=",RegistrationSchedule__Scheduler__ProjectId=${scheduler_project},RegistrationSchedule__Scheduler__Location=${scheduler_region},RegistrationSchedule__Scheduler__JobName=${CLOUD_SCHEDULER_JOB}"
  fi

  # gcloud run deploy é síncrono: sem --async, ele só retorna quando a revisão
  # fica pronta (readiness de revisão). A saúde HTTP /health/ready é a tarefa 5.4.
  if ! CANDIDATE_REVISION="$(gcloud run deploy "${SERVICE_NAME}" \
    --project "${PROJECT_ID}" \
    --region "${REGION}" \
    --image "${IMAGE_URI}@${IMAGE_DIGEST}" \
    --no-traffic \
    --cpu-throttling \
    --min-instances=0 \
    --max-instances=2 \
    --min=0 \
    --max=2 \
    --set-secrets "${SERVICE_SECRETS}" \
    --update-env-vars="Database__InitializeOnStartup=false,RegistrationSchedule__WorkerEnabled=false,Seed__AdminPhone=${SEED_ADMIN_PHONE}${scheduler_env}" \
    --format='value(status.latestCreatedRevisionName)')"; then
    fail "DEPLOY_FAILED" "não foi possível criar a revisão candidata de ${SERVICE_NAME} sem tráfego; o tráfego não foi alterado."
  fi
  CANDIDATE_REVISION="$(printf '%s' "${CANDIDATE_REVISION}" | tr -d '\r\n')"
  if [ -z "${CANDIDATE_REVISION}" ]; then
    fail "CANDIDATE_MISSING" "a publicação de ${SERVICE_NAME} não informou a revisão criada; o tráfego não foi alterado."
  fi
}

# O provisionamento reserva a URL com ingress interno. No primeiro deploy, o
# acesso externo só abre depois da migração e da candidata pronta, imediatamente
# antes do corte de tráfego; a revisão anterior continua servindo até lá.
open_bootstrap_ingress() {
  if ! gcloud run services update "${SERVICE_NAME}" \
    --project "${PROJECT_ID}" \
    --region "${REGION}" \
    --ingress=all \
    --quiet; then
    fail "INGRESS_FAILED" "não foi possível abrir o ingress externo de ${SERVICE_NAME}; o tráfego não foi alterado."
  fi
}

promote_candidate() {
  if ! gcloud run services update-traffic "${SERVICE_NAME}" \
    --project "${PROJECT_ID}" \
    --region "${REGION}" \
    --to-revisions="${CANDIDATE_REVISION}=100"; then
    fail "TRAFFIC_FAILED" "não foi possível mover 100% do tráfego para ${CANDIDATE_REVISION}; o tráfego não foi alterado."
  fi
}

prepare_release() {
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
  # Um run atrasado não pode migrar nem promover: o topo da main já é outro. A
  # guarda do workflow relê a main imediatamente antes de cada etapa e atualiza
  # LATEST_COMMIT_SHA; este processo nunca usa um valor antigo do job.
  if [ "${COMMIT_SHA}" != "${LATEST_COMMIT_SHA}" ]; then
    fail "STALE_RUN" "o run do commit ${COMMIT_SHA} ficou atrás da main (${LATEST_COMMIT_SHA}); nada foi migrado nem promovido."
  fi
  require_vars PROJECT_ID REGION SERVICE_NAME JOB_NAME IMAGE_URI IMAGE_DIGEST SECRET_DB_DIRECT SEED_ADMIN_PHONE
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
    fail "INVALID_SECRET_REF" "SECRET_DB_DIRECT deve ser projects/<projeto>/secrets/<recurso>/versions/<numero>, com versão numérica e sem latest."
  fi
  build_service_secrets
}

# Etapas separadas permitem que o workflow releia a main entre a migração e o
# corte de tráfego, com o token somente nos passos de consulta. A candidata fica
# pronta sem tráfego antes da última consulta; o corte referencia a revisão
# exata. Sem argumento, o release roda as etapas no mesmo processo (contrato
# offline da tarefa 5.1).
release() {
  local stage="${1:-all}"
  case "${stage}" in
    all | migrate | promote | cutover) ;;
    *)
      fail "INVALID_STAGE" "etapa '${stage}' não existe; use migrate, promote, cutover ou nenhuma para o fluxo completo."
      ;;
  esac

  prepare_release

  if [ "${stage}" = "all" ] || [ "${stage}" = "migrate" ]; then
    capture_previous_revision
    # Preserva a revisão anterior mesmo se a migração falhar: o resumo e o
    # rollback precisam do nome que ainda está servindo.
    emit_env "PREVIOUS_REVISION" "${PREVIOUS_REVISION}"
    emit_env "IMAGE_DIGEST" "${IMAGE_DIGEST}"
    update_migration_job
    execute_migration
    log "Migração concluída com ${JOB_NAME}; o tráfego ainda não foi alterado (anterior: ${PREVIOUS_REVISION:-primeiro deploy})."
  fi

  if [ "${stage}" = "all" ] || [ "${stage}" = "promote" ]; then
    if [ -z "${PREVIOUS_REVISION}" ]; then
      capture_previous_revision
      emit_env "PREVIOUS_REVISION" "${PREVIOUS_REVISION}"
    fi
    deploy_candidate
    emit_env "CANDIDATE_REVISION" "${CANDIDATE_REVISION}"
    log "Candidata ${CANDIDATE_REVISION} pronta sem tráfego; o corte ainda não foi feito."
  fi

  if [ "${stage}" = "all" ] || [ "${stage}" = "cutover" ]; then
    require_vars CANDIDATE_REVISION
    if [ "${PHASE}" = "bootstrap" ]; then
      # O ingress externo do primeiro deploy só abre depois da revisão pronta e
      # da última consulta da main, imediatamente antes do corte de tráfego.
      open_bootstrap_ingress
    fi
    promote_candidate
    emit_env "CANDIDATE_REVISION" "${CANDIDATE_REVISION}"
    emit_env "IMAGE_DIGEST" "${IMAGE_DIGEST}"
    log "100% do tráfego de ${SERVICE_NAME} foi para ${CANDIDATE_REVISION} (anterior: ${PREVIOUS_REVISION:-primeiro deploy})."
  fi
}

# ---------------------------------------------------------------------------
# Smokes de prontidão e resumo do run (tarefa 5.4)
# ---------------------------------------------------------------------------

# O Program.cs mapeia GET /health/ready com o check do banco; o writer padrão do
# MapHealthChecks responde 200 com o corpo "Healthy". O /health sem /ready só
# devolve {"status":"ok"} e não consulta o banco, então não serve de aceite.
# Com escala a zero o Cloud Run devolve 503 enquanto a instância sobe; as
# tentativas curtas absorvem o cold start, mas o resultado final precisa ser
# 200 com corpo começando em "Healthy".
health_excerpt() {
  if [ -z "${SMOKE_BODY}" ] || [ ! -f "${SMOKE_BODY}" ]; then
    printf '(corpo indisponível)'
    return 0
  fi
  local text
  text="$(tr -d '\r' < "${SMOKE_BODY}")"
  if [ -z "${text}" ]; then
    printf '(corpo vazio)'
    return 0
  fi
  printf '%s' "${text:0:160}"
}

smoke_destination() {
  local destination="$1"
  local label url_var marker default_retries hint base retries delay url total attempt status health
  local total_timeout started remaining max_time sleep_for
  case "${destination}" in
    cloud-run)
      label="Cloud Run"
      url_var="CLOUD_RUN_URL"
      marker="CLOUD_RUN_SMOKE_FAILED"
      default_retries=5
      hint="confira a revisão e os logs do Cloud Run, a conexão Pooled e a saúde do banco Neon."
      ;;
    vercel)
      label="Vercel"
      url_var="VERCEL_PRODUCTION_URL"
      marker="VERCEL_SMOKE_FAILED"
      default_retries=6
      hint="confira o rewrite de /health/ready em next.config.ts, a API_ORIGIN sem barra final e se o deploy promovido na Vercel é o da main."
      ;;
    *)
      fail "USAGE" "informe o destino do smoke: cloud-run ou vercel."
      ;;
  esac
  base="${!url_var:-}"
  if [ -z "${base}" ]; then
    fail "CONFIG_MISSING" "a variável ${url_var} é obrigatória para o smoke ${destination}."
  fi
  base="${base%/}"
  case "${base}" in
    https://*) ;;
    *)
      fail "CONFIG_INVALID" "${url_var} deve ser uma base HTTPS, recebido '${base}'."
      ;;
  esac
  retries="${SMOKE_RETRIES:-${default_retries}}"
  case "${retries}" in
    '' | *[!0-9]*)
      fail "CONFIG_INVALID" "SMOKE_RETRIES deve ser um inteiro de tentativas extras, recebido '${retries}'."
      ;;
  esac
  if [ "${retries}" -gt 10 ]; then
    fail "CONFIG_INVALID" "SMOKE_RETRIES não pode passar de 10 para não prolongar o run; recebido ${retries}."
  fi
  delay="${SMOKE_DELAY_SECONDS:-5}"
  case "${delay}" in
    '' | *[!0-9]*)
      fail "CONFIG_INVALID" "SMOKE_DELAY_SECONDS deve ser um inteiro de segundos, recebido '${delay}'."
      ;;
  esac
  if [ "${delay}" -gt 60 ]; then
    fail "CONFIG_INVALID" "SMOKE_DELAY_SECONDS não pode passar de 60 para manter o smoke curto; recebido ${delay}."
  fi
  # Orçamento total do smoke: além do teto de tentativas, o laço para quando o
  # tempo total acaba, então cold start e retentativas nunca viram espera aberta.
  total_timeout="${SMOKE_TOTAL_TIMEOUT_SECONDS:-120}"
  case "${total_timeout}" in
    '' | *[!0-9]*)
      fail "CONFIG_INVALID" "SMOKE_TOTAL_TIMEOUT_SECONDS deve ser um inteiro de segundos, recebido '${total_timeout}'."
      ;;
  esac
  if [ "${total_timeout}" -lt 30 ] || [ "${total_timeout}" -gt 600 ]; then
    fail "CONFIG_INVALID" "SMOKE_TOTAL_TIMEOUT_SECONDS deve ficar entre 30 e 600 segundos, recebido ${total_timeout}."
  fi
  url="${base}/health/ready"
  total=$((retries + 1))
  attempt=0
  started="${SECONDS}"
  SMOKE_BODY="$(mktemp)"

  while :; do
    remaining=$((total_timeout - (SECONDS - started)))
    if [ "${remaining}" -le 0 ]; then
      break
    fi
    attempt=$((attempt + 1))
    max_time=30
    if [ "${max_time}" -gt "${remaining}" ]; then
      max_time="${remaining}"
    fi
    : > "${SMOKE_BODY}"
    status=""
    if ! status="$(curl --silent --show-error --max-time "${max_time}" \
      --output "${SMOKE_BODY}" --write-out '%{http_code}' "${url}")"; then
      status="000"
      log "Smoke ${label}: tentativa ${attempt}/${total} sem resposta de ${url} em até ${max_time}s."
    elif [ "${status}" = "200" ]; then
      health="$(tr -d '\r' < "${SMOKE_BODY}")"
      case "${health}" in
        Healthy)
          log "Smoke ${label}: HTTP 200 com corpo Healthy em ${url} (tentativa ${attempt}/${total})."
          return 0
          ;;
        *)
          log "Smoke ${label}: tentativa ${attempt}/${total} respondeu 200 com corpo inesperado '${health:0:160}'."
          ;;
      esac
    else
      log "Smoke ${label}: tentativa ${attempt}/${total} respondeu HTTP ${status} ('$(health_excerpt)')."
    fi
    if [ "${attempt}" -ge "${total}" ]; then
      break
    fi
    remaining=$((total_timeout - (SECONDS - started)))
    if [ "${remaining}" -le 0 ]; then
      break
    fi
    sleep_for="${delay}"
    if [ "${sleep_for}" -gt "${remaining}" ]; then
      sleep_for="${remaining}"
    fi
    if [ "${sleep_for}" -gt 0 ]; then
      sleep "${sleep_for}"
    fi
  done

  fail "${marker}" "${label} não confirmou prontidão em ${url} após ${attempt} tentativa(s) em até ${total_timeout}s: último HTTP ${status}, corpo '$(health_excerpt)'. ${hint}"
}

# O Summary do run é a fonte para decidir rollback: identifica commit, revisão
# anterior, candidata, digest e cada destino. O texto não contém valores
# sensíveis e é escrito no stdout e em $GITHUB_STEP_SUMMARY.
summary() {
  local previous="${PREVIOUS_REVISION:-não registrada}"
  local candidate="${CANDIDATE_REVISION:-não publicada}"
  local digest="${IMAGE_DIGEST:-não registrado}"
  local commit="${COMMIT_SHA:-não registrado}"
  local cloud_url="${CLOUD_RUN_URL:-não configurado}"
  local vercel_url="${VERCEL_PRODUCTION_URL:-não configurado}"
  local cloud="${CLOUD_RUN_SMOKE_RESULT:-skipped}"
  local vercel="${VERCEL_SMOKE_RESULT:-skipped}"
  local state="completa"
  local guidance="Os dois smokes de prontidão passaram; a publicação está concluída."

  if [ "${cloud}" != "success" ] || [ "${vercel}" != "success" ]; then
    state="incompleta"
    guidance="Um destino não confirmou prontidão. Não trate a publicação como concluída: corrija o destino com falha ou faça o rollback descrito em docs/DEPLOY_VERCEL_CLOUDRUN_NEON.md, seção 0.2."
  fi

  local body
  body="$(cat <<EOF
## Publicação da API — ${state}

| Campo | Valor |
| --- | --- |
| Commit | ${commit} |
| Revisão anterior | ${previous} |
| Revisão candidata | ${candidate} |
| Digest da imagem | ${digest} |
| Destino Cloud Run | ${cloud_url} — smoke: ${cloud} |
| Destino Vercel | ${vercel_url} — smoke: ${vercel} |

${guidance}
EOF
)"
  printf '%s\n' "${body}"
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    printf '%s\n' "${body}" >> "${GITHUB_STEP_SUMMARY}"
  fi
}

usage() {
  cat <<'USAGE'
uso: bash infra/deploy-api.sh <comando> [argumento]

comandos:
  preflight   valida a margem do Artifact Registry antes do build
  build       reusa o digest do SHA; senão exporta o OCI, mede o arquivo e
              bloqueia acima do limite antes de publicar o mesmo OCI
  release      atualiza o Job com a conexão Direct, aguarda a migração,
               publica a candidata com escala zero e promove por revisão;
               aceita as etapas migrate, promote ou cutover para separar
               a consulta da main do corte de tráfego
  smoke       smoke de prontidão em cloud-run ou vercel: GET /health/ready,
              aceita só 200 com corpo Healthy e repete para cold start com
              orçamento total finito
  summary     resumo do run com revisão anterior, candidata, digest, commit
              e os dois destinos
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
    release "${2:-all}"
    ;;
  smoke)
    case "${2:-}" in
      cloud-run | vercel)
        smoke_destination "${2}"
        ;;
      *)
        fail "USAGE" "informe o destino do smoke: cloud-run ou vercel."
        ;;
    esac
    ;;
  summary)
    summary
    ;;
  help | -h | --help)
    usage
    ;;
  *)
    usage >&2
    exit 2
    ;;
esac
