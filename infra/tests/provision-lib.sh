#!/usr/bin/env bash
# provision-lib.sh — utilitários do contrato offline de infra/provision-deploy.sh.
#
# Carregado por infra/tests/provision-deploy.contract.test.sh. Não usa `set -e`:
# o harness decide o status de cada execução e acumula as falhas do caso.

LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
REPO_ROOT="$(cd "$LIB_DIR/../.." >/dev/null 2>&1 && pwd)"
FIXTURES_DIR="$LIB_DIR/fixtures/provision"
PROVISION_SCRIPT="$REPO_ROOT/infra/provision-deploy.sh"
FAKE_BIN_DIR="$FIXTURES_DIR/bin"

# shellcheck source=fixtures/provision/contract.parameters.sh
. "$FIXTURES_DIR/contract.parameters.sh"

CASE_FAILURES=0
CASE_INDEX=0
CASE_FAILED=0
RUN_STATUS=0

TEST_TMP="$(mktemp -d "${TMPDIR:-/tmp}/fa-provision-contract.XXXXXX")"
CALL_LOG="$TEST_TMP/gcloud-calls.log"
RUN_OUT="$TEST_TMP/stdout.txt"
RUN_ERR="$TEST_TMP/stderr.txt"
FAKE_STATE="$TEST_TMP/gcloud-state"

SERVICE_MUTATE='^gcloud run (deploy|services (replace|update))'
JOB_MUTATE='^gcloud run jobs (create|update)'
SCHEDULER_MUTATE='^gcloud scheduler jobs (create|update)'
SCHEDULER_PLACEHOLDER_SCHEDULE='0 0 1 1 *'

cleanup_contract() {
  rm -rf "$TEST_TMP"
}

fail() {
  CASE_FAILURES=$((CASE_FAILURES + 1))
  printf '#   falha: %s\n' "$*"
}

# --- execução do script testado --------------------------------------------

run_provision() {
  local scenario="${1:-fresh}"
  shift || true
  local -a args=("${COMMON_ARGS[@]}")
  local arg skip=0

  if [[ "${OMIT_ADMIN_SETUP:-0}" -eq 1 ]]; then
    args=()
    for arg in "${COMMON_ARGS[@]}"; do
      if [[ "$skip" -eq 1 ]]; then
        skip=0
        continue
      fi
      if [[ "$arg" == "--secret-admin-setup" ]]; then
        skip=1
        continue
      fi
      args+=("$arg")
    done
  fi

  : >"$CALL_LOG"
  : >"$RUN_OUT"
  : >"$RUN_ERR"
  rm -rf "$FAKE_STATE"
  mkdir -p "$FAKE_STATE"

  GCLOUD_CALL_LOG="$CALL_LOG" \
  GCLOUD_FAKE_SCENARIO="$scenario" \
  GCLOUD_FAKE_STATE="$FAKE_STATE" \
  FAKE_PROJECT="$PROJECT" \
  FAKE_PROJECT_NUMBER="$PROJECT_NUMBER" \
  FAKE_REGION="$REGION" \
  FAKE_SERVICE="$SERVICE" \
  FAKE_MIGRATION_JOB="$MIGRATION_JOB" \
  FAKE_SCHEDULER_JOB="$SCHEDULER_JOB" \
  FAKE_REPOSITORY="$REPOSITORY" \
  FAKE_ROLE_ID="$SCHEDULER_ROLE" \
  FAKE_WIF_POOL="$WIF_POOL" \
  FAKE_WIF_PROVIDER="$WIF_PROVIDER" \
  FAKE_DEPLOY_SA="$DEPLOY_SA" \
  FAKE_SERVICE_URL="$SERVICE_URL" \
  FAKE_ACTIVE_SERVICE_IMAGE="$ACTIVE_SERVICE_IMAGE" \
  FAKE_ACTIVE_MIGRATION_IMAGE="$ACTIVE_MIGRATION_IMAGE" \
  FAKE_SCHEDULE="$EXISTING_SCHEDULE" \
  FAKE_SCHEDULER_HEADER_SENTINEL="$SCHEDULER_HEADER_SENTINEL" \
  FAKE_SECRET_VALUE_SENTINEL="$SECRET_VALUE_SENTINEL" \
  PATH="$FAKE_BIN_DIR:$PATH" \
  bash "$PROVISION_SCRIPT" "${args[@]}" "$@" >"$RUN_OUT" 2>"$RUN_ERR"
  RUN_STATUS=$?
  return 0
}

run_provision_no_setup() {
  OMIT_ADMIN_SETUP=1 run_provision "$@"
}

run_help() {
  : >"$CALL_LOG"
  : >"$RUN_OUT"
  : >"$RUN_ERR"
  rm -rf "$FAKE_STATE"
  mkdir -p "$FAKE_STATE"

  GCLOUD_CALL_LOG="$CALL_LOG" \
  GCLOUD_FAKE_SCENARIO=fresh \
  GCLOUD_FAKE_STATE="$FAKE_STATE" \
  PATH="$FAKE_BIN_DIR:$PATH" \
  bash "$PROVISION_SCRIPT" --help >"$RUN_OUT" 2>"$RUN_ERR"
  RUN_STATUS=$?
  return 0
}

# --- gcloud simulado: autoteste --------------------------------------------

self_test_fake() {
  local state="$TEST_TMP/selftest-state"
  local log="$TEST_TMP/selftest.log"
  local err_not_found="$TEST_TMP/selftest-notfound.err"
  local err_denied="$TEST_TMP/selftest-denied.err"
  local err_api_disabled="$TEST_TMP/selftest-api-disabled.err"
  local err_issuer="$TEST_TMP/selftest-issuer.err"
  local err_paused="$TEST_TMP/selftest-paused.err"
  local out
  local ok=0

  mkdir -p "$state"
  : >"$log"

  out="$(GCLOUD_CALL_LOG="$log" GCLOUD_FAKE_SCENARIO=fresh GCLOUD_FAKE_STATE="$state" \
    PATH="$FAKE_BIN_DIR:$PATH" \
    gcloud projects describe "$PROJECT" --format='value(projectNumber)' 2>/dev/null)"
  if [[ "$out" != "$PROJECT_NUMBER" ]]; then
    printf '# self-test: projectNumber inesperado (%s)\n' "$out"
    ok=1
  fi

  if GCLOUD_CALL_LOG="$log" GCLOUD_FAKE_SCENARIO=fresh GCLOUD_FAKE_STATE="$state" \
    PATH="$FAKE_BIN_DIR:$PATH" \
    gcloud run services describe "$SERVICE" --region "$REGION" >/dev/null 2>"$err_not_found"; then
    printf '# self-test: describe ausente deveria falhar\n'
    ok=1
  fi
  if ! grep -Fq "Cannot find service" "$err_not_found"; then
    printf '# self-test: erro de ausente sem "Cannot find service"\n'
    ok=1
  fi

  if GCLOUD_CALL_LOG="$log" GCLOUD_FAKE_SCENARIO=denied-service GCLOUD_FAKE_STATE="$state" \
    PATH="$FAKE_BIN_DIR:$PATH" \
    gcloud run services describe "$SERVICE" --region "$REGION" >/dev/null 2>"$err_denied"; then
    printf '# self-test: describe negado deveria falhar\n'
    ok=1
  fi
  if ! grep -Fq "PERMISSION_DENIED" "$err_denied"; then
    printf '# self-test: erro de acesso negado sem PERMISSION_DENIED\n'
    ok=1
  fi

  if GCLOUD_CALL_LOG="$log" GCLOUD_FAKE_SCENARIO=api-disabled-service GCLOUD_FAKE_STATE="$state" \
    PATH="$FAKE_BIN_DIR:$PATH" \
    gcloud run services describe "$SERVICE" --region "$REGION" >/dev/null 2>"$err_api_disabled"; then
    printf '# self-test: describe com API desativada deveria falhar\n'
    ok=1
  fi
  if ! grep -Fq "has not been used in project" "$err_api_disabled"; then
    printf '# self-test: erro de API desativada sem o diagnóstico real\n'
    ok=1
  fi

  if GCLOUD_CALL_LOG="$log" GCLOUD_FAKE_SCENARIO=fresh GCLOUD_FAKE_STATE="$state" \
    PATH="$FAKE_BIN_DIR:$PATH" \
    gcloud iam workload-identity-pools providers create-oidc "$WIF_PROVIDER" \
      --workload-identity-pool "$WIF_POOL" --location global \
      --issuer "https://token.actions.githubusercontent.com" >/dev/null 2>"$err_issuer"; then
    printf '# self-test: create-oidc com --issuer deveria falhar\n'
    ok=1
  fi
  if ! grep -Fq "unrecognized arguments: --issuer" "$err_issuer"; then
    printf '# self-test: create-oidc com --issuer sem erro de argumento desconhecido\n'
    ok=1
  fi

  if GCLOUD_CALL_LOG="$log" GCLOUD_FAKE_SCENARIO=fresh GCLOUD_FAKE_STATE="$state" \
    PATH="$FAKE_BIN_DIR:$PATH" \
    gcloud scheduler jobs create http "$SCHEDULER_JOB" \
      --schedule="$SCHEDULER_PLACEHOLDER_SCHEDULE" --paused >/dev/null 2>"$err_paused"; then
    printf '# self-test: create com --paused deveria falhar\n'
    ok=1
  fi
  if ! grep -Fq "unrecognized arguments: --paused" "$err_paused"; then
    printf '# self-test: create com --paused sem erro de argumento desconhecido\n'
    ok=1
  fi

  return "$ok"
}

# --- asserções de status e arquivos -----------------------------------------

assert_status_zero() {
  if [[ "$RUN_STATUS" -ne 0 ]]; then
    local tail_err
    tail_err="$(head -n 3 "$RUN_ERR" 2>/dev/null | tr '\n' ' ')"
    fail "$1 deveria sair com 0 (status $RUN_STATUS; stderr: $tail_err)"
  fi
}

assert_file_contains() {
  if ! grep -Fq -- "$2" "$1" 2>/dev/null; then
    fail "$3 (não contém '$2' em $(basename "$1"))"
  fi
}

assert_file_not_contains() {
  if grep -Fq -- "$2" "$1" 2>/dev/null; then
    fail "$3 (contém '$2' em $(basename "$1"))"
  fi
}

assert_file_matches() {
  if ! grep -Eq -- "$2" "$1" 2>/dev/null; then
    fail "$3 (regex '$2' não casou em $(basename "$1"))"
  fi
}

assert_file_not_matches() {
  if grep -Eq -- "$2" "$1" 2>/dev/null; then
    fail "$3 (regex '$2' casou em $(basename "$1"))"
  fi
}

# --- asserções sobre chamadas do gcloud simulado ----------------------------

any_call_with() {
  local filter="$1"
  shift || true
  local line part missing
  while IFS= read -r line; do
    missing=0
    for part in "$@"; do
      case "$line" in
        *"$part"*) ;;
        *) missing=1; break ;;
      esac
    done
    if [[ "$missing" -eq 0 ]]; then
      return 0
    fi
  done < <(grep -E -- "$filter" "$CALL_LOG" 2>/dev/null || true)
  return 1
}

assert_calls() {
  local filter="$1" label="$2"
  if ! grep -Eq -- "$filter" "$CALL_LOG" 2>/dev/null; then
    fail "$label (nenhuma chamada casou: $filter)"
  fi
}

assert_no_calls() {
  local filter="$1" label="$2"
  if grep -Eq -- "$filter" "$CALL_LOG" 2>/dev/null; then
    fail "$label (chamada proibida: $filter)"
  fi
}

assert_count() {
  local filter="$1" expected="$2" label="$3" got
  got="$(grep -Ec -- "$filter" "$CALL_LOG" 2>/dev/null || true)"
  [[ -z "$got" ]] && got=0
  if [[ "$got" -ne "$expected" ]]; then
    fail "$label (esperado $expected chamada(s), obtido $got: $filter)"
  fi
}

assert_call_with() {
  local filter="$1" label="$2"
  shift 2
  if ! any_call_with "$filter" "$@"; then
    fail "$label (nenhuma chamada '$filter' com: $*)"
  fi
}

assert_no_call_with() {
  local filter="$1" label="$2"
  shift 2
  local line part all
  while IFS= read -r line; do
    all=0
    for part in "$@"; do
      case "$line" in
        *"$part"*) ;;
        *) all=1; break ;;
      esac
    done
    if [[ "$all" -eq 0 ]]; then
      fail "$label (chamada proibida: $line)"
      return 0
    fi
  done < <(grep -E -- "$filter" "$CALL_LOG" 2>/dev/null || true)
}

assert_flag_value() {
  local filter="$1" label="$2" flag="$3" value="$4"
  if any_call_with "$filter" "--$flag=$value"; then
    return 0
  fi
  if any_call_with "$filter" "--$flag" "$value"; then
    return 0
  fi
  fail "$label (esperado --$flag=$value)"
}

# --set-secrets pode listar vários pares ENV=SEGREDO:VERSÃO na mesma chamada.
assert_secret_binding() {
  local filter="$1" envname="$2" secret="$3" version="$4" label="$5"
  if ! any_call_with "$filter" "--set-secrets" "$envname=$secret:$version"; then
    fail "$label (esperado --set-secrets $envname=$secret:$version)"
  fi
}

assert_no_secret_binding() {
  local filter="$1" envname="$2" secret="$3" label="$4"
  if any_call_with "$filter" "--set-secrets" "$envname=$secret"; then
    fail "$label (binding proibido: $envname=$secret)"
  fi
}

# Binding de papel para uma identidade (--member serviceAccount:<email>).
assert_member_role() {
  local member="$1" role_fragment="$2" label="$3"
  if any_call_with '^gcloud ' "--member=serviceAccount:$member" "role" "$role_fragment"; then
    return 0
  fi
  if any_call_with '^gcloud ' "--member" "serviceAccount:$member" "role" "$role_fragment"; then
    return 0
  fi
  fail "$label (esperado $member com $role_fragment)"
}

assert_no_member_role() {
  local member="$1" role_fragment="$2" label="$3"
  if any_call_with '^gcloud ' "--member=serviceAccount:$member" "role" "$role_fragment"; then
    fail "$label ($member não deveria ter $role_fragment)"
    return 0
  fi
  if any_call_with '^gcloud ' "--member" "serviceAccount:$member" "role" "$role_fragment"; then
    fail "$label ($member não deveria ter $role_fragment)"
  fi
}

assert_secret_iam() {
  local secret="$1" member="$2" label="$3"
  local filter='^gcloud secrets add-iam-policy-binding'
  local role='roles/secretmanager.secretAccessor'
  if any_call_with "$filter" "$secret" "--role=$role" "--member=serviceAccount:$member"; then
    return 0
  fi
  if any_call_with "$filter" "$secret" "--role" "$role" "--member" "serviceAccount:$member"; then
    return 0
  fi
  fail "$label (esperado $secret para $member com $role)"
}

assert_no_secret_iam() {
  local secret="$1" member="$2" label="$3"
  if any_call_with '^gcloud secrets add-iam-policy-binding' "$secret" "serviceAccount:$member"; then
    fail "$label ($secret não deveria ter binding para $member)"
  fi
}

# --- WIF: condição e matriz de claims --------------------------------------

extract_wif_condition() {
  local line
  line="$(grep -E '^gcloud iam workload-identity-pools providers (create|update)-oidc' "$CALL_LOG" 2>/dev/null | tail -n 1 || true)"
  [[ -n "$line" ]] || return 1
  case "$line" in
    *"--attribute-condition="*)
      printf '%s\n' "${line#*--attribute-condition=}"
      ;;
    *"--attribute-condition "*)
      printf '%s\n' "${line#*--attribute-condition }"
      ;;
    *)
      return 1
      ;;
  esac
}

# Emite "claim|valor" para cada igualdade exata assertion.<claim> == "<valor>".
wif_condition_clauses() {
  local condition="$1" match
  local re='assertion\.([a-z_]+)[[:space:]]*==[[:space:]]*"([^"]*)"'
  while [[ "$condition" =~ $re ]]; do
    match="${BASH_REMATCH[0]}"
    printf '%s|%s\n' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"
    condition="${condition#*"$match"}"
  done
}

claims_allowed() {
  local condition="$1" file="$2" claim want got
  while IFS='|' read -r claim want; do
    [[ -z "$claim" ]] && continue
    got="$( { grep -E "^${claim}=" "$file" 2>/dev/null | head -n 1 | cut -d= -f2-; } || true )"
    if [[ "$got" != "$want" ]]; then
      return 1
    fi
  done < <(wif_condition_clauses "$condition")
  return 0
}

assert_scheduler_describe_limited() {
  local line
  while IFS= read -r line; do
    case "$line" in
      *"--format="*|*"--format "*) ;;
      *)
        fail "scheduler describe sem --format restrito (definição completa do job)"
        continue
        ;;
    esac
    case "$line" in
      *json*|*yaml*|*headers*)
        fail "scheduler describe expõe definição completa/cabeçalho"
        continue
        ;;
    esac
    case "$line" in
      *value\(*) ;;
      *) fail "scheduler describe deve usar --format=value(...) com campos mínimos" ;;
    esac
  done < <(grep -E '^gcloud scheduler jobs describe' "$CALL_LOG" 2>/dev/null || true)
}
