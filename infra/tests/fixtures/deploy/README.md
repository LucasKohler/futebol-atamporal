# Harness offline do deploy da API

Contratos executáveis da tarefa **5.1** para `.github/workflows/deploy-api.yml` e
`infra/deploy-api.sh`, com `gcloud`, `docker` e `curl` simulados. Nenhum comando
real de nuvem, Docker, rede ou leitura de segredo é executado.

## Estado esperado

Até as tarefas 5.2–5.4, os testes de contrato **falham de propósito** porque os
arquivos de produção ainda não existem. O harness precisa continuar funcional:

- `--self-test` verde;
- falhas de contrato com a mensagem `Contrato pendente (tarefa 5.2)` e o caminho
  do arquivo ausente;
- nenhuma falha de infraestrutura do próprio harness.

Os workers de 5.2–5.4 implementam o workflow e o script até o harness ficar
verde. A revisão do contrato de `build` (exportação OCI medida e `skopeo copy
--preserve-digests`) e dos simuladores foi autorizada pelo orquestrador na
tarefa 5.2, em commit separado, sem enfraquecer nenhum cenário.

## Como rodar

Requisitos: Node.js 20+ (o CI usa 24), `bash` (Linux, WSL ou Git Bash) e
`python3` (ou `python` no Git Bash/Windows). Sem dependências npm.

```bash
node infra/tests/deploy-harness.mjs              # suíte completa
node infra/tests/deploy-harness.mjs --self-test  # valida o harness e as fixtures
node infra/tests/deploy-harness.mjs --filter smoke
node infra/tests/deploy-harness.mjs --list
node infra/tests/deploy-harness.mjs --keep       # preserva diretórios .tmp
bash infra/tests/deploy-harness.sh               # atalho quando Node está no PATH
```

Saída: uma linha `PASS`/`FAIL` por teste, resumo e exit 1 se algum falhar. O
harness usa `BASH_ENV` para colocar os fakes na frente de `/usr/bin/docker` e
`/usr/bin/curl`; por isso roda igual no WSL, Git Bash e Linux.

## Arquivos

```
infra/tests/deploy-harness.mjs        runner, contratos e self-tests
infra/tests/deploy-harness.sh         atalho para o runner
infra/tests/deploy-yaml.mjs           leitor YAML mínimo, sem dependências
infra/tests/fixtures/deploy/
  bin/gcloud|docker|curl|gh       shims bash para os simuladores
  bin/gcloud.py|docker.py|curl.py|gh.py  simuladores (stdlib)
  bin/skopeo|skopeo.py                shim e simulador da cópia do OCI
  bin/fake_common.py                  cenário, chamadas e estado
  bin/prepend-path.sh                 BASH_ENV que prioriza os fakes
  scenarios/*.json                    cenários de comando/HTTP
  http/*                              corpos de resposta HTTP
  workflow-snippet.yml                exemplo para o self-test do leitor YAML
  .tmp/                               estado efêmero (ignorado pelo git)
```

## Contrato de produção

### `.github/workflows/deploy-api.yml`

O harness espera um único job chamado **`deploy`** (`jobs.deploy`).

Gatilhos e permissões:

- `on.push.branches: [main]` e `on.push.paths` contendo `apps/api/**`;
- `on.workflow_dispatch.inputs.phase`: `choice` com `bootstrap`,
  `remove-admin-setup`, `production`, padrão `production`;
- nenhum `pull_request`;
- `permissions.contents: read` no topo, **sem** `id-token` global;
- `concurrency` com grupo e `cancel-in-progress: false` (ou `concurrency` escalar,
  que serializa com o padrão falso);
- `jobs.deploy.if` contendo `refs/heads/main` (ou `ref_name == 'main'`),
  `workflow_dispatch` e o gate `vars.DEPLOY_AUTOMATIC`;
- `jobs.deploy.permissions`: `contents: read` e `id-token: write`.

Passos, em ordem:

1. `actions/checkout` fixado por SHA completo, `persist-credentials: false`.
2. `actions/setup-dotnet` fixado por SHA, `dotnet-version` `10.x`.
3. `actions/setup-node` fixado por SHA (opcional), `node-version` explícito.
4. Testes da API (`dotnet test apps/api/FutebolAtemporal.slnx`).
5. Guarda de run atrasado: consulta a `main` (`git ls-remote origin
   refs/heads/main`, `git fetch origin main` ou `commits/main`) e publica
   `LATEST_COMMIT` em `$GITHUB_ENV` ou `$GITHUB_OUTPUT`.
6. Preflight: `bash infra/deploy-api.sh preflight`, antes do build.
7. Build: `bash infra/deploy-api.sh build`.
8. `google-github-actions/auth` fixado por SHA, com
   `workload_identity_provider` e `service_account` vindos de `vars.*`; sem
   `credentials_json` e sem `GOOGLE_APPLICATION_CREDENTIALS`.
9. Release: `bash infra/deploy-api.sh release`, com `env.PHASE` (no passo ou no
   job) contendo `inputs.phase` e o padrão `production`; sem `continue-on-error`.
10. Smoke Cloud Run: `bash infra/deploy-api.sh smoke cloud-run`, sem
    `continue-on-error`.
11. Smoke Vercel: `bash infra/deploy-api.sh smoke vercel`, com
    `continue-on-error: true` e `id` (o harness usa o id no portão).
12. Resumo: `bash infra/deploy-api.sh summary`, com `if: always()`.
13. Portão final: `if: always()` e script que testa `steps.<id-do-smoke-vercel>.outcome`,
    contém `failure` e termina com `exit 1` se a Vercel falhou.

Todas as ações devem estar fixadas por 40 hex; `:latest` é proibido. Nenhum passo
pode executar `gcloud secrets versions access` nem passar segredo por
`--set-env-vars`.

A federação WIF e o `docker login` vêm antes das consultas autenticadas e do
push de imagem. Um passo de sonda consulta o digest da tag antes do preflight:
com digest existente, a medição e o preflight são pulados e o build apenas
devolve o digest, sem reservar bytes para uma imagem nova. O runner prepara um
builder `docker-container` (exportação OCI) e instala `skopeo` para publicar o
mesmo artefato que foi medido.

### `infra/deploy-api.sh`

Bash, executado da raiz do repositório, com os comandos abaixo. Variáveis de
ambiente são a interface; não leia valores de segredos.

#### `preflight`

| Variável | Uso |
| --- | --- |
| `ARTIFACT_REPOSITORY_BYTES` | bytes já ocupados no repositório |
| `IMAGE_COMPRESSED_BYTES` | estimativa comprimida da nova imagem |
| `PENDING_CLEANUP_BYTES` | opcional; artefatos ainda não coletados |
| `STORAGE_LIMIT_BYTES` | margem disponível |

Soma os três primeiros e falha com `IMAGE_QUOTA_EXCEEDED` no stderr se exceder o
limite, antes de qualquer build/push.

#### `build`

| Variável | Uso |
| --- | --- |
| `PROJECT_ID`, `REGION` | projeto/região |
| `IMAGE_URI` | repositório + nome da imagem, sem tag |
| `COMMIT_SHA` | SHA de 40 hex |
| `IMAGE_TAG` | opcional; padrão `sha-<SHA completo>` |
| `GITHUB_REPOSITORY`, `GH_TOKEN` | revalidação do topo da `main` com `gh` imediatamente antes do upload; o token fica só no passo do build |
| `ARTIFACT_REPOSITORY_BYTES` | ocupação atual do repositório |
| `STORAGE_LIMIT_BYTES` | limite de armazenamento |
| `PENDING_CLEANUP_BYTES` | opcional; bytes ainda fora da medição (padrão 0) |

1. Consulta o digest da tag. `NOT_FOUND` significa "construir"; erro de acesso ou
   resposta sem digest falha com `REGISTRY_ACCESS_FAILED`/`REGISTRY_ANSWER_INVALID`.
2. Digest existente e válido: reusa, sem exportar, medir, reservar bytes ou
   enviar (`skopeo`/`docker push` não são chamados) — a quota não bloqueia reuso.
3. Digest ausente: exige `ARTIFACT_REPOSITORY_BYTES` e `STORAGE_LIMIT_BYTES`
   (falha fechada com `CONFIG_MISSING` e sem push se faltarem), exporta o OCI
   local com `docker buildx build --output type=oci,dest=...`, mede o tamanho do
   próprio tar (sem recomprimir), bloqueia com `IMAGE_QUOTA_EXCEEDED` quando
   ocupação + tar + pendentes excede o limite e relê o topo da `main` com
   `gh api repos/<GITHUB_REPOSITORY>/commits/main`. Só então publica **o mesmo**
   OCI com `skopeo copy --preserve-digests --digestfile ...`. Emite o digest
   `sha256:...` no stdout e em `$GITHUB_OUTPUT` (`digest=`).
   A tag não pode ser `latest` e o digest devolvido precisa ter 64 hex.
4. O upload é fail-closed: `MAIN_CHECK_FAILED` cobre falha/formato inválido da
   consulta e `STALE_RUN_PRE_PUSH` cobre a `main` que avançou — inclusive
   durante a exportação. Nos dois casos o `skopeo` não é chamado e o OCI medido
   fica local.

#### `release`

| Variável | Uso |
| --- | --- |
| `PROJECT_ID`, `REGION` | projeto/região |
| `SERVICE_NAME`, `JOB_NAME` | serviço Cloud Run e Job de migração |
| `IMAGE_URI`, `IMAGE_DIGEST` | imagem e digest exato |
| `COMMIT_SHA`, `LATEST_COMMIT_SHA` | guarda de run atrasado |
| `PHASE` | `bootstrap`, `remove-admin-setup` ou `production` |
| `SECRET_DB_POOLED` | referência `.../versions/N` do Neon Pooled |
| `SECRET_DB_DIRECT` | referência do Neon Direct |
| `SECRET_PFX_BUNDLE` | referência do JSON com certificado e senha; substitui as duas abaixo |
| `SECRET_PFX`, `SECRET_PFX_PASSWORD` | referências do certificado e senha (forma antiga) |
| `SECRET_SCHEDULER` | referência do segredo do gatilho do Scheduler (todas as fases) |
| `SECRET_SETUP_CODE` | opcional; só usado em `bootstrap` |
| `SECRET_MERCADOPAGO` | opcional; só em `production` |
| `SEED_ADMIN_PHONE` | configuração operacional; não é segredo nem aparece em log |

Sequência obrigatória:

1. Valida `PHASE`; fase inválida falha com `INVALID_PHASE` sem chamar nada.
2. Compara `COMMIT_SHA` com `LATEST_COMMIT_SHA`; diferente falha com `STALE_RUN`
   sem chamar nada.
3. Captura a revisão anterior com `gcloud run services describe` e grava
   `PREVIOUS_REVISION` antes de qualquer mudança. Serviço inexistente falha com
   `BOOTSTRAP_MISSING` antes de atualizar ou executar o Job; serviço existente
   sem revisão em tráfego é um caso distinto e segue sem revisão anterior.
4. Atualiza o Job com a imagem `IMAGE_URI@IMAGE_DIGEST`, `--args=--migrate-only`,
   uma tarefa, sem retentativa automática, somente o segredo Direct
   (`ConnectionStrings__Default`) e `Seed__AdminPhone` como env comum.
5. Executa `gcloud run jobs execute ... --wait`. Falha do Job => `MIGRATION_FAILED`
   e **nenhuma** alteração de serviço/tráfego.
6. Publica a candidata com o mesmo digest, `--no-traffic`, `--cpu-throttling`,
   `--min-instances=0`, `--max-instances=2`, os segredos do serviço e as env
   `Database__InitializeOnStartup=false`, `RegistrationSchedule__WorkerEnabled=false`
   e `Seed__AdminPhone`. O deploy é síncrono e só retorna com a revisão pronta;
   a saúde HTTP fica para 5.4.
7. Move 100% do tráfego para a revisão candidata exata; no `bootstrap`, o
   tráfego vai primeiro para a candidata ainda com ingress interno e só depois
   o ingress externo é aberto. Falha no corte mantém o serviço interno; falha
   na abertura deixa a candidata com tráfego e o serviço interno.
8. Grava em `$GITHUB_ENV`: `PREVIOUS_REVISION`, `CANDIDATE_REVISION`,
   `IMAGE_DIGEST`.

As etapas `migrate`, `promote` e `cutover` permitem ao workflow reler a `main`
entre a migração e o corte; sem argumento o `release` roda as três.

Matriz de segredos do **serviço** (máximo cinco, senão `SECRET_MATRIX_EXCEEDED`; "certificado" é um segredo com `SECRET_PFX_BUNDLE` ou dois sem ele):

| Fase | Segredos |
| --- | --- |
| `bootstrap` | Pooled, certificado, `Seed__AdminSetupCode`, Scheduler; privada VAPID se configurada |
| `remove-admin-setup` | Pooled, certificado, Scheduler; sem setup; privada VAPID se configurada |
| `production` | Pooled, certificado, Scheduler; Mercado Pago se fornecido; privada VAPID se configurada |

O par VAPID é tudo ou nada: `WEBPUSH_PUBLIC_KEY` (variável comum, vira
`WebPush__PublicKey`) e `SECRET_WEBPUSH_PRIVATE` (segredo, vira
`WebPush__PrivateKey`). Metade falha com `WEBPUSH_CONFIG_INCOMPLETE` e chave
pública fora do formato com `WEBPUSH_PUBLIC_KEY_INVALID`, antes de qualquer
comando. Com o par, o serviço recebe `WebPush__Mode=Live`; sem ele,
`WebPush__Mode=Disabled` explicitamente. O Job nunca recebe a privada. Com o
par, `WEBPUSH_SUBJECT` (variável comum) é obrigatória e validada — `mailto:`
operacional sem `.local` ou `https://` válido, sem vírgula nem espaço — e
mapeada para `WebPush__Subject`; ausente/inválida falha antes de qualquer
comando (`WEBPUSH_SUBJECT_MISSING`/`WEBPUSH_SUBJECT_INVALID`).

O **Job** recebe apenas `ConnectionStrings__Default` com a referência Direct.
As variáveis de entrada usam a forma versionada completa
`projects/<projeto>/secrets/<recurso>/versions/<numero>`; o script valida que o
projeto é exatamente `PROJECT_ID`, recusa projeto externo e converte para a
forma curta da CLI do Cloud Run, `<recurso>:<numero>`, antes de `--set-secrets`.
Nenhuma referência pode ser `latest` e nenhum valor de segredo é lido.

#### `smoke <cloud-run|vercel>`

| Variável | Uso |
| --- | --- |
| `CLOUD_RUN_URL` | base HTTPS do serviço |
| `VERCEL_PRODUCTION_URL` | base HTTPS de produção da Vercel |
| `SMOKE_RETRIES` | tentativas extras (padrão do script) |
| `SMOKE_DELAY_SECONDS` | espera entre tentativas |

Chama `GET <base>/health/ready`, com retentativas curtas para cold start. Só
aceita HTTP 200 com corpo iniciando em `Healthy`. Falhas usam marcadores
distintos: `CLOUD_RUN_SMOKE_FAILED` e `VERCEL_SMOKE_FAILED`. O comando da Vercel
não pode consultar a URL do Cloud Run.

#### `summary`

Lê `PREVIOUS_REVISION`, `CANDIDATE_REVISION`, `IMAGE_DIGEST`,
`CLOUD_RUN_SMOKE_RESULT` e `VERCEL_SMOKE_RESULT`; escreve em
`$GITHUB_STEP_SUMMARY` (e no stdout) um resumo com revisão anterior, candidata,
digest, os dois destinos e `Publicação incompleta` quando qualquer resultado não
for `success`.

## Simuladores e fixtures

- **gcloud**: `artifacts docker images describe`, `run jobs update`,
  `run jobs execute --wait`, `run services update` (imagem e ingress),
  `run services describe`, `run services update-traffic`. Falha de migração vem
  de `migrateExit`; o digest de reuso de `existingDigest`; `missingService` e
  `missingJob` reproduzem `Cannot find service/job` (inclusive no `describe`
  do serviço); `ingressExit` falha a abertura do ingress; `jobUpdateFailure` e
  `serviceUpdateFailure` devolvem um diagnóstico do gcloud para exercitar a
  classificação de versão/artefato. `run deploy` e `run jobs deploy` não são
  esperados no release. `secrets versions access` sai com 99.
- **gh**: `api repos/<repo>/commits/main --jq .sha` devolve `mainSha` do
  cenário, ou o estado `mainSha` (avanço simulado durante a exportação), ou o
  `COMMIT_SHA` do ambiente. `ghExit`/`ghError` simulam falha da consulta.
- **docker**: `build`/`buildx` com `--platform`, `--push`, `--tag`,
  `--metadata-file`, `--iidfile` e `--output type=oci,dest=<arquivo>` (cria o
  arquivo com `imageArchiveBytes`, padrão 120 MB, para a medição do tar);
  `push`; `manifest inspect`.
- **skopeo**: `copy` com `--preserve-digests` e `--digestfile` (grava o digest
  do cenário); qualquer outro comando sai com 96.
- **curl**: sequências de `http[url] = [{status, body|bodyFile}]`; implementa
  `-o`, `-w %{http_code}`, `-f`, `--retry` e as opções usadas nos smokes.
- Estado por execução em `infra/tests/fixtures/deploy/.tmp/<id>/`:
  `scenario.json`, `calls.jsonl` (uma chamada JSON por linha), `http-count.json`,
  `github-env`, `github-output` e `summary.md`.

Cenários prontos: `smoke-cold-start.json`, `vercel-rewrite-error.json`,
`migrate-fail.json`, `reuse-digest.json`.

## Fora do escopo

O harness não prova ação real de GCP/GitHub, não lê `.env`/Secret Manager, não
executa Docker real, não faz push e não substitui `actionlint`, `dotnet test` ou
os gates da web. Ele complementa esses validadores com contratos e simulações
determinísticas.

## Ordem sugerida para 5.2–5.4

1. 5.2: criar workflow + `preflight`, `build`; fazer passar os testes de
   gatilhos, gate, OIDC, guarda, quota e reuso de digest.
2. 5.3: implementar `release` com Job Direct, espera, candidata sem tráfego,
   matriz de fases e bloqueio de run atrasado.
3. 5.4: implementar `smoke` e `summary`; fechar o portão da Vercel. Rodar
   `node infra/tests/deploy-harness.mjs` até 50/50 contratos (55 testes com os
   self-tests).
