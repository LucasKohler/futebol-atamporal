#!/usr/bin/env bash
# provision-deploy.sh — provisionamento idempotente da API no GCP (custo zero).
#
# Escopo desta entrega (tarefas 4.2 e 4.3): cria ou reconcilia o Artifact
# Registry regional com política de duas versões, o serviço Cloud Run de
# bootstrap, o Cloud Run Job de migração de bootstrap, o Cloud Scheduler, os
# bindings IAM por segredo/identidade, o papel customizado do Scheduler e o
# provedor de Workload Identity Federation restrito ao workflow de produção na
# `main`. A política do Artifact Registry é aplicada com `gcloud artifacts
# repositories set-cleanup-policies` (JSON efetivo, sem recriar nem atualizar o
# restante do repositório). O job do Scheduler é criado habilitado, como a CLI
# documentada exige, e pausado logo em seguida com `gcloud scheduler jobs
# pause`; se a pausa falhar, a próxima execução a conclui desde que o job ainda
# use o cron placeholder. O IAM entra em ensure_iam_bootstrap, antes do
# serviço: a primeira revisão do Cloud Run resolve --set-secrets na
# inicialização e precisa do secretAccessor do runtime.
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
#     --secret-admin-setup fa-admin-setup:1 \
#     [--secret-mercadopago fa-mp-credentials:1] \
#     [--secret-mercadopago-resource fa-mp-credentials]
#
# Os bindings secretAccessor são aplicados antes do serviço. O CI recebe
# run.developer apenas no serviço e no Job, depois que existem; não há grant
# no projeto. O recurso reservado do Mercado Pago pode receber o binding pelo
# nome, mesmo sem versão, sem que o script leia valores.
#
# Saída de verificação: somente campos públicos (nomes e URL do serviço).
# Recursos ausentes (NOT_FOUND ou "Cannot find service/job") são criados;
# PERMISSION_DENIED, API desativada e mensagens ambíguas abortam sem alterar o
# recurso afetado. Em reexecução, a imagem ativa, o tráfego e a definição de um
# job operado (cron real, estado e cabeçalho) são preservados.
# No serviço existente, somente os limites service-level são reaplicados, para
# não criar revisão nem mover o tráfego LATEST; a política do Artifact
# Registry é reaplicada e a pausa pendente do bootstrap é concluída.
#
# Validador offline (tarefas 4.1-4.3):
#   bash infra/tests/provision-deploy.contract.test.sh

set -euo pipefail

# Cron inicial válido e inerte: o job é criado habilitado, pausado em seguida
# e o app grava a agenda efetiva (minuto, hora, dia e mês do próximo instante,
# dia da semana *) após cada salvamento/execução válida. O placeholder também
# identifica a pausa pendente do bootstrap em uma reexecução.
SCHEDULER_PLACEHOLDER_SCHEDULE="0 0 1 1 *"

# Papel customizado do Scheduler: consulta de estado, atualização do cron,
# pausa e retomada. A API do Scheduler expõe a retomada como jobs.enable; não
# existe cloudscheduler.jobs.resume. Criação, exclusão e acesso à configuração
# completa do job continuam reservados ao operador.
SCHEDULER_ROLE_PERMISSIONS="cloudscheduler.jobs.get,cloudscheduler.jobs.update,cloudscheduler.jobs.pause,cloudscheduler.jobs.enable"

# WIF restrita ao workflow de produção na `main`. O issuer é o do GitHub
# Actions e a condição usa os claims numéricos do proprietário e do
# repositório, além da ref e do workflow_ref exatos.
WIF_ISSUER="https://token.actions.githubusercontent.com"
WIF_WORKFLOW_PATH=".github/workflows/deploy-api.yml"
WIF_WORKFLOW_REF=""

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
SECRET_MERCADOPAGO_RESOURCE=""

PROJECT_NUMBER=""
SERVICE_URL_VALUE=""
SERVICE_ENV_VARS=""
SERVICE_SECRET_BINDINGS=""
LAST_OUT=""
LAST_ERR=""
secret_bindings_applied=0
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

Flags opcionais:
  --secret-admin-setup NAME:VERSION
      Código temporário de setup. Informe somente enquanto a fase de setup
      estiver ativa; omita na reexecução depois de removê-lo e de destruir a
      versão. O script nunca reintroduz uma referência que não foi informada.
  --secret-mercadopago NAME:VERSION
      JSON do Mercado Pago já publicado; entra no serviço e recebe o binding.
      Não pode ser combinado com --secret-admin-setup: o bundle só entra em
      production, depois da remoção do código de setup.
  --secret-mercadopago-resource NAME
      Recurso reservado do Mercado Pago, sem versão: somente recebe o binding
      secretAccessor do runtime; o serviço não é alterado. Pode ser usado na
      fase de setup, inclusive junto de --secret-admin-setup.
  --help
      mostra esta ajuda e não chama o gcloud

Observações:
  - Requer as APIs Cloud Run, Artifact Registry, Secret Manager, Cloud
    Scheduler, IAM, IAM Service Account Credentials e Security Token Service
    habilitadas no projeto (passo M1). O script não habilita APIs.
  - O script não lê valores de segredo; use apenas referências nome:versão.
    O recurso reservado do Mercado Pago, ainda sem versão, pode receber o
    binding pelo nome com --secret-mercadopago-resource.
  - --secret-admin-setup é opcional: sem ele, o serviço é criado ou preservado
    sem Seed__AdminSetupCode e sem o binding do código de setup. Use essa forma
    na reexecução depois da fase remove-admin-setup; nunca informe uma versão
    que já foi destruída.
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
  - IAM: os bindings secretAccessor são aplicados antes do serviço. O runtime
    lê apenas os segredos do serviço e recebe o papel customizado do
    Scheduler; o Job lê somente o Direct; o deploy escreve no repositório,
    atua nas duas contas de runtime e recebe run.developer apenas no serviço
    e no Job, depois de criados. O WIF aceita somente o workflow de
    deploy-api.yml na main, pelos IDs numéricos do proprietário e do
    repositório.
  - Reexecutar preserva imagem ativa, tráfego e um job operado; conclui a
    pausa apenas quando o job ainda usa o cron placeholder do bootstrap.
  - Saída de verificação: somente nomes, estados e a URL pública do serviço;
    nenhum valor de segredo, cabeçalho ou definição completa de job.'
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
      --secret-mercadopago-resource) SECRET_MERCADOPAGO_RESOURCE="$val" ;;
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
  [[ "$ref" != *:*:* ]] || die "${flag} deve conter um único separador ':'"
  [[ -n "${ref%%:*}" ]] || die "${flag}: nome do segredo vazio"
  [[ -n "${ref##*:}" ]] || die "${flag}: versão vazia"
  [[ "${ref##*:}" =~ ^[0-9]+$ ]] || die "${flag}: versão deve ser numérica"
}

validate_secret_name() {
  local flag="$1"
  local name="$2"
  [[ -n "$name" ]] || die "${flag}: nome do segredo vazio"
  [[ "$name" =~ ^[A-Za-z0-9_-]+$ ]] ||
    die "${flag} deve ser um nome de segredo (sem versão)"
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

  validate_secret_ref --secret-pooled "$SECRET_POOLED"
  validate_secret_ref --secret-direct "$SECRET_DIRECT"
  validate_secret_ref --secret-pfx "$SECRET_PFX"
  validate_secret_ref --secret-pfx-password "$SECRET_PFX_PASSWORD"
  validate_secret_ref --secret-scheduler "$SECRET_SCHEDULER"
  if [[ -n "$SECRET_ADMIN_SETUP" ]]; then
    validate_secret_ref --secret-admin-setup "$SECRET_ADMIN_SETUP"
  fi
  if [[ -n "$SECRET_MERCADOPAGO" ]]; then
    validate_secret_ref --secret-mercadopago "$SECRET_MERCADOPAGO"
  fi
  if [[ -n "$SECRET_MERCADOPAGO_RESOURCE" ]]; then
    validate_secret_name --secret-mercadopago-resource "$SECRET_MERCADOPAGO_RESOURCE"
  fi

  # A versão do Mercado Pago só entra em production, depois de o código de
  # setup sair da revisão. Combinar as duas referências reintroduziria o setup
  # ao mesmo tempo em que consome a margem da fase de operação.
  if [[ -n "$SECRET_ADMIN_SETUP" && -n "$SECRET_MERCADOPAGO" ]]; then
    die "--secret-admin-setup e --secret-mercadopago não podem ser combinados: o bundle do Mercado Pago só entra depois da remoção do código de setup"
  fi

  [[ "$SERVICE_IMAGE" == *@sha256:* ]] ||
    die "--service-image deve ser uma imagem por digest (@sha256:...)"
  [[ "$MIGRATION_IMAGE" == *@sha256:* ]] ||
    die "--migration-image deve ser uma imagem por digest (@sha256:...)"
  [[ "$GITHUB_OWNER_ID" =~ ^[0-9]+$ ]] ||
    die "--github-owner-id deve ser numérico"
  [[ "$GITHUB_REPOSITORY_ID" =~ ^[0-9]+$ ]] ||
    die "--github-repository-id deve ser numérico"
  [[ "$SCHEDULER_ROLE" =~ ^[A-Za-z][A-Za-z0-9._-]{2,63}$ ]] ||
    die "--scheduler-role deve ser um ID de papel customizado válido"

  if [[ "$RUNTIME_SA" == "$MIGRATION_SA" ]] ||
      [[ "$RUNTIME_SA" == "$DEPLOY_SA" ]] ||
      [[ "$MIGRATION_SA" == "$DEPLOY_SA" ]]; then
    die "as identidades de runtime, migração e deploy precisam ser distintas"
  fi

  WIF_WORKFLOW_REF="${GITHUB_OWNER}/${GITHUB_REPOSITORY}/${WIF_WORKFLOW_PATH}@refs/heads/main"
}

build_service_config() {
  SERVICE_ENV_VARS="ASPNETCORE_ENVIRONMENT=Production,Database__UseSqlite=false,Database__InitializeOnStartup=false"

  SERVICE_SECRET_BINDINGS="ConnectionStrings__Default=${SECRET_POOLED}"
  SERVICE_SECRET_BINDINGS+=",DataProtection__CertificateBase64=${SECRET_PFX}"
  SERVICE_SECRET_BINDINGS+=",DataProtection__CertificatePassword=${SECRET_PFX_PASSWORD}"
  SERVICE_SECRET_BINDINGS+=",RegistrationSchedule__TriggerSecret=${SECRET_SCHEDULER}"
  if [[ -n "$SECRET_ADMIN_SETUP" ]]; then
    SERVICE_SECRET_BINDINGS+=",Seed__AdminSetupCode=${SECRET_ADMIN_SETUP}"
  fi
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

# Diagnósticos reais da CLI. A ausência precisa ser reconhecida por padrões
# precisos: o Cloud Run responde "Cannot find service/job" sem NOT_FOUND,
# enquanto autorização, API desativada e falhas ambíguas nunca podem ser
# tratadas como "recurso ausente".
is_absent_diagnostic() {
  case "${1:-}" in
    *NOT_FOUND*|*"Cannot find service"*|*"Cannot find job"*|*"Cannot find repository"*|*"Cannot find role"*|*"Cannot find pool"*|*"Cannot find provider"*)
      return 0
      ;;
  esac
  return 1
}

is_api_disabled_diagnostic() {
  case "${1:-}" in
    *SERVICE_DISABLED*|*accessNotConfigured*|*"has not been used in project"*|*"API is not enabled"*|*"API has not been enabled"*|*"it is disabled"*)
      return 0
      ;;
  esac
  return 1
}

# Autorização real do gcloud: tokens estáveis (PERMISSION_DENIED e variantes)
# ou um status HTTP 403 em posição de status (HttpError 403, status=403,
# [403], "403 Forbidden"). Um identificador que apenas contém "403" — nome de
# segredo, revisão, caminho ou número de projeto — não é permissão negada.
is_permission_diagnostic() {
  local detail="${1:-}"
  case "${detail}" in
    *PERMISSION_DENIED*|*"does not have permission"*|*"Permission denied"*|*"permission denied"*|*"caller does not have permission"*|*"Forbidden (403)"*|*"[403]"*|*"(403)"*)
      return 0
      ;;
  esac

  local status_re='(^|[^0-9A-Za-z])(status|code|HttpError|HTTPError)[[:space:]]*[:=]?[[:space:]]*403([^0-9]|$)'
  local http_re='(^|[^0-9A-Za-z])HTTP([[:space:]]*/[0-9.]+)?[[:space:]]+403([^0-9]|$)'
  local forbidden_re='(^|[^0-9A-Za-z])403[[:space:]]+Forbidden([^0-9A-Za-z]|$)'

  if printf '%s' "${detail}" | grep -Eq "${status_re}|${http_re}|${forbidden_re}"; then
    return 0
  fi
  return 1
}

# Distingue recurso ausente (retorna 1) de permissão, API desativada ou erro
# inesperado (aborta com diagnóstico próprio). Só é chamado em contexto de
# `if`, para que o status 1 signifique "pode criar".
describe_or_absent() {
  local label="$1"
  shift

  if gcloud_capture "$@"; then
    return 0
  fi

  # Autorização e API desativada vêm antes de ausência: a mensagem de API
  # desativada contém PERMISSION_DENIED e a de permissão pode citar o recurso.
  if is_api_disabled_diagnostic "$LAST_ERR"; then
    die "a API necessária para consultar ${label} está desativada no projeto ${PROJECT}; habilite as APIs do passo M1 e repita o provisionamento"
  fi
  if is_permission_diagnostic "$LAST_ERR"; then
    die "acesso negado (PERMISSION_DENIED) ao consultar ${label}; confirme as permissões do operador e tente novamente"
  fi
  if is_absent_diagnostic "$LAST_ERR"; then
    return 1
  fi
  die "falha ao consultar ${label}: ${LAST_ERR:-sem detalhes do gcloud}"
}

first_line() {
  local value="$1"
  value="${value%%$'\n'*}"
  value="${value%$'\r'}"
  printf '%s' "$value"
}

# Executa uma mutação e aborta com diagnóstico classificado em caso de falha.
mutate_or_die() {
  local label="$1"
  shift

  if gcloud_capture "$@"; then
    return 0
  fi

  if is_api_disabled_diagnostic "$LAST_ERR"; then
    die "a API necessária para ${label} está desativada no projeto ${PROJECT}; habilite as APIs do passo M1 e repita o provisionamento"
  fi
  if is_permission_diagnostic "$LAST_ERR"; then
    die "acesso negado (PERMISSION_DENIED) ao ${label}; confirme as permissões do operador e tente novamente"
  fi
  die "falha ao ${label}: ${LAST_ERR:-sem detalhes do gcloud}"
}

# Lê o número do projeto, usado no principalSet do WIF.
read_project_number() {
  if ! gcloud_capture gcloud projects describe "$PROJECT" \
      --format='value(projectNumber)'; then
    if is_api_disabled_diagnostic "$LAST_ERR"; then
      die "a API necessária para consultar o projeto ${PROJECT} está desativada; habilite as APIs do passo M1 e repita o provisionamento"
    fi
    if is_permission_diagnostic "$LAST_ERR"; then
      die "acesso negado (PERMISSION_DENIED) ao consultar o projeto ${PROJECT}"
    fi
    die "falha ao consultar o projeto ${PROJECT}: ${LAST_ERR:-sem detalhes do gcloud}"
  fi

  PROJECT_NUMBER="$(first_line "$LAST_OUT")"
  [[ "$PROJECT_NUMBER" =~ ^[0-9]+$ ]] ||
    die "o projeto ${PROJECT} não retornou um projectNumber numérico"
}

bind_project_role() {
  local member="$1"
  local role="$2"
  local label="$3"

  mutate_or_die "$label" \
    gcloud projects add-iam-policy-binding "$PROJECT" \
      --member="serviceAccount:${member}" \
      --role="$role" \
      --condition=None \
      --quiet
}

bind_secret_name() {
  local secret="$1"
  local member="$2"
  local label="$3"

  mutate_or_die "${label} (${secret})" \
    gcloud secrets add-iam-policy-binding "$secret" \
      --project="$PROJECT" \
      --member="serviceAccount:${member}" \
      --role="roles/secretmanager.secretAccessor" \
      --condition=None \
      --quiet
}

bind_secret_accessor() {
  local ref="$1"
  local member="$2"
  local label="$3"

  bind_secret_name "${ref%:*}" "$member" "$label"
}

ensure_scheduler_role() {
  local label="papel customizado do Scheduler '${SCHEDULER_ROLE}'"

  if describe_or_absent "$label" \
      gcloud iam roles describe "$SCHEDULER_ROLE" \
        --project="$PROJECT" \
        --format='value(name)'; then
    info "IAM: atualizando permissões do papel ${SCHEDULER_ROLE}."
    mutate_or_die "atualizar ${label}" \
      gcloud iam roles update "$SCHEDULER_ROLE" \
        --project="$PROJECT" \
        --permissions="$SCHEDULER_ROLE_PERMISSIONS" \
        --quiet
    return 0
  fi

  info "IAM: criando o papel ${SCHEDULER_ROLE} (get/update/pause/enable)."
  if gcloud_capture gcloud iam roles create "$SCHEDULER_ROLE" \
      --project="$PROJECT" \
      --title="Futebol Atemporal Scheduler Operator" \
      --description="Consulta estado, atualiza cron, pausa e retoma jobs do Scheduler; sem criar ou excluir jobs." \
      --permissions="$SCHEDULER_ROLE_PERMISSIONS" \
      --quiet; then
    return 0
  fi

  case "$LAST_ERR" in
    *ALREADY_EXISTS*)
      info "IAM: papel ${SCHEDULER_ROLE} já existe; atualizando permissões."
      mutate_or_die "atualizar ${label}" \
        gcloud iam roles update "$SCHEDULER_ROLE" \
          --project="$PROJECT" \
          --permissions="$SCHEDULER_ROLE_PERMISSIONS" \
          --quiet
      ;;
    *)
      if is_api_disabled_diagnostic "$LAST_ERR"; then
        die "a API necessária para criar ${label} está desativada no projeto ${PROJECT}; habilite as APIs do passo M1 e repita o provisionamento"
      fi
      if is_permission_diagnostic "$LAST_ERR"; then
        die "acesso negado (PERMISSION_DENIED) ao criar ${label}; confirme as permissões do operador e tente novamente"
      fi
      die "falha ao criar ${label}: ${LAST_ERR:-sem detalhes do gcloud}"
      ;;
  esac
}

ensure_secret_bindings() {
  bind_secret_accessor "$SECRET_POOLED" "$RUNTIME_SA" \
    "permitir que o runtime leia o Neon Pooled"
  bind_secret_accessor "$SECRET_PFX" "$RUNTIME_SA" \
    "permitir que o runtime leia o PFX"
  bind_secret_accessor "$SECRET_PFX_PASSWORD" "$RUNTIME_SA" \
    "permitir que o runtime leia a senha do PFX"
  bind_secret_accessor "$SECRET_SCHEDULER" "$RUNTIME_SA" \
    "permitir que o runtime leia o segredo do gatilho"
  if [[ -n "$SECRET_ADMIN_SETUP" ]]; then
    bind_secret_accessor "$SECRET_ADMIN_SETUP" "$RUNTIME_SA" \
      "permitir que o runtime leia o código de setup"
  fi

  if [[ -n "$SECRET_MERCADOPAGO" ]]; then
    bind_secret_accessor "$SECRET_MERCADOPAGO" "$RUNTIME_SA" \
      "permitir que o runtime leia o JSON do Mercado Pago"
  fi
  if [[ -n "$SECRET_MERCADOPAGO_RESOURCE" ]] &&
      [[ "${SECRET_MERCADOPAGO%:*}" != "$SECRET_MERCADOPAGO_RESOURCE" ]]; then
    bind_secret_name "$SECRET_MERCADOPAGO_RESOURCE" "$RUNTIME_SA" \
      "permitir que o runtime leia o recurso reservado do Mercado Pago"
  fi

  bind_secret_accessor "$SECRET_DIRECT" "$MIGRATION_SA" \
    "permitir que o Job leia somente o Neon Direct"

  secret_bindings_applied=1
}

ensure_deploy_resource_grants() {
  mutate_or_die "conceder escrita e limpeza de imagens no repositório à identidade de deploy" \
    gcloud artifacts repositories add-iam-policy-binding "$REPOSITORY" \
      --project="$PROJECT" \
      --location="$REGION" \
      --member="serviceAccount:${DEPLOY_SA}" \
      --role="roles/artifactregistry.repoAdmin" \
      --condition=None \
      --quiet

  mutate_or_die "permitir que o deploy atue como a identidade do serviço" \
    gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" \
      --project="$PROJECT" \
      --member="serviceAccount:${DEPLOY_SA}" \
      --role="roles/iam.serviceAccountUser" \
      --condition=None \
      --quiet

  mutate_or_die "permitir que o deploy atue como a identidade do Job" \
    gcloud iam service-accounts add-iam-policy-binding "$MIGRATION_SA" \
      --project="$PROJECT" \
      --member="serviceAccount:${DEPLOY_SA}" \
      --role="roles/iam.serviceAccountUser" \
      --condition=None \
      --quiet
}

# Concedido somente depois que o serviço e o Job existem. O CI não recebe
# run.developer no projeto: cada recurso tem o seu próprio vínculo.
ensure_cloud_run_access() {
  mutate_or_die "conceder atualização e execução do serviço ${SERVICE} à identidade de deploy" \
    gcloud run services add-iam-policy-binding "$SERVICE" \
      --project="$PROJECT" \
      --region="$REGION" \
      --member="serviceAccount:${DEPLOY_SA}" \
      --role="roles/run.developer" \
      --condition=None \
      --quiet

  mutate_or_die "conceder atualização e execução do Job ${MIGRATION_JOB} à identidade de deploy" \
    gcloud run jobs add-iam-policy-binding "$MIGRATION_JOB" \
      --project="$PROJECT" \
      --region="$REGION" \
      --member="serviceAccount:${DEPLOY_SA}" \
      --role="roles/run.developer" \
      --quiet
}

ensure_wif_pool() {
  local label="Workload Identity Pool '${WIF_POOL}'"

  if describe_or_absent "$label" \
      gcloud iam workload-identity-pools describe "$WIF_POOL" \
        --project="$PROJECT" \
        --location=global \
        --format='value(name)'; then
    info "WIF: pool ${WIF_POOL} já existe; definição preservada."
    return 0
  fi

  info "WIF: criando o pool ${WIF_POOL} (global)."
  if gcloud_capture gcloud iam workload-identity-pools create "$WIF_POOL" \
      --project="$PROJECT" \
      --location=global \
      --display-name="GitHub Actions" \
      --description="Federacao OIDC do GitHub Actions para o deploy da API" \
      --quiet; then
    return 0
  fi

  case "$LAST_ERR" in
    *ALREADY_EXISTS*)
      info "WIF: pool ${WIF_POOL} criado por outra execução; preservado."
      ;;
    *)
      if is_api_disabled_diagnostic "$LAST_ERR"; then
        die "a API necessária para criar ${label} está desativada no projeto ${PROJECT}; habilite as APIs do passo M1 e repita o provisionamento"
      fi
      if is_permission_diagnostic "$LAST_ERR"; then
        die "acesso negado (PERMISSION_DENIED) ao criar ${label}; confirme as permissões do operador e tente novamente"
      fi
      die "falha ao criar ${label}: ${LAST_ERR:-sem detalhes do gcloud}"
      ;;
  esac
}

ensure_wif_provider() {
  local label="Workload Identity Provider '${WIF_PROVIDER}'"
  local mapping condition

  mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id,attribute.repository_owner_id=assertion.repository_owner_id,attribute.ref=assertion.ref,attribute.workflow_ref=assertion.workflow_ref"
  condition="assertion.repository_owner_id == \"${GITHUB_OWNER_ID}\" && assertion.repository_id == \"${GITHUB_REPOSITORY_ID}\" && assertion.ref == \"refs/heads/main\" && assertion.workflow_ref == \"${WIF_WORKFLOW_REF}\""

  if describe_or_absent "$label" \
      gcloud iam workload-identity-pools providers describe "$WIF_PROVIDER" \
        --project="$PROJECT" \
        --location=global \
        --workload-identity-pool="$WIF_POOL" \
        --format='value(name)'; then
    info "WIF: atualizando a condição do provider ${WIF_PROVIDER}."
    mutate_or_die "atualizar ${label}" \
      gcloud iam workload-identity-pools providers update-oidc "$WIF_PROVIDER" \
        --project="$PROJECT" \
        --location=global \
        --workload-identity-pool="$WIF_POOL" \
        --issuer-uri="$WIF_ISSUER" \
        --attribute-mapping="$mapping" \
        --attribute-condition="$condition" \
        --quiet
    return 0
  fi

  info "WIF: criando o provider OIDC ${WIF_PROVIDER} restrito ao deploy-api.yml na main."
  if gcloud_capture gcloud iam workload-identity-pools providers create-oidc "$WIF_PROVIDER" \
      --project="$PROJECT" \
      --location=global \
      --workload-identity-pool="$WIF_POOL" \
      --display-name="GitHub Actions deploy-api" \
      --description="Somente o workflow deploy-api.yml na main do repositorio configurado" \
      --issuer-uri="$WIF_ISSUER" \
      --attribute-mapping="$mapping" \
      --attribute-condition="$condition" \
      --quiet; then
    return 0
  fi

  case "$LAST_ERR" in
    *ALREADY_EXISTS*)
      info "WIF: provider ${WIF_PROVIDER} já existe; atualizando a condição."
      mutate_or_die "atualizar ${label}" \
        gcloud iam workload-identity-pools providers update-oidc "$WIF_PROVIDER" \
          --project="$PROJECT" \
          --location=global \
          --workload-identity-pool="$WIF_POOL" \
          --issuer-uri="$WIF_ISSUER" \
          --attribute-mapping="$mapping" \
          --attribute-condition="$condition" \
          --quiet
      ;;
    *)
      if is_api_disabled_diagnostic "$LAST_ERR"; then
        die "a API necessária para criar ${label} está desativada no projeto ${PROJECT}; habilite as APIs do passo M1 e repita o provisionamento"
      fi
      if is_permission_diagnostic "$LAST_ERR"; then
        die "acesso negado (PERMISSION_DENIED) ao criar ${label}; confirme as permissões do operador e tente novamente"
      fi
      die "falha ao criar ${label}: ${LAST_ERR:-sem detalhes do gcloud}"
      ;;
  esac
}

ensure_wif_binding() {
  local principal
  principal="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${WIF_POOL}/attribute.repository_id/${GITHUB_REPOSITORY_ID}"

  mutate_or_die "permitir que somente o repositório ${GITHUB_REPOSITORY_ID} federe como ${DEPLOY_SA}" \
    gcloud iam service-accounts add-iam-policy-binding "$DEPLOY_SA" \
      --project="$PROJECT" \
      --member="$principal" \
      --role="roles/iam.workloadIdentityUser" \
      --condition=None \
      --quiet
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
    if is_api_disabled_diagnostic "$LAST_ERR"; then
      die "a API do Artifact Registry está desativada no projeto ${PROJECT}; habilite as APIs do passo M1 e repita o provisionamento"
    fi
    if is_permission_diagnostic "$LAST_ERR"; then
      die "acesso negado (PERMISSION_DENIED) ao aplicar a política de limpeza do repositório '${REPOSITORY}'"
    fi
    die "falha ao aplicar a política de limpeza do repositório '${REPOSITORY}': ${LAST_ERR:-sem detalhes}"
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
  # Matriz de identidades: deploy -> repositório/Cloud Run/actAs; runtime ->
  # segredos do serviço + papel do Scheduler; Job -> somente Direct; WIF
  # restrita ao workflow de produção na main. Precisa rodar antes de
  # reconcile_service: a primeira revisão do Cloud Run resolve --set-secrets
  # na inicialização; sem o secretAccessor do runtime a revisão não fica
  # pronta e o deploy falha.
  info "IAM: aplicando bindings de segredo, runtime/deploy, Scheduler e WIF."

  read_project_number
  # Primeiro os segredos: o serviço resolve --set-secrets na inicialização e
  # não pode subir sem o secretAccessor do runtime. O recurso reservado do
  # Mercado Pago pode não ter versão; o binding é feito pelo nome.
  ensure_secret_bindings
  ensure_scheduler_role
  bind_project_role "$RUNTIME_SA" "projects/${PROJECT}/roles/${SCHEDULER_ROLE}" \
    "conceder o papel customizado do Scheduler à identidade do serviço"
  ensure_deploy_resource_grants
  ensure_wif_pool
  ensure_wif_provider
  ensure_wif_binding
}

reconcile_service() {
  local url

  [[ "$secret_bindings_applied" -eq 1 ]] ||
    die "os bindings secretAccessor precisam ser aplicados antes do primeiro deploy do Cloud Run"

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
    if is_api_disabled_diagnostic "$LAST_ERR"; then
      die "o Cloud Scheduler '${SCHEDULER_JOB}' ficou habilitado porque a API do Scheduler está desativada; habilite-a (M1), pause o job manualmente antes de qualquer disparo e repita o provisionamento"
    fi
    if is_permission_diagnostic "$LAST_ERR"; then
      die "o Cloud Scheduler '${SCHEDULER_JOB}' ficou habilitado porque a pausa foi negada (PERMISSION_DENIED); pause-o antes de qualquer disparo e repita o provisionamento"
    fi
    die "o Cloud Scheduler '${SCHEDULER_JOB}' ficou habilitado porque a pausa falhou: ${LAST_ERR:-sem detalhes}; pause-o antes de qualquer disparo e repita o provisionamento"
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
  info "IAM: runtime lê segredos e opera o Scheduler; Job lê só Direct; deploy com WIF e run.developer no serviço e no Job"
  info "URL do serviço: ${SERVICE_URL_VALUE}"
}

main() {
  parse_args "$@"
  validate_args
  build_service_config

  info "Provisionando ${PROJECT} em ${REGION} (recursos de custo zero)."
  if [[ -n "$SECRET_ADMIN_SETUP" ]]; then
    info "Setup: AdminSetupCode será aplicado ao serviço (fase de setup)."
  else
    info "Setup: AdminSetupCode omitido; nenhuma referência será criada ou reintroduzida (fase pós-remoção)."
  fi

  check_scheduler
  reconcile_repository
  ensure_iam_bootstrap
  reconcile_service
  reconcile_job
  ensure_cloud_run_access
  reconcile_scheduler
  print_summary
}

main "$@"
