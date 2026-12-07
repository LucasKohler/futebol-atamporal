#!/usr/bin/env bash
# Parâmetros públicos do contrato offline de provisionamento (tarefa 4.1).
#
# Este arquivo NÃO contém valores de segredo. Ele fixa apenas nomes, versões,
# identificadores públicos e imagens de bootstrap presas por digest, do jeito
# que o provisionamento real deve recebê-las.
#
# O script testado recebe referências "nome:versão" e as injeta com
# --set-secrets; o valor do segredo só é lido pelo Cloud Run em runtime.

PROJECT="fa-provision-test"
PROJECT_NUMBER="100000000003"
REGION="us-east1"
REPOSITORY="fa-api"
SERVICE="fa-api"
MIGRATION_JOB="fa-api-migrate"
SCHEDULER_JOB="fa-openings"
SCHEDULER_ROLE="faSchedulerOperator"

RUNTIME_SA="fa-api-runtime@${PROJECT}.iam.gserviceaccount.com"
MIGRATION_SA="fa-api-migrate@${PROJECT}.iam.gserviceaccount.com"
DEPLOY_SA="fa-api-deploy@${PROJECT}.iam.gserviceaccount.com"

GITHUB_OWNER="LucasKohler"
GITHUB_OWNER_ID="100000001"
GITHUB_REPOSITORY="FutebolAtemporal"
GITHUB_REPOSITORY_ID="100000002"
WIF_POOL="github-actions"
WIF_PROVIDER="deploy-api"
WORKFLOW_PATH=".github/workflows/deploy-api.yml"
WORKFLOW_REF="${GITHUB_OWNER}/${GITHUB_REPOSITORY}/${WORKFLOW_PATH}@refs/heads/main"

# Imagens de bootstrap (criação) e imagens ativas (reexecução), sempre por digest.
SERVICE_IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/${REPOSITORY}/bootstrap-api@sha256:1111111111111111111111111111111111111111111111111111111111111111"
MIGRATION_IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/${REPOSITORY}/bootstrap-migrate@sha256:2222222222222222222222222222222222222222222222222222222222222222"
ACTIVE_SERVICE_IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/${REPOSITORY}/api@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
ACTIVE_MIGRATION_IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/${REPOSITORY}/api@sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

POOLED_SECRET="fa-db-pooled"
POOLED_VERSION="3"
DIRECT_SECRET="fa-db-direct"
DIRECT_VERSION="4"
PFX_SECRET="fa-dp-pfx"
PFX_VERSION="2"
PFX_PASSWORD_SECRET="fa-dp-pfx-password"
PFX_PASSWORD_VERSION="2"
SCHEDULER_SECRET="fa-scheduler-trigger"
SCHEDULER_SECRET_VERSION="1"
ADMIN_SETUP_SECRET="fa-admin-setup"
ADMIN_SETUP_VERSION="2"
MERCADOPAGO_SECRET="fa-mercadopago-credentials"
MERCADOPAGO_VERSION="1"

SERVICE_URL="https://fa-api-abc123-ue.a.run.app"
EXISTING_SCHEDULE="0 12 * * *"

# Sentinela que só existe dentro das respostas simuladas do gcloud. Se aparecer
# na saída do script, o contrato de "sem dados sensíveis" foi violado.
SCHEDULER_HEADER_SENTINEL="SENTINELA-CABECALHO-NAO-VAZAR"
SECRET_VALUE_SENTINEL="SENTINELA-VALOR-DE-SEGREDO-NAO-LER"

# Interface pública do script. Referências de segredo carregam nome e versão;
# nenhum valor é passado ao provisionamento.
COMMON_ARGS=(
  --project "$PROJECT"
  --region "$REGION"
  --repository "$REPOSITORY"
  --service "$SERVICE"
  --migration-job "$MIGRATION_JOB"
  --scheduler-job "$SCHEDULER_JOB"
  --scheduler-role "$SCHEDULER_ROLE"
  --runtime-service-account "$RUNTIME_SA"
  --migration-service-account "$MIGRATION_SA"
  --deploy-service-account "$DEPLOY_SA"
  --service-image "$SERVICE_IMAGE"
  --migration-image "$MIGRATION_IMAGE"
  --github-owner "$GITHUB_OWNER"
  --github-owner-id "$GITHUB_OWNER_ID"
  --github-repository "$GITHUB_REPOSITORY"
  --github-repository-id "$GITHUB_REPOSITORY_ID"
  --wif-pool "$WIF_POOL"
  --wif-provider "$WIF_PROVIDER"
  --secret-pooled "${POOLED_SECRET}:${POOLED_VERSION}"
  --secret-direct "${DIRECT_SECRET}:${DIRECT_VERSION}"
  --secret-pfx "${PFX_SECRET}:${PFX_VERSION}"
  --secret-pfx-password "${PFX_PASSWORD_SECRET}:${PFX_PASSWORD_VERSION}"
  --secret-scheduler "${SCHEDULER_SECRET}:${SCHEDULER_SECRET_VERSION}"
  --secret-admin-setup "${ADMIN_SETUP_SECRET}:${ADMIN_SETUP_VERSION}"
)
