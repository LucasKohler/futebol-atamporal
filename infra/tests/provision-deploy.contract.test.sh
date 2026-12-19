#!/usr/bin/env bash
# Harness offline dos contratos de infra/provision-deploy.sh (tarefas 4.1-4.3).
#
# Uso:
#   bash infra/tests/provision-deploy.contract.test.sh
#
# Saídas:
#   0  todos os casos passaram;
#   1  algum caso de contrato falhou;
#   2  infra/provision-deploy.sh ainda não existe (pendente de 4.2/4.3);
#   3  o próprio harness (gcloud simulado) está quebrado.
#
# Garantias:
#   - nenhum gcloud real, nenhuma credencial e nenhuma rede;
#   - cada execução usa um diretório temporário isolado;
#   - o gcloud simulado registra as chamadas e responde de forma determinística.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
# shellcheck source=provision-lib.sh
. "$SCRIPT_DIR/provision-lib.sh"
trap cleanup_contract EXIT

if [[ ! -f "$PROVISION_SCRIPT" ]]; then
  printf 'TAP version 13\n'
  printf '# contrato offline de provisionamento (tarefa 4.1)\n'
  if self_test_fake; then
    printf '# self-test do gcloud simulado: ok (NOT_FOUND e PERMISSION_DENIED distintos)\n'
  else
    printf '# self-test do gcloud simulado: FALHOU\n'
    printf '# o harness não está íntegro; corrija os fixtures antes de culpar o provisionamento.\n'
    exit 3
  fi
  printf 'PENDENTE 4.2/4.3: infra/provision-deploy.sh ainda não existe neste worktree.\n'
  printf '# O harness está íntegro e é executável offline; as verificações de contrato ficam pendentes.\n'
  printf '# Nenhum gcloud real é chamado; nenhuma credencial ou valor de segredo é usado.\n'
  printf '# Exit 2 = fixture de produção ausente (falha esperada até 4.2/4.3).\n'
  exit 2
fi

# --- casos ------------------------------------------------------------------

case_help() {
  run_help
  if [[ "$RUN_STATUS" -ne 0 ]]; then
    fail "--help deveria sair com 0 (status $RUN_STATUS)"
  fi
  assert_file_contains "$RUN_OUT" "--project" "--help lista --project"
  assert_file_contains "$RUN_OUT" "--secret-direct" "--help lista --secret-direct"
  assert_file_contains "$RUN_OUT" "--github-repository-id" "--help lista --github-repository-id"
  if [[ -s "$CALL_LOG" ]]; then
    fail "--help não deve chamar gcloud"
  fi
}

case_artefato() {
  run_provision fresh
  assert_status_zero "provisionamento fresh"

  assert_count '^gcloud artifacts repositories create' 1 "um único create do repositório"
  assert_call_with '^gcloud artifacts repositories create' \
    "repositório regional Docker" \
    "--repository-format=docker" "--location" "$REGION"
  assert_calls '^gcloud artifacts repositories set-cleanup-policies' \
    "política aplicada com o comando documentado"
  assert_call_with '^gcloud artifacts repositories set-cleanup-policies' \
    "política usa arquivo JSON" "--policy"
  assert_no_calls '--dry-run' "política em modo efetivo"
  assert_no_calls '(--cleanup-policy|--keep-count)' \
    "CLI real não usa cleanup-policy/keep-count"
  assert_no_calls '^gcloud artifacts repositories (update|delete)' \
    "o restante do repositório é preservado"
  assert_file_contains "$FAKE_STATE/cleanup-policy.json" '"type": "Delete"' \
    "política remove versões de qualquer tag"
  assert_file_contains "$FAKE_STATE/cleanup-policy.json" '"tagState": "ANY"' \
    "condição Delete cobre qualquer tag"
  assert_file_contains "$FAKE_STATE/cleanup-policy.json" '"type": "Keep"' \
    "política mantém versões recentes"
  assert_file_contains "$FAKE_STATE/cleanup-policy.json" '"mostRecentVersions"' \
    "política usa mostRecentVersions"
  assert_file_contains "$FAKE_STATE/cleanup-policy.json" '"keepCount": 2' \
    "política mantém as duas versões mais recentes"
}

case_servico() {
  run_provision fresh
  assert_status_zero "provisionamento fresh"

  assert_call_with "$SERVICE_MUTATE" \
    "serviço criado com a imagem de bootstrap presa por digest" \
    "--image" "$SERVICE_IMAGE"
  assert_flag_value "$SERVICE_MUTATE" "ingress interno na reserva da URL" ingress internal
  assert_flag_value "$SERVICE_MUTATE" "mínimo do serviço zero (service-level)" min 0
  assert_flag_value "$SERVICE_MUTATE" "máximo do serviço dois (service-level)" max 2
  assert_flag_value "$SERVICE_MUTATE" "mínimo de instâncias zero (revisão)" min-instances 0
  assert_flag_value "$SERVICE_MUTATE" "máximo de duas instâncias (revisão)" max-instances 2
  assert_call_with "$SERVICE_MUTATE" \
    "cobrança por requisição explícita (CPU throttling)" \
    "--cpu-throttling"
  assert_call_with "$SERVICE_MUTATE" \
    "invocação pública pré-configurada para o cutover" \
    "--allow-unauthenticated"
  assert_no_calls '--no-allow-unauthenticated' \
    "serviço não pode nascer fechado para invocação pública"
  assert_no_calls '--no-cpu-throttling' \
    "cobrança continua por requisição (sem CPU sempre alocada)"
  assert_call_with "$SERVICE_MUTATE" \
    "inicialização de banco desativada no serviço" \
    "Database__InitializeOnStartup=false"
  assert_call_with "$SERVICE_MUTATE" \
    "serviço usa a identidade de runtime" \
    "--service-account" "$RUNTIME_SA"
}

case_servico_segredos() {
  run_provision fresh
  assert_status_zero "provisionamento fresh"

  assert_secret_binding "$SERVICE_MUTATE" "ConnectionStrings__Default" \
    "$POOLED_SECRET" "$POOLED_VERSION" "serviço recebe Neon Pooled"
  assert_secret_binding "$SERVICE_MUTATE" "DataProtection__CertificateBase64" \
    "$PFX_SECRET" "$PFX_VERSION" "serviço recebe o PFX ativo"
  assert_secret_binding "$SERVICE_MUTATE" "DataProtection__CertificatePassword" \
    "$PFX_PASSWORD_SECRET" "$PFX_PASSWORD_VERSION" "serviço recebe a senha do PFX"
  assert_secret_binding "$SERVICE_MUTATE" "RegistrationSchedule__TriggerSecret" \
    "$SCHEDULER_SECRET" "$SCHEDULER_SECRET_VERSION" "serviço valida o segredo do Scheduler"
  assert_secret_binding "$SERVICE_MUTATE" "Seed__AdminSetupCode" \
    "$ADMIN_SETUP_SECRET" "$ADMIN_SETUP_VERSION" "setup inicial lê o código temporário"

  assert_no_secret_binding "$SERVICE_MUTATE" "ConnectionStrings__Default" \
    "$DIRECT_SECRET" "serviço não pode receber a conexão Direct"
  assert_no_secret_binding "$SERVICE_MUTATE" "MercadoPago__CredentialsJson" \
    "$MERCADOPAGO_SECRET" "fase de setup não liga Mercado Pago"
}

case_job() {
  run_provision fresh
  assert_status_zero "provisionamento fresh"

  assert_count '^gcloud run jobs create' 1 "um único create do Job de migração"
  assert_call_with "$JOB_MUTATE" \
    "Job criado com a imagem de bootstrap presa por digest" \
    "--image" "$MIGRATION_IMAGE"
  assert_call_with "$JOB_MUTATE" \
    "Job usa a identidade de migração" \
    "--service-account" "$MIGRATION_SA"
  assert_call_with "$JOB_MUTATE" \
    "Job recebe apenas a conexão Direct" \
    "--set-secrets" "ConnectionStrings__Default=$DIRECT_SECRET:$DIRECT_VERSION"
  assert_no_secret_binding "$JOB_MUTATE" "ConnectionStrings__Default" \
    "$POOLED_SECRET" "Job não pode receber a conexão Pooled"
  assert_flag_value "$JOB_MUTATE" "Job roda uma única tarefa" tasks 1
  assert_flag_value "$JOB_MUTATE" "Job sem retentativa automática" max-retries 0
  assert_call_with "$JOB_MUTATE" "Job com prazo finito" "--task-timeout"
  assert_no_calls '^gcloud run jobs execute' "Job de bootstrap fica sem execução"
  assert_no_calls '--execute-now' "Job de bootstrap não pode executar na criação"
  assert_no_calls '^gcloud run jobs delete' "Job não pode ser removido"
}

case_scheduler() {
  run_provision fresh
  assert_status_zero "provisionamento fresh"

  local filter='^gcloud scheduler jobs (create|update)'
  assert_calls '^gcloud scheduler jobs create' "Scheduler criado"
  assert_flag_value "$filter" "job HTTP usa POST" http-method POST
  assert_flag_value "$filter" "job criado na região do provisionamento" location "$REGION"
  assert_call_with "$filter" "job com agenda inicial válida" "--schedule"
  assert_call_with "$filter" "prazo de 120 segundos" "--attempt-deadline" "120"
  assert_call_with "$filter" "até três novas tentativas" "--max-retry-attempts" "3"
  assert_call_with "$filter" \
    "retentativas limitadas a dez minutos" \
    "--max-retry-duration" "600"
  assert_flag_value "$filter" "fuso UTC configurado no provisionamento" time-zone UTC
  assert_call_with "$filter" \
    "URI do POST dedicado de aberturas" \
    "--uri" "$SERVICE_URL/internal/registration-openings/run"
  assert_no_calls '--paused' \
    "gcloud scheduler jobs create http não documenta --paused"
  assert_calls '^gcloud scheduler jobs pause' \
    "Scheduler é pausado após a criação"
  assert_file_contains "$FAKE_STATE/scheduler.state" "PAUSED" \
    "Scheduler termina pausado após o comando de pausa"
  assert_no_calls '(--headers|--update-headers|--remove-headers|--clear-headers)' \
    "cabeçalho do Scheduler é manual e não pode ser definido pelo script"
  assert_scheduler_describe_limited
}

case_identidades_e_iam() {
  run_provision fresh
  assert_status_zero "provisionamento fresh"

  if [[ "$RUNTIME_SA" == "$MIGRATION_SA" ]] || [[ "$RUNTIME_SA" == "$DEPLOY_SA" ]] || [[ "$MIGRATION_SA" == "$DEPLOY_SA" ]]; then
    fail "as três identidades (runtime, migração e deploy) precisam ser distintas"
  fi

  assert_member_role "$DEPLOY_SA" "roles/artifactregistry.repoAdmin" \
    "CI escreve e limpa o repositório de imagens"
  assert_member_role "$DEPLOY_SA" "roles/run.developer" \
    "CI atualiza e executa recursos existentes do Cloud Run"
  assert_member_role "$RUNTIME_SA" "$SCHEDULER_ROLE" \
    "serviço recebe o papel customizado do Scheduler"
  assert_call_with '^gcloud iam service-accounts add-iam-policy-binding' \
    "CI pode atuar como a identidade do serviço" \
    "$RUNTIME_SA" "roles/iam.serviceAccountUser" "serviceAccount:$DEPLOY_SA"
  assert_call_with '^gcloud iam service-accounts add-iam-policy-binding' \
    "CI pode atuar como a identidade do Job" \
    "$MIGRATION_SA" "roles/iam.serviceAccountUser" "serviceAccount:$DEPLOY_SA"

  assert_call_with '^gcloud iam roles (create|update)' \
    "papel do Scheduler limitado ao necessário" \
    "cloudscheduler.jobs.get" "cloudscheduler.jobs.update" \
    "cloudscheduler.jobs.pause" "cloudscheduler.jobs.enable"
  assert_no_calls 'cloudscheduler.jobs.(resume|create|delete)' \
    "papel do Scheduler não usa permissão inexistente nem cria ou apaga jobs"

  assert_secret_iam "$POOLED_SECRET" "$RUNTIME_SA" "runtime lê Neon Pooled"
  assert_secret_iam "$PFX_SECRET" "$RUNTIME_SA" "runtime lê o PFX"
  assert_secret_iam "$PFX_PASSWORD_SECRET" "$RUNTIME_SA" "runtime lê a senha do PFX"
  assert_secret_iam "$SCHEDULER_SECRET" "$RUNTIME_SA" "runtime lê o segredo do gatilho"
  assert_secret_iam "$ADMIN_SETUP_SECRET" "$RUNTIME_SA" "runtime lê o código de setup"
  assert_secret_iam "$DIRECT_SECRET" "$MIGRATION_SA" "Job lê somente a conexão Direct"

  assert_no_secret_iam "$DIRECT_SECRET" "$RUNTIME_SA" "runtime não lê a conexão Direct"
  assert_no_secret_iam "$POOLED_SECRET" "$MIGRATION_SA" "Job não lê a conexão Pooled"
  assert_no_secret_iam "$POOLED_SECRET" "$DEPLOY_SA" "CI não lê segredos"
  assert_no_member_role "$DEPLOY_SA" "roles/secretmanager.secretAccessor" \
    "identidade de deploy não pode ler segredos"
  assert_no_member_role "$MIGRATION_SA" "$SCHEDULER_ROLE" \
    "identidade do Job não pode operar o Scheduler"
  assert_no_member_role "$RUNTIME_SA" "roles/artifactregistry" \
    "identidade do serviço não escreve imagens"
  assert_no_member_role "$RUNTIME_SA" "roles/iam.serviceAccountUser" \
    "identidade do serviço não pode atuar como outras contas"
  assert_no_member_role "$MIGRATION_SA" "roles/iam.serviceAccountUser" \
    "identidade do Job não pode atuar como outras contas"
}

case_wif_claims() {
  run_provision fresh
  assert_status_zero "provisionamento fresh"

  local filter='^gcloud iam workload-identity-pools providers (create|update)-oidc'
  assert_calls "$filter" "provider OIDC do GitHub criado"
  assert_call_with "$filter" \
    "issuer do GitHub Actions em --issuer-uri" \
    "--issuer-uri" "https://token.actions.githubusercontent.com"
  assert_no_calls '(--issuer=|--issuer )' \
    "a CLI real não aceita --issuer; use --issuer-uri"
  assert_call_with "$filter" \
    "condição restringe o dono pelo ID numérico" \
    "assertion.repository_owner_id" "\"$GITHUB_OWNER_ID\""
  assert_call_with "$filter" \
    "condição restringe o repositório pelo ID numérico" \
    "assertion.repository_id" "\"$GITHUB_REPOSITORY_ID\""
  assert_call_with "$filter" \
    "condição restringe a branch main" \
    "assertion.ref" "\"refs/heads/main\""
  assert_call_with "$filter" \
    "condição restringe o workflow exato" \
    "assertion.workflow_ref" "\"$WORKFLOW_REF\""
  assert_call_with "$filter" \
    "mapeamento expõe repository_id para o principalSet" \
    "attribute.repository_id=assertion.repository_id"
  assert_call_with "$filter" \
    "mapeamento expõe repository_owner_id para a condição" \
    "attribute.repository_owner_id=assertion.repository_owner_id"
  assert_call_with "$filter" \
    "mapeamento expõe ref para a condição" \
    "attribute.ref=assertion.ref"
  assert_call_with "$filter" \
    "mapeamento expõe workflow_ref para a condição" \
    "attribute.workflow_ref=assertion.workflow_ref"
  assert_call_with '^gcloud iam service-accounts add-iam-policy-binding' \
    "somente o principalSet do repositório pode federar como deploy" \
    "$DEPLOY_SA" "roles/iam.workloadIdentityUser" \
    "principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$WIF_POOL/attribute.repository_id/$GITHUB_REPOSITORY_ID"

  local condition
  if ! condition="$(extract_wif_condition)"; then
    fail "condição WIF ausente no provider"
    return 0
  fi

  if [[ "$condition" == *"||"* ]]; then
    fail "condição WIF não pode usar OR (autorizaria claims alternativas)"
  fi

  local clause_count
  clause_count="$(wif_condition_clauses "$condition" | wc -l | tr -d ' ')"
  if [[ "${clause_count:-0}" -lt 4 ]]; then
    fail "condição WIF precisa das quatro igualdades: owner, repo, ref e workflow_ref (encontradas: ${clause_count:-0})"
  fi

  local file expected actual
  for file in "$FIXTURES_DIR"/claims/*.claims; do
    [[ -e "$file" ]] || continue
    expected="$(sed -n 's/^# expect:[[:space:]]*//p' "$file" | head -n 1)"
    if claims_allowed "$condition" "$file"; then
      actual="allow"
    else
      actual="deny"
    fi
    if [[ "$actual" != "$expected" ]]; then
      fail "claims $(basename "$file"): esperado $expected, obtido $actual"
    fi
  done
}

case_criacao_parcial() {
  run_provision partial
  assert_status_zero "provisionamento parcial"

  assert_count '^gcloud artifacts repositories create' 0 \
    "repositório existente não pode ser recriado"
  assert_calls '^gcloud artifacts repositories set-cleanup-policies' \
    "repositório existente recebe a política de duas versões"
  assert_no_calls '^gcloud artifacts repositories (update|delete)' \
    "repositório existente preserva o restante do recurso"
  assert_calls "$SERVICE_MUTATE" "serviço ausente é criado"
  assert_call_with "$SERVICE_MUTATE" \
    "serviço ausente usa a imagem de bootstrap por digest" \
    "--image" "$SERVICE_IMAGE"
  assert_calls '^gcloud run jobs create' "Job ausente é criado"
  assert_calls '^gcloud scheduler jobs create' "Scheduler ausente é criado"
  assert_count '^gcloud iam workload-identity-pools providers create-oidc' 0 \
    "provider WIF existente não pode ser recriado"
  assert_count '^gcloud iam roles create' 0 \
    "papel existente não pode ser recriado"
}

case_reexecucao() {
  run_provision existing
  assert_status_zero "reexecução"

  assert_count '^gcloud artifacts repositories create' 0 \
    "reexecução não recria o repositório"
  assert_count '^gcloud run jobs create' 0 \
    "reexecução não recria o Job"
  assert_count '^gcloud scheduler jobs create' 0 \
    "reexecução não recria o Scheduler"
  assert_count '^gcloud iam workload-identity-pools providers create-oidc' 0 \
    "reexecução não recria o provider WIF"
  assert_count '^gcloud iam roles create' 0 \
    "reexecução não recria o papel do Scheduler"
  assert_no_calls '^gcloud run services replace' \
    "reexecução não substitui a definição inteira do serviço"

  assert_calls '^gcloud scheduler jobs describe' \
    "reexecução consulta o job para distinguir ausente de negado"
  assert_scheduler_describe_limited
  assert_no_calls '^gcloud scheduler jobs (pause|resume|delete)' \
    "estado do Scheduler preservado"
  assert_no_calls '--schedule' "cron do Scheduler preservado"
  assert_no_calls '--paused' "estado pausado/ativo do Scheduler preservado"
  assert_no_calls '(--headers|--update-headers|--remove-headers|--clear-headers)' \
    "cabeçalho manual do Scheduler preservado"

  assert_no_calls '(--no-traffic|--to-latest|--update-traffic|--remove-tags|--set-tags|--tag[= ])' \
    "tráfego e tags preservados"
  assert_no_calls '--ingress[= ]internal' \
    "reexecução não fecha o ingress depois do cutover"
  assert_no_calls '^gcloud run jobs execute' \
    "Job de bootstrap continua sem execução"

  assert_file_not_contains "$CALL_LOG" "$SERVICE_IMAGE" \
    "reexecução não pode reaplicar a imagem de bootstrap do serviço"
  assert_file_not_contains "$CALL_LOG" "$MIGRATION_IMAGE" \
    "reexecução não pode reaplicar a imagem de bootstrap do Job"

  local bad_service bad_job
  bad_service="$( { grep -E "$SERVICE_MUTATE" "$CALL_LOG" | grep -- '--image' | grep -Fv -- "$ACTIVE_SERVICE_IMAGE"; } || true )"
  [[ -z "$bad_service" ]] || fail "reexecução alteraria a imagem ativa do serviço: $bad_service"
  bad_job="$( { grep -E "$JOB_MUTATE" "$CALL_LOG" | grep -- '--image' | grep -Fv -- "$ACTIVE_MIGRATION_IMAGE"; } || true )"
  [[ -z "$bad_job" ]] || fail "reexecução alteraria a imagem ativa do Job: $bad_job"

  assert_flag_value "$SERVICE_MUTATE" \
    "reexecução reaplica o mínimo do serviço zero" min 0
  assert_flag_value "$SERVICE_MUTATE" \
    "reexecução reaplica o máximo do serviço dois" max 2
  assert_no_calls '(--min-instances|--max-instances|--cpu-throttling|--no-cpu-throttling)' \
    "reexecução não altera flags de revisão (evita nova revisão e LATEST)"
  assert_calls '^gcloud artifacts repositories set-cleanup-policies' \
    "reexecução reaplica a política de duas versões"
  assert_call_with '^gcloud artifacts repositories set-cleanup-policies' \
    "reexecução usa a política em arquivo" "--policy"
  assert_no_calls '--dry-run' "reexecução aplica a política em modo efetivo"
  assert_no_calls '(--cleanup-policy|--keep-count)' \
    "reexecução não usa flags inexistentes de cleanup"
  assert_no_calls '^gcloud artifacts repositories (update|delete)' \
    "reexecução preserva o restante do repositório"
  assert_file_contains "$FAKE_STATE/cleanup-policy.json" '"type": "Delete"' \
    "reexecução mantém a remoção de qualquer tag"
  assert_file_contains "$FAKE_STATE/cleanup-policy.json" '"tagState": "ANY"' \
    "reexecução mantém a condição de qualquer tag"
  assert_file_contains "$FAKE_STATE/cleanup-policy.json" '"type": "Keep"' \
    "reexecução mantém a proteção das versões recentes"
  assert_file_contains "$FAKE_STATE/cleanup-policy.json" '"keepCount": 2' \
    "reexecução mantém duas versões"

  assert_file_contains "$RUN_OUT" "$SERVICE_URL" \
    "saída de verificação informa a URL pública do serviço"
  assert_file_not_contains "$RUN_OUT" "$SCHEDULER_HEADER_SENTINEL" \
    "saída não pode ecoar o cabeçalho manual do Scheduler"
  assert_file_not_contains "$RUN_ERR" "$SCHEDULER_HEADER_SENTINEL" \
    "erros não podem ecoar o cabeçalho manual do Scheduler"
}

case_ausente_versus_negado() {
  run_provision missing-service
  assert_status_zero "serviço ausente deve ser criado"
  assert_calls "$SERVICE_MUTATE" "serviço ausente é criado"
  assert_file_not_matches "$RUN_ERR" 'PERMISSION_DENIED|permiss[aã]o|acesso negado|403' \
    "ausente não pode ser diagnosticado como acesso negado"

  run_provision denied-service
  if [[ "$RUN_STATUS" -eq 0 ]]; then
    fail "acesso negado ao serviço deveria falhar"
  fi
  assert_file_matches "$RUN_ERR" 'PERMISSION_DENIED|permiss[aã]o|acesso negado|403' \
    "acesso negado precisa de diagnóstico de permissão"
  assert_file_not_matches "$RUN_ERR" 'NOT_FOUND|n[aã]o encontrado|ausente' \
    "acesso negado não pode ser diagnosticado como ausente"
  assert_no_calls '^gcloud run (deploy|services (replace|update))' \
    "acesso negado não pode criar nem alterar o serviço"
}

case_api_desativada() {
  run_provision api-disabled-service
  if [[ "$RUN_STATUS" -eq 0 ]]; then
    fail "API desativada ao consultar o serviço deveria falhar"
  fi
  assert_file_matches "$RUN_ERR" 'API.*desativada|has not been used in project|SERVICE_DISABLED' \
    "API desativada precisa de diagnóstico próprio"
  assert_file_not_matches "$RUN_ERR" 'NOT_FOUND|Cannot find|n[aã]o encontrado' \
    "API desativada não pode ser diagnosticada como recurso ausente"
  assert_no_calls '^gcloud run (deploy|services (replace|update))' \
    "API desativada não pode criar nem alterar o serviço"
}

case_diagnostico_ambiguo() {
  run_provision ambiguous-service
  if [[ "$RUN_STATUS" -eq 0 ]]; then
    fail "falha ambígua ao consultar o serviço deveria abortar"
  fi
  assert_file_matches "$RUN_ERR" 'falha ao consultar|i/o timeout' \
    "falha ambígua precisa de diagnóstico genérico"
  assert_file_not_matches "$RUN_ERR" 'NOT_FOUND|Cannot find|ausente|acesso negado' \
    "mensagem ambígua não pode virar ausente nem permissão"
  assert_no_calls '^gcloud run (deploy|services (replace|update))' \
    "mensagem ambígua não pode criar nem alterar o serviço"
}

case_identificador_403() {
  run_provision identifier-403-service
  if [[ "$RUN_STATUS" -eq 0 ]]; then
    fail "identificador contendo 403 deveria abortar como falha de consulta"
  fi
  assert_file_matches "$RUN_ERR" 'falha ao consultar|i/o timeout' \
    "identificador contendo 403 precisa de diagnóstico de falha de consulta"
  assert_file_not_matches "$RUN_ERR" 'PERMISSION_DENIED|permiss[aã]o|acesso negado|status[[:space:]]*[=:][[:space:]]*403|\[403\]' \
    "identificador contendo 403 não pode ser classificado como permissão"
  assert_no_calls '^gcloud run (deploy|services (replace|update))' \
    "falha ambígua não pode criar nem alterar o serviço"
}

case_permissao_status_403() {
  run_provision denied-status-service
  if [[ "$RUN_STATUS" -eq 0 ]]; then
    fail "status HTTP 403 deveria falhar"
  fi
  assert_file_matches "$RUN_ERR" 'PERMISSION_DENIED|permiss[aã]o|acesso negado' \
    "status HTTP 403 precisa de diagnóstico de permissão"
  assert_file_not_matches "$RUN_ERR" 'NOT_FOUND|Cannot find|n[aã]o encontrado|ausente' \
    "status HTTP 403 não pode ser diagnosticado como ausente"
  assert_no_calls '^gcloud run (deploy|services (replace|update))' \
    "status HTTP 403 não pode criar nem alterar o serviço"
}

case_ausente_job() {
  run_provision missing-job
  assert_status_zero "Job ausente deve ser criado"
  assert_calls '^gcloud run jobs create' "Job ausente é criado com Cannot find job"
  assert_file_not_matches "$RUN_ERR" 'PERMISSION_DENIED|permiss[aã]o|acesso negado|403|API.*desativada' \
    "Job ausente não pode ser diagnosticado como permissão ou API desativada"
}

case_setup_opcional() {
  run_provision_no_setup fresh
  assert_status_zero "provisionamento sem referência de setup"

  assert_file_not_contains "$CALL_LOG" "Seed__AdminSetupCode" \
    "sem --secret-admin-setup o serviço não recebe o código de setup"
  assert_no_secret_iam "$ADMIN_SETUP_SECRET" "$RUNTIME_SA" \
    "sem --secret-admin-setup o runtime não recebe binding do código destruído"
  assert_no_calls '^gcloud secrets add-iam-policy-binding .*'"$ADMIN_SETUP_SECRET" \
    "o código de setup não pode ser reintroduzido por binding"
}

case_setup_com_mercadopago() {
  run_provision fresh --secret-admin-setup "${ADMIN_SETUP_SECRET}:${ADMIN_SETUP_VERSION}" \
    --secret-mercadopago "${MERCADOPAGO_SECRET}:${MERCADOPAGO_VERSION}"
  if [[ "$RUN_STATUS" -eq 0 ]]; then
    fail "setup combinado com a referência versionada do Mercado Pago deveria falhar"
  fi
  assert_file_matches "$RUN_ERR" 'não podem ser combinados|remov' \
    "combinação setup + Mercado Pago precisa de diagnóstico claro"
  assert_no_calls '^gcloud run (deploy|services update)' \
    "combinação rejeitada não pode criar nem alterar o serviço"
}

case_mercadopago_resource() {
  run_provision fresh --secret-mercadopago-resource "$MERCADOPAGO_SECRET" \
    --secret-admin-setup "${ADMIN_SETUP_SECRET}:${ADMIN_SETUP_VERSION}"
  assert_status_zero "setup com recurso Mercado Pago ainda sem versão"

  assert_secret_iam "$MERCADOPAGO_SECRET" "$RUNTIME_SA" \
    "recurso Mercado Pago sem versão recebe binding pelo nome"
  assert_no_secret_binding "$SERVICE_MUTATE" "MercadoPago__CredentialsJson" \
    "$MERCADOPAGO_SECRET" "recurso sem versão não entra no serviço"
  assert_secret_binding "$SERVICE_MUTATE" "Seed__AdminSetupCode" \
    "$ADMIN_SETUP_SECRET" "$ADMIN_SETUP_VERSION" \
    "fase de setup mantém o código temporário"
}

case_scheduler_negado() {
  run_provision denied-scheduler
  if [[ "$RUN_STATUS" -eq 0 ]]; then
    fail "acesso negado ao Scheduler deveria falhar"
  fi
  assert_file_matches "$RUN_ERR" 'PERMISSION_DENIED|permiss[aã]o|acesso negado|403' \
    "acesso negado ao Scheduler precisa de diagnóstico de permissão"
  assert_file_not_matches "$RUN_ERR" 'NOT_FOUND|n[aã]o encontrado|ausente' \
    "acesso negado ao Scheduler não pode ser tratado como ausente"
  assert_no_calls '^gcloud scheduler jobs (create|update|pause|resume|delete)' \
    "acesso negado não pode alterar o Scheduler"
  assert_file_not_contains "$RUN_OUT" "$SCHEDULER_HEADER_SENTINEL" \
    "saída não pode ecoar o cabeçalho do job"
  assert_file_not_contains "$RUN_ERR" "$SCHEDULER_HEADER_SENTINEL" \
    "erros não podem ecoar o cabeçalho do job"
}

case_dados_sensiveis() {
  run_provision fresh
  assert_status_zero "provisionamento fresh"

  assert_file_not_contains "$RUN_OUT" "$SCHEDULER_HEADER_SENTINEL" \
    "saída não pode conter o cabeçalho manual do Scheduler"
  assert_file_not_contains "$RUN_ERR" "$SCHEDULER_HEADER_SENTINEL" \
    "erros não podem conter o cabeçalho manual do Scheduler"
  assert_file_not_contains "$RUN_OUT" "$SECRET_VALUE_SENTINEL" \
    "saída não pode conter valor de segredo"
  assert_file_not_contains "$RUN_ERR" "$SECRET_VALUE_SENTINEL" \
    "erros não podem conter valor de segredo"
  assert_no_calls '^gcloud secrets versions access' \
    "o provisionamento nunca lê valores do Secret Manager"
  assert_no_calls '(--headers|--update-headers|--remove-headers|--clear-headers)' \
    "o provisionamento nunca escreve o cabeçalho do Scheduler"
  assert_scheduler_describe_limited

  if [[ ! -s "$RUN_OUT" ]]; then
    fail "saída de verificação vazia (esperado ao menos a URL pública)"
  fi
  assert_file_contains "$RUN_OUT" "$SERVICE_URL" \
    "saída de verificação mostra apenas campos públicos necessários (URL)"
}

case_mercadopago() {
  run_provision_no_setup fresh --secret-mercadopago "${MERCADOPAGO_SECRET}:${MERCADOPAGO_VERSION}"
  assert_status_zero "provisionamento fresh com Mercado Pago depois da remoção do setup"

  assert_secret_binding "$SERVICE_MUTATE" "MercadoPago__CredentialsJson" \
    "$MERCADOPAGO_SECRET" "$MERCADOPAGO_VERSION" \
    "serviço recebe o JSON do Mercado Pago quando configurado"
  assert_secret_binding "$SERVICE_MUTATE" "ConnectionStrings__Default" \
    "$POOLED_SECRET" "$POOLED_VERSION" \
    "bundle do Mercado Pago não substitui a conexão Pooled"
  assert_secret_binding "$JOB_MUTATE" "ConnectionStrings__Default" \
    "$DIRECT_SECRET" "$DIRECT_VERSION" \
    "Job continua somente com a conexão Direct"
  assert_no_secret_binding "$JOB_MUTATE" "MercadoPago__CredentialsJson" \
    "$MERCADOPAGO_SECRET" "Job não recebe credenciais do Mercado Pago"
}

case_scheduler_recupera_pausa() {
  run_provision enabled-placeholder
  assert_status_zero "recuperação de pausa pendente"

  assert_count '^gcloud scheduler jobs create' 0 \
    "recuperação não recria o Scheduler"
  assert_calls '^gcloud scheduler jobs pause' \
    "Scheduler habilitado com o cron placeholder é pausado"
  assert_file_contains "$FAKE_STATE/scheduler.state" "PAUSED" \
    "Scheduler termina pausado após a recuperação"
  assert_no_calls '^gcloud scheduler jobs (update|resume|delete)' \
    "recuperação não altera a definição do job"
  assert_no_calls '--schedule' \
    "recuperação não altera o cron"
  assert_no_calls '--paused' \
    "recuperação não usa o flag não documentado"
  assert_no_calls '(--headers|--update-headers|--remove-headers|--clear-headers)' \
    "recuperação não toca no cabeçalho manual"
  assert_scheduler_describe_limited

  assert_no_calls '^gcloud run services replace' \
    "recuperação não substitui a definição do serviço"
  assert_no_calls '(--no-traffic|--to-latest|--update-traffic|--remove-tags|--set-tags|--tag[= ])' \
    "tráfego e tags preservados na recuperação"
  assert_no_calls '--ingress[= ]internal' \
    "recuperação não fecha o ingress depois do cutover"
  assert_file_not_contains "$CALL_LOG" "$SERVICE_IMAGE" \
    "recuperação não reaplica a imagem de bootstrap do serviço"
  assert_file_not_contains "$CALL_LOG" "$MIGRATION_IMAGE" \
    "recuperação não reaplica a imagem de bootstrap do Job"
}

case_scheduler_pausa_negada() {
  run_provision pause-denied
  if [[ "$RUN_STATUS" -eq 0 ]]; then
    fail "pausa de recuperação negada deveria falhar"
  fi
  assert_file_matches "$RUN_ERR" 'PERMISSION_DENIED|permiss[aã]o|acesso negado|403' \
    "pausa negada precisa de diagnóstico de permissão"
  assert_file_not_matches "$RUN_ERR" 'NOT_FOUND|n[aã]o encontrado|ausente' \
    "pausa negada não pode ser diagnosticada como ausente"
  assert_calls '^gcloud scheduler jobs pause' \
    "a pausa de recuperação foi tentada"
  assert_no_calls '^gcloud scheduler jobs (create|update|resume|delete)' \
    "pausa negada não recria nem altera o job"
  assert_no_calls '--schedule' \
    "pausa negada não altera o cron"
  assert_no_calls '--paused' \
    "pausa negada não usa --paused"
  assert_file_not_contains "$RUN_OUT" "$SCHEDULER_HEADER_SENTINEL" \
    "saída não pode ecoar o cabeçalho do job"
  assert_file_not_contains "$RUN_ERR" "$SCHEDULER_HEADER_SENTINEL" \
    "erros não podem ecoar o cabeçalho do job"
  assert_scheduler_describe_limited
}

case_scheduler_criacao_pausa_negada() {
  run_provision create-pause-denied
  if [[ "$RUN_STATUS" -eq 0 ]]; then
    fail "pausa negada após criação deveria falhar"
  fi
  assert_calls '^gcloud scheduler jobs create' \
    "Scheduler foi criado antes da pausa"
  assert_call_with '^gcloud scheduler jobs create' \
    "criação usa o cron placeholder" \
    "--schedule" "$SCHEDULER_PLACEHOLDER_SCHEDULE"
  assert_calls '^gcloud scheduler jobs pause' \
    "a pausa foi tentada após a criação"
  assert_file_contains "$FAKE_STATE/scheduler.state" "ENABLED" \
    "job fica habilitado quando a pausa falha"
  assert_file_matches "$RUN_ERR" 'PERMISSION_DENIED|permiss[aã]o|acesso negado|403' \
    "pausa negada após criação precisa de diagnóstico de permissão"
  assert_file_not_matches "$RUN_ERR" 'NOT_FOUND|n[aã]o encontrado|ausente' \
    "pausa negada após criação não pode ser diagnosticada como ausente"
  assert_no_calls '^gcloud scheduler jobs (update|resume|delete)' \
    "pausa negada não altera a definição do job"
  assert_no_calls '--paused' \
    "criação não usa --paused (não documentado)"
  assert_file_not_contains "$RUN_OUT" "$SCHEDULER_HEADER_SENTINEL" \
    "saída não pode ecoar o cabeçalho do job"
  assert_file_not_contains "$RUN_ERR" "$SCHEDULER_HEADER_SENTINEL" \
    "erros não podem ecoar o cabeçalho do job"
  assert_scheduler_describe_limited
}

# --- runner -----------------------------------------------------------------

run_case() {
  local name="$1" function="$2"

  CASE_FAILURES=0
  CASE_INDEX=$((CASE_INDEX + 1))
  printf '\n# --- caso %d: %s ---\n' "$CASE_INDEX" "$name"
  "$function"

  if [[ "$CASE_FAILURES" -eq 0 ]]; then
    printf 'ok %d - %s\n' "$CASE_INDEX" "$name"
  else
    printf 'not ok %d - %s (%d falha(s))\n' "$CASE_INDEX" "$name" "$CASE_FAILURES"
    CASE_FAILED=$((CASE_FAILED + 1))
    sed -n '1,12p' "$RUN_OUT" 2>/dev/null | while IFS= read -r line; do
      printf '#   out| %s\n' "$line"
    done
    sed -n '1,12p' "$RUN_ERR" 2>/dev/null | while IFS= read -r line; do
      printf '#   err| %s\n' "$line"
    done
  fi
}

main() {
  printf 'TAP version 13\n'
  printf '# contrato offline de infra/provision-deploy.sh (tarefas 4.1-4.3)\n'

  if ! self_test_fake; then
    printf '# self-test do gcloud simulado falhou; abortando para não mascarar erro de fixture.\n'
    exit 3
  fi

  run_case "ajuda_e_interface" case_help
  run_case "artefato_com_duas_versoes" case_artefato
  run_case "servico_na_franquia" case_servico
  run_case "servico_com_cada_segredo" case_servico_segredos
  run_case "job_direct_sem_execucao" case_job
  run_case "scheduler_pausado_utc" case_scheduler
  run_case "tres_identidades_e_iam" case_identidades_e_iam
  run_case "wif_claims_autorizadas_e_recusadas" case_wif_claims
  run_case "criacao_parcial" case_criacao_parcial
  run_case "reexecucao_preserva" case_reexecucao
  run_case "ausente_versus_negado" case_ausente_versus_negado
  run_case "api_desativada" case_api_desativada
  run_case "diagnostico_ambiguo" case_diagnostico_ambiguo
  run_case "identificador_403_nao_e_permissao" case_identificador_403
  run_case "permissao_por_status_403" case_permissao_status_403
  run_case "job_ausente" case_ausente_job
  run_case "setup_opcional" case_setup_opcional
  run_case "setup_com_mercadopago" case_setup_com_mercadopago
  run_case "mercadopago_recurso_sem_versao" case_mercadopago_resource
  run_case "scheduler_negado" case_scheduler_negado
  run_case "sem_dados_sensiveis" case_dados_sensiveis
  run_case "mercadopago_opcional" case_mercadopago
  run_case "scheduler_recupera_pausa_pendente" case_scheduler_recupera_pausa
  run_case "scheduler_pausa_negada" case_scheduler_pausa_negada
  run_case "scheduler_criacao_pausa_negada" case_scheduler_criacao_pausa_negada

  printf '\n# resumo: %d caso(s), %d com falha\n' "$CASE_INDEX" "$CASE_FAILED"
  if [[ "$CASE_FAILED" -ne 0 ]]; then
    exit 1
  fi
  exit 0
}

main "$@"
