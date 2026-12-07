# Contrato offline do provisionamento (tarefas 4.1-4.3)

Testes de contrato de `infra/provision-deploy.sh` com um `gcloud` simulado. Eles
definem o comportamento que 4.2 (recursos e reexecução) e 4.3 (IAM, segredos e
WIF) precisam cumprir. **Não altere as asserções para fazer uma implementação
passar**; se o contrato estiver errado, a mudança passa pela tarefa/proposta.

## Como rodar

```bash
bash infra/tests/provision-deploy.contract.test.sh
```

- `0`: todos os casos passaram.
- `1`: algum caso de contrato falhou (detalhes em `not ok` e linhas `# falha:`).
- `2`: `infra/provision-deploy.sh` ainda não existe — falha esperada apenas
  enquanto o script não existe. O harness roda o autoteste do `gcloud` simulado
  e mostra que está íntegro.
- `3`: o próprio harness/fixture está quebrado.

Com 4.2 implementado, o esperado é **exit 1** enquanto a 4.3 não completa os
casos de IAM/WIF (duas falhas de propósito); os demais casos passam. Nenhum
`gcloud` real é chamado, nenhuma credencial é lida e não há rede: o `PATH` da
execução começa em `infra/tests/fixtures/provision/bin`, cujo `gcloud` apenas
registra chamadas e responde a partir dos cenários.

## Interface exigida de `infra/provision-deploy.sh`

O script recebe apenas parâmetros públicos, sempre por flag (sem valores de
segredo). `--help` deve sair com `0`, listar as flags e não chamar `gcloud`.

| Flag | Conteúdo |
| --- | --- |
| `--project` | ID do projeto GCP |
| `--region` | região do Cloud Run/Artifact Registry (`us-east1`) |
| `--repository` | repositório Docker do Artifact Registry |
| `--service` | nome do serviço Cloud Run |
| `--migration-job` | nome do Cloud Run Job de migração |
| `--scheduler-job` | nome do job HTTP do Cloud Scheduler |
| `--scheduler-role` | ID do papel customizado do Scheduler |
| `--runtime-service-account` | identidade do serviço |
| `--migration-service-account` | identidade do Job |
| `--deploy-service-account` | identidade federada do GitHub Actions |
| `--service-image` | imagem de bootstrap do serviço, por digest (`@sha256:`) |
| `--migration-image` | imagem de bootstrap do Job, por digest |
| `--github-owner` / `--github-owner-id` | dono do repositório e ID numérico |
| `--github-repository` / `--github-repository-id` | repositório e ID numérico |
| `--wif-pool` / `--wif-provider` | nomes do pool e do provider OIDC |
| `--secret-pooled` | referência `nome:versão` do Neon Pooled |
| `--secret-direct` | referência `nome:versão` do Neon Direct |
| `--secret-pfx` | referência do PFX em Base64 |
| `--secret-pfx-password` | referência da senha do PFX |
| `--secret-scheduler` | referência do segredo do gatilho do Scheduler |
| `--secret-admin-setup` | referência do `AdminSetupCode` temporário |
| `--secret-mercadopago` | opcional: JSON do Mercado Pago (`accessToken` + `webhookSecret`) |

Os parâmetros usados pelos testes estão em
`infra/tests/fixtures/provision/contract.parameters.sh`. As imagens ativas da
reexecução e a URL do serviço ficam nos fixtures e nas respostas do `gcloud`
simulado.

## Cenários do `gcloud` simulado

| Cenário | Estado inicial |
| --- | --- |
| `fresh` | nada existe |
| `partial` | repositório, papel e WIF existem; serviço, Job e Scheduler não |
| `existing` | tudo existe, com imagem ativa, tráfego, Scheduler ativo e cabeçalho manual |
| `missing-service` | tudo existe menos o serviço |
| `denied-service` | tudo existe, mas `describe` do serviço retorna `PERMISSION_DENIED` |
| `denied-scheduler` | tudo existe, mas `describe` do Scheduler retorna `PERMISSION_DENIED` |
| `enabled-placeholder` | tudo existe; Scheduler habilitado com o cron placeholder (pausa pendente) |
| `pause-denied` | tudo existe; Scheduler habilitado com o cron placeholder e a pausa retorna `PERMISSION_DENIED` |
| `create-pause-denied` | tudo existe menos o Scheduler; a criação funciona e a pausa retorna `PERMISSION_DENIED` |

Recursos criados durante uma execução passam a existir nas leituras seguintes
(por exemplo: criar o serviço e depois buscar `status.url`). `create` sobre
recurso existente devolve `ALREADY_EXISTS`, como o gcloud real.

### Superfície de comandos esperada

- `gcloud artifacts repositories create|update` com
  `--repository-format=docker`, `--location`, `--cleanup-policy=delete` e
  `--keep-count=2`.
- `gcloud run deploy`/`gcloud run services replace|update` para o serviço; flags
  `--image`, `--ingress`, `--min-instances`, `--max-instances`,
  `--cpu-throttling`, `--allow-unauthenticated`, `--service-account`,
  `--set-env-vars` e `--set-secrets`.
- `gcloud run jobs create|update` para o Job; flags `--image`,
  `--service-account`, `--set-secrets`, `--tasks`, `--max-retries` e
  `--task-timeout`. Nunca `gcloud run jobs execute` no provisionamento.
- `gcloud scheduler jobs create http` com `--schedule`, `--time-zone=UTC`,
  `--uri`, `--http-method=POST`, `--attempt-deadline=120s` e
  `--max-retry-attempts=3`. A CLI documentada não aceita `--paused` na criação:
  o job nasce habilitado e o script chama `gcloud scheduler jobs pause` em
  seguida. O cabeçalho `X-Registration-Schedule-Secret` é manual (Console) e
  **nunca** entra no script.
- Em reexecução, a pausa só é repetida quando o job está `ENABLED` e o
  `schedule` é exatamente o cron placeholder `0 0 1 1 *` (pausa pendente do
  bootstrap). Job com cron real (operado) não é tocado.
- `gcloud iam service-accounts add-iam-policy-binding` para `actAs`
  (deploy → runtime e deploy → migração) e para o binding
  `roles/iam.workloadIdentityUser` com `principalSet://.../attribute.repository_id/<id>`.
- `gcloud secrets add-iam-policy-binding` com
  `roles/secretmanager.secretAccessor` (runtime nos segredos do serviço; Job só
  no Direct).
- `gcloud projects add-iam-policy-binding`/`gcloud artifacts repositories
  add-iam-policy-binding` para `roles/run.developer` e
  `roles/artifactregistry.writer` na identidade de deploy.
- `gcloud iam roles create|update` com exatamente as permissões
  `cloudscheduler.jobs.get`, `update`, `pause` e `resume` (sem `create`/`delete`).
- `gcloud iam workload-identity-pools create` e
  `providers create-oidc|update-oidc` com `--issuer`, `--attribute-mapping` e
  `--attribute-condition`.

Leituras do Scheduler devem usar `--format=value(...)` com campos mínimos
(`name`, `state`, `schedule`, `httpTarget.uri`). O simulador devolve a
configuração completa (incluindo o cabeçalho sentinela) em `describe` sem
formato restrito para que vazamentos apareçam no teste.

## O que os casos cobrem

1. `ajuda_e_interface`: `--help` sem chamadas ao gcloud.
2. `artefato_com_duas_versoes`: repositório regional e política que mantém 2.
3. `servico_na_franquia`: imagem bootstrap por digest, ingress interno, mínimo
   0, máximo 2, cobrança por requisição e invocação pública pré-configurada.
4. `servico_com_cada_segredo`: Pooled, PFX, senha do PFX, segredo do Scheduler e
   `AdminSetupCode` no serviço; Direct e Mercado Pago proibidos no setup.
5. `job_direct_sem_execucao`: Job com a imagem bootstrap, identidade de migração,
   só Direct, uma tarefa, sem retentativa automática, prazo finito e sem execução.
6. `scheduler_pausado_utc`: POST, UTC, 120 s, até 3 tentativas, URI dedicada,
   criação sem `--paused`, pausa via `gcloud scheduler jobs pause`, estado final
   `PAUSED` e sem cabeçalho.
7. `tres_identidades_e_iam`: separação estrita entre deploy, runtime e Job,
   matriz conta → papel → recurso e papel customizado do Scheduler.
8. `wif_claims_autorizadas_e_recusadas`: condição por IDs numéricos, `main` e
   `workflow_ref` exato, binding por `repository_id` e matriz de claims.
9. `criacao_parcial`: só o que falta é criado; o que existe não é recriado.
10. `reexecucao_preserva`: sem recriações; imagem ativa, tráfego, cron, estado,
    cabeçalho manual e ingress externo preservados; custo reaplicado.
11. `ausente_versus_negado`: ausente é criado; negado aborta com diagnóstico de
    permissão e não altera o serviço.
12. `scheduler_negado`: negado aborta sem alterar o Scheduler e sem vazar o
    cabeçalho.
13. `sem_dados_sensiveis`: nenhuma leitura de valor de segredo, nenhum eco de
    cabeçalho/valor, saída só com campos públicos (URL).
14. `mercadopago_opcional`: o JSON entra no serviço quando configurado e nunca
    no Job.
15. `scheduler_recupera_pausa_pendente`: job `ENABLED` com o cron placeholder é
    pausado na reexecução; criação, cron real, cabeçalho e estado operado não
    são alterados.
16. `scheduler_pausa_negada`: pausa de recuperação negada aborta com diagnóstico
    de permissão, sem alterar a definição do job.
17. `scheduler_criacao_pausa_negada`: criação bem-sucedida seguida de pausa
    negada aborta, deixa o job habilitado e permite a recuperação na próxima
    execução.

## Matriz de claims

Os arquivos `fixtures/provision/claims/*.claims` têm `# expect: allow|deny` e
pares `claim=valor`. O harness extrai da condição gerada as igualdades exatas
`assertion.<claim> == "<valor>"` e só considera autorizado quando todos os
pares batem. Assim, um token de outra branch, de PR, de outro workflow, de outro
dono ou de outro repositório é recusado — mesmo com nomes iguais.

## Offline e portabilidade

- Requer apenas Bash e coreutils (Git Bash no Windows, Linux no CI). Não usa
  `jq`, Docker, rede ou credenciais.
- Os arquivos são LF; rode com `bash arquivo.sh` (o shebang não é necessário).
- Cada execução usa um `mktemp -d` isolado; logs e estado do simulador ficam
  fora do repositório.
- O `gcloud` real nunca é chamado: o simulador é o primeiro do `PATH` e falha
  se `GCLOUD_CALL_LOG`, `GCLOUD_FAKE_SCENARIO` ou `GCLOUD_FAKE_STATE` faltarem.

## Limites desta entrega

- Não cobre os passos M1–M9, provisão real, deploy, segredos reais, workflow de
  deploy (`deploy-api.yml`, tarefa 5.1) nem a API.
- 4.2 cria/reconcilia recursos e reexecução; 4.3 deve completar IAM, segredos e
  WIF. Até lá, os casos correspondentes falham de propósito.
- O script de 4.2 deixa `ensure_iam_bootstrap` como ponto de entrada antes do
  serviço: a primeira revisão do Cloud Run resolve `--set-secrets` na
  inicialização e precisa do `secretAccessor` do runtime; 4.3 preenche esse
  passo sem alterar a ordem dos recursos.
