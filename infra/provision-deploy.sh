#!/usr/bin/env bash
# provision-deploy.sh — provisionamento idempotente da API no GCP (custo zero).
#
# Escopo desta entrega (tarefa 4.2): cria ou reconcilia o Artifact Registry
# regional com política de duas versões, o serviço Cloud Run de bootstrap, o
# Cloud Run Job de migração de bootstrap e o Cloud Scheduler. A política do
# Artifact Registry é aplicada com `gcloud artifacts repositories
# set-cleanup-policies` (JSON efetivo, sem recriar nem atualizar o restante do
# repositório). O job do Scheduler é criado habilitado, como a CLI documentada
# exige, e pausado logo em seguida com `gcloud scheduler jobs pause`; se a
# pausa falhar, a próxima execução a conclui desde que o job ainda use o cron
# placeholder. Os vínculos IAM por segredo, o papel customizado do Scheduler e
# a configuração WIF pertencem à tarefa 4.3 e entram em ensure_iam_bootstrap,
# antes do serviço.
#
# Execução manual por Lucas (passo M3), no Cloud Shell autenticado. O script
# recebe apenas parâmetros públicos: nomes, regiões, identidades, versões e
# imagens presas por digest. Nenhum valor de segredo é lido, impresso ou
# passado por argumento; o serviço e o Job só recebem referências
# "nome:versão" via --set-secrets. O cabeçalho
# X-Registration-Schedule-Secret do Scheduler é configurado manualmente no
# Console e nunca é lido nem escrito por este script.
#
# Exemplo de execução (substitua os valores públicos; não há segredos aqui):
#   bash infra/provision-deploy.sh \
#     --project meu-projeto \
#     --region us-east1 \
#     --repository fa-api \
#     --service fa-api \
#     --migration-job fa-api-migrate \
#     --scheduler-job fa-openings \
#     --scheduler-role faSchedulerOperator \
#     --runtime-service-account fa-api-runtime@meu-projeto.iam.gserviceaccount.com \
#     --migration-service-account fa-api-migrate@meu-projeto.iam.gserviceaccount.com \
#     --deploy-service-account fa-api-deploy@meu-projeto.iam.gserviceaccount.com \
#     --service-image us-east1-docker.pkg.dev/meu-projeto/fa-api/bootstrap-api@sha256:... \
#     --migration-image us-east1-docker.pkg.dev/meu-projeto/fa-api/bootstrap-migrate@sha256:... \
#     --github-owner LucasKohler \
#     --github-owner-id 12345678 \
#     --github-repository FutebolAtemporal \
#     --github-repository-id 87654321 \
#     --wif-pool github-actions \
#     --wif-provider deploy-api \
#     --secret-pooled fa-db-pooled:1 \
#     --secret-direct fa-db-direct:1 \
#     --secret-pfx fa-dp-pfx:1 \
#     --secret-pfx-password fa-dp-pfx-password:1 \
#     --secret-scheduler fa-scheduler-trigger:1 \
#     --secret-admin-setup fa-admin-setup:1
#
# Saída de verificação: somente campos públicos (nomes e URL do serviço).
# Recursos ausentes (NOT_FOUND) são criados; PERMISSION_DENIED aborta sem
# alterar o recurso afetado. Em reexecução, a imagem ativa, o tráfego e a
# definição de um job operado (cron real, estado e cabeçalho) são preservados.
# No serviço existente, somente os limites service-level são reaplicados, para
# não criar revisão nem mover o tráfego LATEST; a política do Artifact
# Registry é reaplicada e a pausa pendente do bootstrap é concluída.
#
# Validador offline (tarefa 4.1):
#   bash infra/tests/provision-deploy.contract.test.sh

set -euo pipefail

# Cron inicial válido e inerte: o job é criado habilitado, pausado em seguida
# e o app grava a agenda efetiva (minuto, hora, dia e mês do próximo instante,
# dia da semana *) após cada salvamento/execução válida. O placeholder também
# identifica a pausa pendente do bootstrap em uma reexecução.
SCHEDULER_PLACEHOLDER_SCHEDULE="0 0 1 1 *"

# Política efetiva do Artifact Registry: mantém as duas versões mais recentes
# de cada pacote e remove as demais, qualquer que seja o estado da tag. O
# `repositories set-cleanup-policies` substitui apenas a lista de políticas;
# formato, localização e o restante do recurso são preservados.
CLEANUP_POLICY_JSON='[
  {
    "name": "keep-two-recent",
    "action": {
      "type": "Keep"
    },
    "mostRecentVersions": {
      "keepCount": 2
    }
  },
  {
    "name": "delete-any-tag",
    "action": {
      "type": "Delete"
    },
    "condition": {
      "tagState": "ANY"
    }
  }
]'

PROJECT=""
REGION=""
REPOSITORY=""
SERVICE=""
MIGRATION_JOB=""
SCHEDULER_JOB=""
SCHEDULER_ROLE=""
RUNTIME_SA=""
MIGRATION_SA=""
DEPLOY_SA=""
SERVICE_IMAGE=""
MIGRATION_IMAGE=""
GITHUB_OWNER=""
GITHUB_OWNER_ID=""
GITHUB_REPOSITORY=""
GITHUB_REPOSITORY_ID=""
WIF_POOL=""
WIF_PROVIDER=""
SECRET_POOLED=""
SECRET_DIRECT=""
SECRET_PFX=""
SECRET_PFX_PASSWORD=""
SECRET_SCHEDULER=""
SECRET_ADMIN_SETUP=""
SECRET_MERCADOPAGO=""

SERVICE_URL_VALUE=""
SERVICE_ENV_VARS=""
SERVICE_SECRET_BINDINGS=""
LAST_OUT=""
LAST_ERR=""
scheduler_exists=0
scheduler_state=""
scheduler_schedule=""
scheduler_created=0
scheduler_paused=0

usage() {
  printf '%s\n' 'Uso:
  bash infra/provision-deploy.sh [flags]

Flags obrigatórias:
  --project ID
  --region REGION
  --repository NAME
  --service NAME
  --migration-job NAME
  --scheduler-job NAME
  --scheduler-role ID
  --runtime-service-account EMAIL
  --migration-service-account EMAIL
  --deploy-service-account EMAIL
  --service-image IMAGE@sha256:DIGEST
  --migration-image IMAGE@sha256:DIGEST
  --github-owner OWNER
  --github-owner-id ID
  --github-repository REPOSITORY
  --github-repository-id ID
  --wif-pool NAME
  --wif-provider NAME
  --secret-pooled NAME:VERSION
  --secret-direct NAME:VERSION
  --secret-pfx NAME:VERSION
  --secret-pfx-password NAME:VERSION
  --secret-scheduler NAME:VERSION
  --secret-admin-setup NAME:VERSION

Flags opcionais:
  --secret-mercadopago NAME:VERSION  JSON do Mercado Pago já publicado no Secret Manager
  --help                             mostra esta ajuda e não chama o gcloud

Observações:
  - O script não lê valores de segredo; use apenas referências nome:versão.
  - Na criação, o serviço usa ingress interno, limites service-level (--min=0,
    --max=2), limites de revisão (--min-instances=0, --max-instances=2) e
    cobrança por requisição explícita (--cpu-throttling), com invocação
    pública pré-configurada para o cutover. Em serviço existente, somente
    --min/--max são reaplicados, sem criar revisão nem mover o LATEST.
  - O Artifact Registry recebe a política efetiva de duas versões via
    set-cleanup-policies: Delete para tagState ANY e Keep mostRecentVersions
    keepCount 2, sem --dry-run e sem alterar o restante do repositório.
  - O Job de migração usa somente a conexão Direct, fica com uma tarefa, sem
    retentativa automática, prazo finito e não é executado no provisionamento.
  - O Scheduler usa UTC, retry de até 600s e não recebe cabeçalho; é criado
    habilitado e pausado em seguida. Configure X-Registration-Schedule-Secret
    manualmente no Console antes de habilitar a agenda.
  - Reexecutar preserva imagem ativa, tráfego e um job operado; conclui a
    pausa apenas quando o job ainda usa o cron placeholder do bootstrap.'
}

die() {
  printf 'ERRO: %s\n' "$*" >&2
  exit 1
}

info() {
  printf '%s\n' "$*"
}

parse_args() {
  local raw opt val

  while (($# > 0)); do
    raw="$1"
    shift

    case "$raw" in
      -h|--help)
        usage
        exit 0
        ;;
      --*=*)
        opt="${raw%%=*}"
        val="${raw#*=}"
        ;;
      --*)
        opt="$raw"
        if (($# == 0)); then
          die "faltou valor para ${opt}"
        fi
        val="$1"
        shift
        ;;
      *)
        die "argumento inesperado: ${raw}"
        ;;
    esac

    case "$opt" in
      --project) PROJECT="$val" ;;
      --region) REGION="$val" ;;
      --repository) REPOSITORY="$val" ;;
      --service) SERVICE="$val" ;;
      --migration-job) MIGRATION_JOB="$val" ;;
      --scheduler-job) SCHEDULER_JOB="$val" ;;
      --scheduler-role) SCHEDULER_ROLE="$val" ;;
      --runtime-service-account) RUNTIME_SA="$val" ;;
      --migration-service-account) MIGRATION_SA="$val" ;;
      --deploy-service-account) DEPLOY_SA="$val" ;;
      --service-image) SERVICE_IMAGE="$val" ;;
      --migration-image) MIGRATION_IMAGE="$val" ;;
      --github-owner) GITHUB_OWNER="$val" ;;
      --github-owner-id) GITHUB_OWNER_ID="$val" ;;
      --github-repository) GITHUB_REPOSITORY="$val" ;;
      --github-repository-id) GITHUB_REPOSITORY_ID="$val" ;;
      --wif-pool) WIF_POOL="$val" ;;
      --wif-provider) WIF_PROVIDER="$val" ;;
      --secret-pooled) SECRET_POOLED="$val" ;;
      --secret-direct) SECRET_DIRECT="$val" ;;
      --secret-pfx) SECRET_PFX="$val" ;;
      --secret-pfx-password) SECRET_PFX_PASSWORD="$val" ;;
      --secret-scheduler) SECRET_SCHEDULER="$val" ;;
      --secret-admin-setup) SECRET_ADMIN_SETUP="$val" ;;
      --secret-mercadopago) SECRET_MERCADOPAGO="$val" ;;
      *) die "parâmetro desconhecido: ${opt}" ;;
    esac
  done
}

require_value() {
  local flag="$1"
  local value="$2"
  [[ -n "$value" ]] || die "faltou ${flag}"
}

validate_secret_ref() {
  local flag="$1"
  local ref="$2"
  [[ "$ref" == *:* ]] || die "${flag} deve usar o formato nome:versão"
  [[ -n "${ref%%:*}" ]] || die "${flag}: nome do segredo vazio"
  [[ -n "${ref##*:}" ]] || die "${flag}: versão vazia"
}

validate_args() {
  require_value --project "$PROJECT"
  require_value --region "$REGION"
  require_value --repository "$REPOSITORY"
  require_value --service "$SERVICE"
  require_value --migration-job "$MIGRATION_JOB"
  require_value --scheduler-job "$SCHEDULER_JOB"
  require_value --scheduler-role "$SCHEDULER_ROLE"
  require_value --runtime-service-account "$RUNTIME_SA"
  require_value --migration-service-account "$MIGRATION_SA"
  require_value --deploy-service-account "$DEPLOY_SA"
  require_value --service-image "$SERVICE_IMAGE"
  require_value --migration-image "$MIGRATION_IMAGE"
  require_value --github-owner "$GITHUB_OWNER"
  require_value --github-owner-id "$GITHUB_OWNER_ID"
  require_value --github-repository "$GITHUB_REPOSITORY"
  require_value --github-repository-id "$GITHUB_REPOSITORY_ID"
  require_value --wif-pool "$WIF_POOL"
  require_value --wif-provider "$WIF_PROVIDER"
  require_value --secret-pooled "$SECRET_POOLED"
  require_value --secret-direct "$SECRET_DIRECT"
  require_value --secret-pfx "$SECRET_PFX"
  require_value --secret-pfx-password "$SECRET_PFX_PASSWORD"
  require_value --secret-scheduler "$SECRET_SCHEDULER"
  require_value --secret-admin-setup "$SECRET_ADMIN_SETUP"

  validate_secret_ref --secret-pooled "$SECRET_POOLED"
  validate_secret_ref --secret-direct "$SECRET_DIRECT"
  validate_secret_ref --secret-pfx "$SECRET_PFX"
  validate_secret_ref --secret-pfx-password "$SECRET_PFX_PASSWORD"
  validate_secret_ref --secret-scheduler "$SECRET_SCHEDULER"
  validate_secret_ref --secret-admin-setup "$SECRET_ADMIN_SETUP"
  if [[ -n "$SECRET_MERCADOPAGO" ]]; then
    validate_secret_ref --secret-mercadopago "$SECRET_MERCADOPAGO"
  fi

  [[ "$SERVICE_IMAGE" == *@sha256:* ]] ||
    die "--service-image deve ser uma imagem por digest (@sha256:...)"
  [[ "$MIGRATION_IMAGE" == *@sha256:* ]] ||
    die "--migration-image deve ser uma imagem por digest (@sha256:...)"
  [[ "$GITHUB_OWNER_ID" =~ ^[0-9]+$ ]] ||
    die "--github-owner-id deve ser numérico"
  [[ "$GITHUB_REPOSITORY_ID" =~ ^[0-9]+$ ]] ||
    die "--github-repository-id deve ser numérico"
}

build_service_config() {
  SERVICE_ENV_VARS="ASPNETCORE_ENVIRONMENT=Production,Database__UseSqlite=false,Database__InitializeOnStartup=false"

  SERVICE_SECRET_BINDINGS="ConnectionStrings__Default=${SECRET_POOLED}"
  SERVICE_SECRET_BINDINGS+=",DataProtection__CertificateBase64=${SECRET_PFX}"
  SERVICE_SECRET_BINDINGS+=",DataProtection__CertificatePassword=${SECRET_PFX_PASSWORD}"
  SERVICE_SECRET_BINDINGS+=",RegistrationSchedule__TriggerSecret=${SECRET_SCHEDULER}"
  SERVICE_SECRET_BINDINGS+=",Seed__AdminSetupCode=${SECRET_ADMIN_SETUP}"
  if [[ -n "$SECRET_MERCADOPAGO" ]]; then
    SERVICE_SECRET_BINDINGS+=",MercadoPago__CredentialsJson=${SECRET_MERCADOPAGO}"
  fi
}

# Executa gcloud capturando stdout em LAST_OUT e stderr em LAST_ERR. Retorna 0
# em sucesso e 1 em falha, sem deixar o set -e abortar antes da classificação.
gcloud_capture() {
  local errfile out
  errfile="$(mktemp)" || die "não foi possível criar arquivo temporário"
  LAST_OUT=""
  LAST_ERR=""

  if out="$("$@" 2>"$errfile")"; then
    LAST_OUT="$out"
    rm -f "$errfile"
    return 0
  fi

  LAST_ERR="$(<"$errfile")"
  rm -f "$errfile"
  return 1
}

# Distingue recurso ausente (retorna 1) de falha de permissão ou erro
# inesperado (aborta). Só é chamado em contexto de `if`.
describe_or_absent() {
  local label="$1"
  shift

  if gcloud_capture "$@"; then
    return 0
  fi

  case "$LAST_ERR" in
    *NOT_FOUND*)
      return 1
      ;;
    *PERMISSION_DENIED*|*permission*|*Permission*|*403*)
      die "acesso negado (PERMISSION_DENIED) ao consultar ${label}; confirme as permissões do operador e tente novamente"
      ;;
    *)
      die "falha ao consultar ${label}: ${LAST_ERR:-sem detalhes do gcloud}"
      ;;
  esac
}

first_line() {
  local value="$1"
  value="${value%%$'\n'*}"
  value="${value%$'\r'}"
  printf '%s' "$value"
}

check_scheduler() {
  local sched_name=""
  local sched_uri=""

  scheduler_exists=0
  scheduler_state=""
  scheduler_schedule=""

  if describe_or_absent "Cloud Scheduler '${SCHEDULER_JOB}'" \
      gcloud scheduler jobs describe "$SCHEDULER_JOB" \
        --project="$PROJECT" \
        --location="$REGION" \
        --format='value(name,state,schedule,httpTarget.uri)'; then
    scheduler_exists=1
    IFS=$'\t' read -r sched_name scheduler_state scheduler_schedule sched_uri <<<"$LAST_OUT" || true
    info "Cloud Scheduler: ${SCHEDULER_JOB} já existe (estado ${scheduler_state:-desconhecido}); definição preservada."
  fi
}

apply_cleanup_policy() {
  local policy_file
  policy_file="$(mktemp)" || die "não foi possível criar arquivo temporário para a política de limpeza"
  printf '%s\n' "$CLEANUP_POLICY_JSON" >"$policy_file"

  if ! gcloud_capture gcloud artifacts repositories set-cleanup-policies "$REPOSITORY" \
      --project="$PROJECT" \
      --location="$REGION" \
      --policy="$policy_file" \
      --quiet; then
    rm -f "$policy_file"
    case "$LAST_ERR" in
      *PERMISSION_DENIED*|*permission*|*Permission*|*403*)
        die "acesso negado (PERMISSION_DENIED) ao aplicar a política de limpeza do repositório '${REPOSITORY}'"
        ;;
      *)
        die "falha ao aplicar a política de limpeza do repositório '${REPOSITORY}': ${LAST_ERR:-sem detalhes}"
        ;;
    esac
  fi

  rm -f "$policy_file"
  info "Artifact Registry: política de duas versões aplicada em ${REPOSITORY}."
}

reconcile_repository() {
  if describe_or_absent "repositório Artifact Registry '${REPOSITORY}'" \
      gcloud artifacts repositories describe "$REPOSITORY" \
        --project="$PROJECT" \
        --location="$REGION" \
        --format='value(name)'; then
    info "Artifact Registry: reaplicando a política de duas versões em ${REPOSITORY}."
  else
    info "Artifact Registry: criando ${REPOSITORY} (Docker, ${REGION})."
    gcloud artifacts repositories create "$REPOSITORY" \
      --project="$PROJECT" \
      --location="$REGION" \
      --repository-format=docker \
      --description="Imagens da API Futebol Atemporal" \
      --quiet
  fi

  apply_cleanup_policy
}

ensure_iam_bootstrap() {
  # Tarefa 4.3: preencher com os bindings IAM (deploy -> runtime/migração,
  # secretAccessor do runtime e do Job, papel customizado do Scheduler e WIF).
  # Precisa rodar antes de reconcile_service: a primeira revisão do Cloud Run
  # resolve --set-secrets na inicialização; sem o secretAccessor do runtime a
  # revisão não fica pronta e o deploy falha. Nesta entrega (4.2) a função é
  # intencionalmente vazia.
  :
}

reconcile_service() {
  local url

  if describe_or_absent "serviço Cloud Run '${SERVICE}'" \
      gcloud run services describe "$SERVICE" \
        --project="$PROJECT" \
        --region="$REGION" \
        --format='value(status.url)'; then
    url="$(first_line "$LAST_OUT")"
    [[ -n "$url" ]] || die "o serviço '${SERVICE}' existe, mas a URL não foi retornada"
    SERVICE_URL_VALUE="$url"

    info "Cloud Run: reaplicando mínimo 0 e máximo 2 do serviço ${SERVICE} sem criar revisão."
    gcloud run services update "$SERVICE" \
      --project="$PROJECT" \
      --region="$REGION" \
      --min=0 \
      --max=2 \
      --quiet
    return 0
  fi

  info "Cloud Run: criando o serviço ${SERVICE} com a imagem de bootstrap."
  gcloud run deploy "$SERVICE" \
    --project="$PROJECT" \
    --region="$REGION" \
    --image="$SERVICE_IMAGE" \
    --ingress=internal \
    --min-instances=0 \
    --max-instances=2 \
    --min=0 \
    --max=2 \
    --cpu-throttling \
    --allow-unauthenticated \
    --service-account="$RUNTIME_SA" \
    --set-env-vars="$SERVICE_ENV_VARS" \
    --set-secrets="$SERVICE_SECRET_BINDINGS" \
    --quiet

  if ! gcloud_capture gcloud run services describe "$SERVICE" \
      --project="$PROJECT" \
      --region="$REGION" \
      --format='value(status.url)'; then
    die "o serviço '${SERVICE}' foi criado, mas a URL não pôde ser consultada: ${LAST_ERR:-sem detalhes}"
  fi

  url="$(first_line "$LAST_OUT")"
  [[ -n "$url" ]] || die "o serviço '${SERVICE}' foi criado, mas a URL retornada está vazia"
  SERVICE_URL_VALUE="$url"
}

reconcile_job() {
  if describe_or_absent "Job de migração '${MIGRATION_JOB}'" \
      gcloud run jobs describe "$MIGRATION_JOB" \
        --project="$PROJECT" \
        --region="$REGION" \
        --format='value(metadata.name)'; then
    info "Cloud Run Job: ${MIGRATION_JOB} já existe; imagem e configuração preservadas."
    return 0
  fi

  info "Cloud Run Job: criando ${MIGRATION_JOB} (bootstrap, sem execução)."
  gcloud run jobs create "$MIGRATION_JOB" \
    --project="$PROJECT" \
    --region="$REGION" \
    --image="$MIGRATION_IMAGE" \
    --service-account="$MIGRATION_SA" \
    --set-secrets="ConnectionStrings__Default=${SECRET_DIRECT}" \
    --set-env-vars="Database__UseSqlite=false" \
    --tasks=1 \
    --max-retries=0 \
    --task-timeout=900s \
    --args="--migrate-only" \
    --quiet
}

pause_scheduler() {
  if ! gcloud_capture gcloud scheduler jobs pause "$SCHEDULER_JOB" \
      --project="$PROJECT" \
      --location="$REGION" \
      --quiet; then
    case "$LAST_ERR" in
      *PERMISSION_DENIED*|*permission*|*Permission*|*403*)
        die "o Cloud Scheduler '${SCHEDULER_JOB}' ficou habilitado porque a pausa foi negada (PERMISSION_DENIED); pause-o antes de qualquer disparo e repita o provisionamento"
        ;;
      *)
        die "o Cloud Scheduler '${SCHEDULER_JOB}' ficou habilitado porque a pausa falhou: ${LAST_ERR:-sem detalhes}; pause-o antes de qualquer disparo e repita o provisionamento"
        ;;
    esac
  fi

  scheduler_paused=1
  info "Cloud Scheduler: ${SCHEDULER_JOB} pausado."
}

reconcile_scheduler() {
  if [[ "$scheduler_exists" -eq 1 ]]; then
    if [[ "$scheduler_state" == "ENABLED" && "$scheduler_schedule" == "$SCHEDULER_PLACEHOLDER_SCHEDULE" ]]; then
      info "Cloud Scheduler: ${SCHEDULER_JOB} está habilitado com o cron placeholder; concluindo a pausa do bootstrap."
      pause_scheduler
    else
      info "Cloud Scheduler: ${SCHEDULER_JOB} já existe; estado, agenda e cabeçalho preservados."
    fi
    return 0
  fi

  [[ -n "$SERVICE_URL_VALUE" ]] ||
    die "URL do serviço indisponível para criar o Cloud Scheduler"

  info "Cloud Scheduler: criando ${SCHEDULER_JOB} (UTC) e pausando em seguida."
  gcloud scheduler jobs create http "$SCHEDULER_JOB" \
    --project="$PROJECT" \
    --location="$REGION" \
    --schedule="$SCHEDULER_PLACEHOLDER_SCHEDULE" \
    --time-zone=UTC \
    --uri="${SERVICE_URL_VALUE}/internal/registration-openings/run" \
    --http-method=POST \
    --attempt-deadline=120s \
    --max-retry-attempts=3 \
    --max-retry-duration=600s \
    --quiet
  scheduler_created=1
  pause_scheduler
}

print_summary() {
  local scheduler_status="estado preservado"
  if [[ "$scheduler_created" -eq 1 ]]; then
    scheduler_status="criado e pausado"
  elif [[ "$scheduler_paused" -eq 1 ]]; then
    scheduler_status="pausa de bootstrap concluída"
  fi

  info ""
  info "Provisionamento concluído."
  info "Projeto: ${PROJECT} | Região: ${REGION}"
  info "Artifact Registry: ${REPOSITORY} (2 versões mais recentes)"
  info "Cloud Run: ${SERVICE}"
  info "Cloud Run Job: ${MIGRATION_JOB} (sem execução)"
  info "Cloud Scheduler: ${SCHEDULER_JOB} (${scheduler_status}; cabeçalho manual)"
  info "URL do serviço: ${SERVICE_URL_VALUE}"
}

main() {
  parse_args "$@"
  validate_args
  build_service_config

  info "Provisionando ${PROJECT} em ${REGION} (recursos de custo zero)."

  check_scheduler
  reconcile_repository
  ensure_iam_bootstrap
  reconcile_service
  reconcile_job
  reconcile_scheduler
  print_summary
}

main "$@"
