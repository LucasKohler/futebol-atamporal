#!/usr/bin/env bash
# Publicação da API: preflight de armazenamento e build por digest (tarefa 5.2).
# Release, smokes e resumo entram nas tarefas 5.3 e 5.4 e falham aqui com
# diagnóstico explícito até lá.
#
# Uso: bash infra/deploy-api.sh <comando> [argumento]
#   preflight          valida a margem do Artifact Registry antes do build
#   build              constrói linux/amd64 com tag sha-<SHA completo>, valida o
#                      digest e reusa quando o mesmo SHA já foi publicado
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

cleanup() {
  if [ -n "${WORK_DIR}" ]; then
    rm -rf "${WORK_DIR}"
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
    fail "IMAGE_QUOTA_EXCEEDED" "o repositório ficaria com ${total} bytes (${ARTIFACT_REPOSITORY_BYTES} ocupados + ${IMAGE_COMPRESSED_BYTES} da nova imagem comprimida + ${PENDING_CLEANUP_BYTES} ainda fora da medição), acima do limite de ${STORAGE_LIMIT_BYTES} bytes. O build e o push não foram iniciados."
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

build_and_push() {
  local reference="$1"
  local metadata digest
  WORK_DIR="$(mktemp -d)"
  metadata="${WORK_DIR}/metadata.json"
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
  if digest="$(gcloud artifacts docker images describe "${reference}" --project "${PROJECT_ID}" --format='value(image_summary.digest)' 2>/dev/null)" && [ -n "${digest}" ]; then
    if ! is_digest "${digest}"; then
      fail "INVALID_DIGEST" "o registry devolveu '${digest}' para ${reference}; esperava sha256 com 64 hex."
    fi
    log "Digest já publicado para ${reference} (${digest}); reusando sem reconstruir."
    emit_digest "${digest}" "${reference}"
    return 0
  fi
  log "Nenhum digest publicado para ${reference}; construindo ${PLATFORM}."
  build_and_push "${reference}"
}

usage() {
  cat <<'USAGE'
uso: bash infra/deploy-api.sh <comando> [argumento]

comandos:
  preflight   valida a margem do Artifact Registry antes do build
  build       constrói linux/amd64, envia por digest e reusa o digest do mesmo SHA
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
