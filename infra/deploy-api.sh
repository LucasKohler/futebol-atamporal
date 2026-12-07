#!/usr/bin/env bash
# Publicação da API (tarefa 5.2): preflight de armazenamento e build por digest.
# Release, smokes e resumo entram nas tarefas 5.3 e 5.4 e falham aqui com
# diagnóstico explícito até lá.
#
# Uso: bash infra/deploy-api.sh <comando> [argumento]
#   preflight          valida a margem do Artifact Registry antes do build
#   build              reusa o digest do SHA; senão exporta OCI, mede o tamanho
#                      comprimido, bloqueia acima do limite e só então envia
#   release            Job de migração e promoção (tarefa 5.3)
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
    fail "IMAGE_QUOTA_EXCEEDED" "o repositório ficaria com ${total} bytes (${ARTIFACT_REPOSITORY_BYTES} ocupados + ${IMAGE_COMPRESSED_BYTES} da imagem comprimida estimada + ${PENDING_CLEANUP_BYTES} ainda fora da medição), acima do limite de ${STORAGE_LIMIT_BYTES} bytes. O build e o push não foram iniciados."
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

export_compressed_bytes() {
  local reference="$1"
  local archive="${WORK_DIR}/image.tar"
  log "Exportando ${reference} em OCI local para medir o tamanho comprimido antes do push."
  docker buildx build \
    --platform "${PLATFORM}" \
    --file "${DOCKERFILE}" \
    --tag "${reference}" \
    --output "type=oci,dest=${archive}" \
    "${BUILD_CONTEXT}" 1>&2
  if [ ! -f "${archive}" ]; then
    fail "EXPORT_MISSING" "o build de ${reference} não gerou ${archive}; o push foi bloqueado."
  fi
  gzip -9 -c "${archive}" | wc -c | tr -d ' '
}

push_image() {
  local reference="$1"
  local metadata="${WORK_DIR}/metadata.json"
  local digest
  docker buildx build \
    --platform "${PLATFORM}" \
    --file "${DOCKERFILE}" \
    --tag "${reference}" \
    --push \
    --metadata-file "${metadata}" \
    "${BUILD_CONTEXT}" 1>&2
  digest="$(sed -n 's/.*"containerimage\.digest"[[:space:]]*:[[:space:]]*"\(sha256:[0-9a-f]\{64\}\)".*/\1/p' "${metadata}" | head -n 1)"
  if ! is_digest "${digest}"; then
    fail "DIGEST_MISSING" "o build de ${reference} não informou um digest sha256 com 64 hex em ${metadata}."
  fi
  log "Imagem publicada: ${reference} (${digest})."
  emit_digest "${digest}" "${reference}"
}

build_gated() {
  local reference="$1"
  local gz_bytes total margin
  require_vars ARTIFACT_REPOSITORY_BYTES STORAGE_LIMIT_BYTES
  require_bytes ARTIFACT_REPOSITORY_BYTES
  require_bytes STORAGE_LIMIT_BYTES
  PENDING_CLEANUP_BYTES="${PENDING_CLEANUP_BYTES:-0}"
  require_bytes PENDING_CLEANUP_BYTES
  gz_bytes="$(export_compressed_bytes "${reference}")"
  require_bytes gz_bytes
  total=$((ARTIFACT_REPOSITORY_BYTES + gz_bytes + PENDING_CLEANUP_BYTES))
  if [ "${total}" -gt "${STORAGE_LIMIT_BYTES}" ]; then
    fail "IMAGE_QUOTA_EXCEEDED" "a imagem comprimida de ${reference} tem ${gz_bytes} bytes e o repositório ocupa ${ARTIFACT_REPOSITORY_BYTES} (+${PENDING_CLEANUP_BYTES} ainda fora da medição), total ${total} acima do limite de ${STORAGE_LIMIT_BYTES} bytes. O push não foi iniciado."
  fi
  margin=$((STORAGE_LIMIT_BYTES - total))
  log "Tamanho comprimido medido: ${gz_bytes} bytes; total ${total} de ${STORAGE_LIMIT_BYTES}, margem de ${margin}."
  set_output "compressed_bytes" "${gz_bytes}"
  push_image "${reference}"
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
  # para este SHA é devolvido sem exportar, medir ou enviar imagem nova.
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
  log "Nenhum digest publicado para ${reference}."
  if [ -n "${ARTIFACT_REPOSITORY_BYTES:-}" ] || [ -n "${STORAGE_LIMIT_BYTES:-}" ]; then
    build_gated "${reference}"
  else
    log "AVISO: build sem ARTIFACT_REPOSITORY_BYTES e STORAGE_LIMIT_BYTES; o gate de armazenamento antes do push não roda neste caso."
    push_image "${reference}"
  fi
}

usage() {
  cat <<'USAGE'
uso: bash infra/deploy-api.sh <comando> [argumento]

comandos:
  preflight   valida a margem do Artifact Registry antes do build
  build       reusa o digest do SHA; senão mede a imagem comprimida e bloqueia
              acima do limite antes de enviar
  release     Job de migração com Neon Direct e promoção (tarefa 5.3)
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
    pending 5_3 "o release (Job de migração com Neon Direct, promoção e matriz de fases) roda na tarefa 5.3; o preflight e o build por digest já estão disponíveis."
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
