# Guia de Deploy: Vercel + Cloud Run + Neon

## 0. Regra de custo zero, região e contas

O app atende uma pelada entre amigos, sem pico de acesso. A regra é custo **zero**: toda configuração abaixo existe para ficar dentro das cotas grátis. Limites conferidos em dezembro de 2026; confira as páginas de preço antes de subir, porque elas mudam.

### Região

API e banco na mesma região, porque cada requisição faz várias consultas. O padrão é:

- **Cloud Run, Artifact Registry, Cloud Run Job e Cloud Scheduler:** `us-east1` (Tier 1).
- **Neon:** `aws-us-east-1` (AWS US East, N. Virginia).

A cota grátis do Cloud Run vale com certeza nas regiões de nível 1, e a latência até o Brasil fica em torno de 130 ms. A saída grátis de 1 GiB do Cloud Run se aplica a tráfego dentro da América do Norte. Para usar São Paulo (`southamerica-east1` + Neon `aws-sa-east-1`), confirme antes na tabela de preços do Cloud Run se a cota grátis dessa região atende; o guia não assume essa configuração.

O navegador fala com a Vercel, e o rewrite do Next.js no servidor da Vercel fala com o Cloud Run. A região da função da Vercel não muda a região da API: o destino do rewrite é sempre a URL do Cloud Run.

### Contas e cobrança

| Conta | Plano | Uso | Configuração obrigatória |
| --- | --- | --- | --- |
| Google Cloud | projeto dedicado com faturamento | Cloud Run, Artifact Registry, Secret Manager, Cloud Scheduler, IAM e WIF | cartão, orçamento de R$ 1 com alerta por e-mail e as APIs da seção 0.1 |
| Neon | Free | PostgreSQL de produção | projeto em `aws-us-east-1`, variantes Pooled e Direct em formato Npgsql com TLS |
| Vercel | Hobby | Next.js em produção e previews dos PRs | Git Integration, Root Directory `apps/web`, Production Branch `main` |
| GitHub | repositório pessoal | Actions, WIF e variáveis do workflow | `main`, Actions Variables e o secret `SEED_ADMIN_PHONE` |
| Mercado Pago | conta da pelada | Pix e webhook, quando a tarifa couber no custo zero | URL do webhook e bundle JSON de credenciais, opcional |

O alerta de R$ 1 avisa sobre gasto, mas não bloqueia cobrança. O bloqueio prático vem de `--min-instances=0`, `--max-instances=2` e da cobrança por requisição. O plano **Vercel Hobby é para uso pessoal não comercial**: uma pelada que só divide custos entre os jogadores se enquadra; se o app virar negócio, migre para um plano pago ou outro host.

### Cloud Run (API)

- **Escala a zero, sempre:** `--min-instances=0` (e `--min=0` no serviço). Nunca use instância mínima ≥ 1.
- **Cobrança por requisição** (padrão): use `--cpu-throttling`; não use `--no-cpu-throttling` (CPU sempre alocada).
- **Teto de instâncias:** `--max-instances=2` (e `--max=2` no serviço), para limitar o custo se algo sair do controle.
- **Por que importa:** instância mínima ligada é cobrada mesmo parada. O `NotificationDispatcher` só consulta o banco ao iniciar, quando há aviso a enviar, no horário de uma retentativa e numa passada de segurança a cada 6 horas; em desenvolvimento, o `RegistrationScheduleWorker` roda a cada 1 min e, em produção, fica desligado (`RegistrationSchedule__WorkerEnabled=false`), com o ciclo no POST do Scheduler. Não troque isso por consulta periódica: uma instância ligada o dia todo impediria o Neon de dormir.
- Cota grátis de referência: 2 milhões de requisições, 180 mil vCPU-segundos e 360 mil GiB-segundos por mês, por conta de faturamento. A primeira requisição depois de mais de 15 minutos parado espera o .NET subir (cerca de 7 s com o login, medido em 27/12/2026); a chamada da seção "API acordada sem custo" evita essa espera.

### Neon (banco)

- Plano Free: 100 CU-horas de computação por projeto por mês, 1 GB de armazenamento e 5 GB de transferência. O banco suspende depois de 5 minutos sem uso.
- Ao estourar a cota, o Neon **suspende o banco até o mês seguinte** (o app sai do ar), sem cobrar. Um banco de 0,25 CU ligado o mês inteiro gasta cerca de 180 CU-horas: por isso a API precisa escalar a zero.
- Nunca agende chamada que consulte o banco, como `/health/ready`: ela impede o Neon de dormir. A chamada que mantém a API acordada usa `/health`, que não toca no banco.
- A API fecha conexões ociosas depois de 60 s, antes de o Neon dormir, para não reaproveitar uma conexão já derrubada.
- O serviço usa a conexão **Pooled**; o Cloud Run Job de migração usa a **Direct**, sem pooler. As duas strings ficam em segredos distintos.

### Quotas que limitam a instalação

| Recurso | Franquia grátis de referência | Uso neste projeto |
| --- | --- | --- |
| Cloud Run | 2 milhões de requisições, 180 mil vCPU-s e 360 mil GiB-s por mês | serviço em `us-east1`, mínimo 0, máximo 2, cobrança por requisição |
| Cloud Run Jobs | franquia própria de instância; confira no Billing | um Job de migração por deploy, uma tarefa, sem retentativa automática |
| Neon Free | 100 CU-horas, 1 GB de dados, 5 GB de transferência, suspensão após 5 min | um projeto, conexões Pooled e Direct |
| Artifact Registry | 0,5 GB | política que mantém as 2 versões mais recentes por pacote |
| Secret Manager | 6 versões ativas e 10 mil leituras por mês (franquia de referência) | serviço com no máximo 5 referências, mais a Direct do Job; com o certificado e a senha num segredo só (`SECRET_PFX_BUNDLE`), o Web Push cabe nas 6 |
| Cloud Scheduler | 3 jobs por conta de faturamento | dois jobs HTTP: abertura de inscrições e API acordada |
| Vercel Hobby | uso pessoal não comercial; previews pela integração Git | produção e previews de PR |
| GitHub Actions | minutos incluídos no plano; confira o saldo | deploy da API, testes e provisionamento não rodam aqui |

### API acordada sem custo

O Cloud Run mantém uma instância parada por até 15 minutos sem cobrar por ela. Uma chamada leve a cada 10 minutos renova esse prazo, e quem abre o app não espera a API ligar. Continua com mínimo 0: se a chamada falhar, a API só volta a dormir.

Pré-requisito: a revisão em produção precisa ter o `NotificationDispatcher` sem consulta periódica. Com uma versão anterior, a API acordada consultaria o banco a cada 30 s e gastaria cerca de 180 CU-horas do Neon por mês, contra 100 grátis, e o banco seria suspenso. Antes de voltar para uma revisão antiga, pause o job.

```bash
gcloud scheduler jobs create http fa-keep-warm --project <projeto> --location us-east1 \
  --schedule "*/10 * * * *" --time-zone "America/Sao_Paulo" \
  --uri "https://<serviço-cloud-run>/health" --http-method GET \
  --attempt-deadline 60s --max-retry-attempts 1
```

- **Gasto estimado:** cerca de 4.400 requisições e 450 vCPU-segundos por mês, das franquias de 2 milhões e 180 mil. É o segundo dos 3 jobs grátis do Scheduler.
- **Conferência:** um dia depois, veja no Neon se o banco continua dormindo entre os usos. Se não estiver, pause o job (`gcloud scheduler jobs pause fa-keep-warm --location us-east1`) e investigue.

### Abertura de inscrições com a API dormindo

Com escala a zero, o worker local da agenda não roda em produção. O provisionamento cria **um job HTTP** no Cloud Scheduler, inicialmente pausado, e o app mantém o cron desse job alinhado à próxima janela efetiva de mensalistas e avulsos configurada no app, no fuso do grupo. Fora a chamada leve da seção anterior, é a única chamada agendada: não há polling nem `GET /health/ready` periódico.

- **Destino:** `POST https://<serviço-cloud-run>/internal/registration-openings/run`, com o cabeçalho `X-Registration-Schedule-Secret`.
- **Respostas:** `204` depois de materializar as partidas e persistir os avisos; `404` quando a integração está desligada (sem `RegistrationSchedule__TriggerSecret`); `401` para credencial ausente, incorreta ou duplicada; `503` com código `scheduler_sync_failed` quando a confirmação externa do Scheduler ficou pendente e a chamada pode ser repetida.
- **Web Push:** com o push ligado, a chamada só responde depois do envio, ou após 60 s; o que faltar segue em segundo plano. Nas ações feitas no app, a espera máxima é de 2 s.
- **Retentativa:** prazo de 120 s, até 3 tentativas em até 600 s. O ciclo é idempotente: a ocorrência e o aviso têm unicidade, então uma reentrega não duplica partida nem aviso.
- **Fallback de leitura:** `GET /api/matches/upcoming` continua materializando a próxima partida quando alguém abre o app, mesmo sem o Scheduler. O aviso no app fica disponível com a gravação no banco, independentemente de o dispatcher de Web Push rodar.
- **Configuração do cabeçalho:** é manual no Console, depois do provisionamento, e nunca é lida ou escrita pelo script. O job permanece pausado até a agenda ser configurada no app.

O Scheduler altera apenas o campo `schedule` via `updateMask`, com prazo curto, e pede somente nome, estado e horário do job. Ele pausa quando não há janela elegível e retoma quando o app registra uma nova janela. A recuperação de job pausado ou em `UPDATE_FAILED` está na seção 0.5.1.

## 0.1 Provisionamento idempotente (IAM, WIF e Scheduler)

O provisionamento da API é feito por `infra/provision-deploy.sh`, executado por Lucas no Cloud Shell autenticado (passo M3). O script cria ou reconcilia o Artifact Registry e a política de duas versões, o serviço e o Job de bootstrap, o Cloud Scheduler pausado, os bindings IAM e o provedor de Workload Identity Federation (WIF). Ele recebe apenas parâmetros públicos — nomes, regiões, identidades, versões e IDs numéricos — e nunca lê, grava ou imprime valores de segredo ou o cabeçalho do Scheduler.

### APIs necessárias

Habilite no projeto antes de executar (M1, **APIs & Services → Library**); o script não habilita APIs e falha com diagnóstico se alguma estiver desligada:

- Cloud Run (`run.googleapis.com`)
- Artifact Registry (`artifactregistry.googleapis.com`)
- Secret Manager (`secretmanager.googleapis.com`)
- Cloud Scheduler (`cloudscheduler.googleapis.com`)
- Identity and Access Management (`iam.googleapis.com`)
- IAM Service Account Credentials (`iamcredentials.googleapis.com`)
- Security Token Service (`sts.googleapis.com`)

### Identidades e matriz conta → recurso → permissão

As três service accounts são distintas e criadas por Lucas. O script aplica exatamente esta matriz:

| Identidade | Papel | Recurso | Uso |
| --- | --- | --- | --- |
| deploy | `roles/artifactregistry.repoAdmin` | repositório Docker | enviar imagens e apagar as antigas |
| deploy | `roles/run.developer` | serviço Cloud Run específico, depois de criado | atualizar revisões e tráfego |
| deploy | `roles/run.developer` | Job de migração específico, depois de criado | atualizar e executar o Job |
| deploy | `roles/iam.serviceAccountUser` | service account do runtime | atuar como o runtime na revisão |
| deploy | `roles/iam.serviceAccountUser` | service account do Job | atuar como o Job na migração |
| deploy | `roles/iam.workloadIdentityUser` | própria service account de deploy, por `principalSet` do `repository_id` | autenticar por WIF |
| runtime | papel customizado `<scheduler-role>` | projeto | `cloudscheduler.jobs.get/update/pause/enable` |
| runtime | `roles/secretmanager.secretAccessor` | segredos Pooled, PFX, senha do PFX, gatilho do Scheduler e `AdminSetupCode`; Mercado Pago quando configurado. O par VAPID, quando configurado, **não** entra aqui: é binding manual do operador, fora do provisionamento | ler só os segredos do serviço |
| Job | `roles/secretmanager.secretAccessor` | segredo Direct | ler só a conexão de migração |

Os bindings `secretAccessor` do runtime e do Job são aplicados antes de o serviço existir. O CI não recebe `roles/run.developer` no projeto: o papel é concedido no serviço e no Job individualmente, somente depois que o provisionamento os cria ou reconcilia. A identidade de deploy escreve apenas no repositório de imagens, atua nas duas contas de runtime e não lê segredos.

O papel customizado do Scheduler tem exatamente quatro permissões: `cloudscheduler.jobs.get`, `cloudscheduler.jobs.update`, `cloudscheduler.jobs.pause` e `cloudscheduler.jobs.enable`. A retomada (`gcloud scheduler jobs resume`) usa a permissão `cloudscheduler.jobs.enable`; `cloudscheduler.jobs.resume` não existe na API. A criação e a exclusão ficam com o operador. A permissão get permite ler a definição do job. O app solicita somente os campos necessários à reconciliação. O Job não recebe o papel do Scheduler nem a conexão Pooled; o runtime não recebe a conexão Direct nem escrita no Artifact Registry.

Use um pool dedicado a este deploy, com apenas o provider configurado pelo script. A federação aceita um único caminho: o workflow `.github/workflows/deploy-api.yml` na `main` do repositório configurado. A condição usa igualdades, sem `OR`, sobre `repository_owner_id` e `repository_id` numéricos, `ref = refs/heads/main` e `workflow_ref` exato (`<owner>/<repo>/.github/workflows/deploy-api.yml@refs/heads/main`); o binding da service account de deploy usa `principalSet` com `attribute.repository_id`. Tokens de outra branch, de pull request, de outro workflow, de outro dono ou de outro repositório são recusados mesmo com nomes iguais.

### Comando parametrizado

Use imagens de bootstrap existentes e acessíveis ao Cloud Run, fixadas por digest. Para um registry novo e vazio, informe imagens de um repositório já populado. Substitua os valores públicos. As referências de segredo usam `nome:versão` e nenhum valor é passado ao script:

```bash
bash infra/provision-deploy.sh \
  --project <projeto> \
  --region us-east1 \
  --repository <repositório> \
  --service <serviço> \
  --migration-job <job-de-migração> \
  --scheduler-job <job-do-scheduler> \
  --scheduler-role <papel-customizado> \
  --runtime-service-account <runtime>@<projeto>.iam.gserviceaccount.com \
  --migration-service-account <migração>@<projeto>.iam.gserviceaccount.com \
  --deploy-service-account <deploy>@<projeto>.iam.gserviceaccount.com \
  --service-image <imagem-api-existente>@sha256:<digest> \
  --migration-image <imagem-job-existente>@sha256:<digest> \
  --github-owner <owner> \
  --github-owner-id <id-numérico-do-owner> \
  --github-repository <repositório-github> \
  --github-repository-id <id-numérico-do-repositório> \
  --wif-pool <pool> \
  --wif-provider <provider> \
  --secret-pooled <segredo-pooled>:<versão> \
  --secret-direct <segredo-direct>:<versão> \
  --secret-pfx <segredo-pfx>:<versão> \
  --secret-pfx-password <segredo-senha-pfx>:<versão> \
  --secret-scheduler <segredo-gatilho>:<versão> \
  --secret-admin-setup <segredo-setup>:<versão>
```

`--secret-admin-setup <segredo>:<versão>` é opcional e só deve ser informado enquanto a fase de setup estiver ativa. Na reexecução depois de `remove-admin-setup`, omita a flag: o script cria o serviço sem `Seed__AdminSetupCode`, não adiciona o binding desse segredo e, em serviço existente, não altera as referências da revisão ativa. Ele nunca reintroduz uma versão que não foi informada. Não informe uma versão já destruída.

`--secret-mercadopago <segredo>:<versão>` é opcional, entra apenas no serviço e não pode ser combinado com `--secret-admin-setup`: o bundle do Mercado Pago só entra em `production`, depois da remoção do código de setup. Durante o setup, a referência versionada pode não existir: use `--secret-mercadopago-resource <segredo>` para conceder `secretAccessor` do runtime ao recurso reservado **pelo nome**, sem versão e sem ler valores; o serviço não recebe essa variável até a fase `production`. `--secret-mercadopago-resource` pode ser usado junto de `--secret-admin-setup`, porque não adiciona versão ao serviço. `--help` lista a interface e não chama o `gcloud`. A reexecução com os mesmos parâmetros é idempotente: não recria o que existe, preserva imagem ativa, tráfego, cron, estado e cabeçalho do Scheduler, e reaplica apenas os limites service-level do Cloud Run e a política de duas versões. A primeira execução cria o Scheduler habilitado com um cron placeholder (`0 0 1 1 *`) e o pausa em seguida; configure `X-Registration-Schedule-Secret` manualmente no Console antes de habilitar a agenda.

### Saídas seguras e validação

A saída de verificação mostra apenas projeto, região, nomes dos recursos, estado do Scheduler, resumo do IAM e a URL pública do serviço. Ela não contém valores de segredo, o cabeçalho do Scheduler nem a definição completa do job: as leituras usam `--format=value(...)` com campos mínimos. Para conferir sem expor conteúdo, use listagens de metadados, como `gcloud secrets versions list <nome> --format='value(name,state)'`; nunca `gcloud secrets versions access`.

O provisionamento distingue ausência real de falha de autorização e de API desativada. `Cannot find service`/`Cannot find job` e `NOT_FOUND` significam criar; `PERMISSION_DENIED` ou um status HTTP 403 em posição de status (`HttpError 403`, `status=403`, `[403]`, `403 Forbidden`), `SERVICE_DISABLED`/API não habilitada e mensagens ambíguas abortam com diagnóstico próprio, sem alterar o recurso. Um identificador que apenas contém `403` — nome de segredo, revisão, caminho ou número de projeto — não é confundido com permissão negada. O CI de deploy não cria recursos implicitamente: o release usa atualização de serviço e Job existentes e falha com `BOOTSTRAP_MISSING` se o provisionamento não tiver sido feito; um `NOT_FOUND` de imagem ou de versão de segredo recebe diagnóstico próprio em vez de sugerir bootstrap ausente.

O validador offline é `bash infra/tests/provision-deploy.contract.test.sh`. Ele usa um `gcloud` simulado, não acessa rede, credenciais ou valores reais, e cobre a interface, os recursos, a reexecução, a distinção entre ausente e acesso negado, a matriz de IAM, as claims autorizadas/recusadas do WIF e a ausência de dados sensíveis na saída.

Referências oficiais: [WIF para pipelines de deploy](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines), [controle de acesso do Cloud Scheduler](https://docs.cloud.google.com/scheduler/docs/access-control) e [IAM de recursos do Cloud Run](https://cloud.google.com/run/docs/securing/managing-access).

## 0.2 Vercel Hobby: projeto, Root Directory, produção e previews

### Criar o projeto

1. Em **Vercel → Add New → Project**, importe o repositório pessoal do GitHub e escolha o plano **Hobby**.
2. Selecione o framework **Next.js** e defina **Root Directory** como `apps/web`. O `next.config.ts`, o `package.json` e o lockfile estão nessa pasta; build e instalação usam o diretório apontado, não a raiz do repositório.
3. Em **Settings → Git**, mantenha a **Production Branch** em `main`. A integração Git publica a `main` em produção e gera um deploy de preview para cada pull request elegível.
4. Em **Settings → Environment Variables**, configure as variáveis da tabela abaixo. Variáveis de ambiente da Vercel são lidas no build: depois de criá-las ou alterá-las, faça um novo deploy. Salvar uma variável não reconstrói um deployment existente.

| Variável | Escopo | Valor | Efeito |
| --- | --- | --- | --- |
| `API_ORIGIN` | **Production** | `https://<serviço-cloud-run>` | destino do rewrite de `next.config.ts`; HTTPS e sem barra final |
| `NEXT_PUBLIC_API_URL` | todos, se existir | vazio ou ausente | o browser chama o mesmo domínio (`/api/*`), sem CORS |

### Produção e o escopo de `API_ORIGIN`

- `API_ORIGIN` é lida em tempo de build por `apps/web/next.config.ts`, que gera os rewrites `/api/:path*` → `${API_ORIGIN}/api/:path*`, `/health` → `${API_ORIGIN}/health` e `/health/:path*` → `${API_ORIGIN}/health/:path*`.
- O valor precisa ser a URL **HTTPS** do Cloud Run, sem barra no final. A configuração não valida a variável em tempo de build: se ela faltar, o fallback é `http://localhost:5080` e a produção sobe apontando para lugar nenhum. Por isso o smoke da Vercel é obrigatório (seção 0.5).
- Como o navegador usa caminhos relativos, o cookie `fa_auth` (`SameSite=Lax`) continua no mesmo domínio da Vercel. Não há CORS nem `SameSite=None`; chamada direta do navegador ao Cloud Run não é usada.
- O POST interno `/internal/registration-openings/run` não está nos rewrites e não é exposto pela Vercel. O Scheduler chama o Cloud Run diretamente.
- `NEXT_PUBLIC_API_URL` deve ficar **vazia ou ausente** em produção. `apps/web/src/lib/api.ts` usa `API_BASE = process.env.NEXT_PUBLIC_API_URL ?? ""`, então a base vazia faz o browser chamar `/api/*` na mesma origem. Se a variável for preenchida com a URL do Cloud Run, o cookie deixa de ser enviado em chamadas cross-site e a API não tem CORS configurado para esse domínio.
- `NEXT_PUBLIC_*` é embutida no bundle do cliente no build. Alterar `NEXT_PUBLIC_API_URL` exige novo build, mesmo que a mudança pareça só de ambiente.

### Previews do Git e seus limites

- Pull requests elegíveis geram um deploy de **Preview** com URL própria. O preview valida build, rotas e apresentação; ele **não** é evidência de produção e não é usado pelos smokes nem por `VERCEL_PRODUCTION_URL`.
- As variáveis de Production não são herdadas pelos previews. Sem uma `API_ORIGIN` no escopo Preview, o build do preview usa o fallback `http://localhost:5080`: as páginas renderizam, mas as chamadas `/api/*` falham. Isso é intencional para um preview não ler nem gravar dados de produção.
- Se um preview precisar de API real, crie uma `API_ORIGIN` no escopo **Preview** apontando para uma API descartável/de teste, nunca para a produção. Previews não recebem segredos de produção; não coloque token, senha ou connection string em variável pública.
- O Hobby é para repositório pessoal e uso não comercial, e a geração de previews segue as regras do plano para autores e repositórios elegíveis. Fork de repositório externo pode não receber preview ou segredo; trate isso como limitação do plano, não como falha do rewrite.
- A URL de produção registrada em `VERCEL_PRODUCTION_URL` é a URL estável de produção (domínio do projeto), nunca uma URL de preview.

### Verificar o rewrite

Antes de publicar, um build local com um origin de teste prova que os dois caminhos foram gerados para o destino certo:

```bash
API_ORIGIN=https://origin-de-teste.example npm --prefix apps/web run build
node -e "const m=require('./apps/web/.next/routes-manifest.json'); console.log(JSON.stringify(m.rewrites.afterFiles.map(({source,destination})=>({source,destination})),null,2))"
```

As entradas de `rewrites.afterFiles` devem ser, com o origin de teste no lugar de `https://origin-de-teste.example`:

```json
[
  { "source": "/api/:path*", "destination": "https://origin-de-teste.example/api/:path*" },
  { "source": "/health", "destination": "https://origin-de-teste.example/health" },
  { "source": "/health/:path*", "destination": "https://origin-de-teste.example/health/:path*" }
]
```

Em produção, a verificação é pelo caminho público, não pela URL do Cloud Run:

```bash
curl -fsS https://<produção-vercel>/health/ready     # deve responder Healthy
bash infra/deploy-api.sh smoke vercel                 # 200 + Healthy pelo rewrite
```

`/health/ready` passa pelo rewrite `/health/:path*` e consulta o banco no `Program.cs`. `GET /health` sem `/ready` devolve apenas `{"status":"ok"}` e não serve de aceite. Se o Cloud Run está saudável e o caminho público devolve `500` com `NEXT_REWRITE_FAILED`, `404` ou uma página do Next, confira `API_ORIGIN`, o manifesto do build e se o deployment de produção é o da `main`.

## 0.3 Workflow, fases e quota por fase

O workflow `.github/workflows/deploy-api.yml` é o único caminho de publicação da API. Ele roda em push na `main` que altere `apps/api/**` ou por disparo manual na `main`, com `contents: read` no topo e `id-token: write` somente no job `deploy`. A concorrência usa o grupo `deploy-api-${{ github.ref }}` com `cancel-in-progress: false`, para não cancelar uma migração em andamento.

### Sequência do workflow

1. Testes da API (`dotnet test apps/api/FutebolAtemporal.slnx`).
2. Guarda contra run obsoleto: consulta o topo da `main`, grava `LATEST_COMMIT_SHA` e rejeita o run antes de qualquer build/push se o commit não for o topo.
3. Conferência da configuração da fase, antes do build; falta de variável falha sem migrar.
4. Autenticação WIF e login no Artifact Registry.
5. Sonda do digest do SHA; se já existe, reusa sem reservar imagem nova.
6. Preflight de armazenamento, revalidação da `main` e build do OCI; mede o artefato, bloqueia o push acima do limite e relê a `main` dentro do passo de build, imediatamente antes do `skopeo copy`. Divergência ou falha da consulta não envia o OCI medido; o reuso de um digest já publicado não consulta a `main`.
7. Revalida a `main`, atualiza o Job existente com a imagem exata e executa `--migrate-only` com Neon Direct; aguarda o Job.
8. Publica a candidata no serviço existente com o mesmo digest, `--no-traffic`, `--cpu-throttling`, mínimo 0, máximo 2 e `Database__InitializeOnStartup=false`.
9. Revalida a `main` e move 100% do tráfego para a revisão exata. No `bootstrap`, a candidata recebe o tráfego ainda com ingress interno e só depois o acesso externo é aberto; se o corte falhar, o serviço continua interno.
10. Smoke do Cloud Run, smoke da Vercel e resumo do run; o portão final reprova a publicação se a Vercel não confirmar `Healthy`.

O gate `vars.DEPLOY_AUTOMATIC` mantém pushes automáticos desligados até o setup e a Vercel serem confirmados. `workflow_dispatch` continua disponível na `main` para as fases `bootstrap`, `remove-admin-setup` e `production`; o padrão é `production`.

### Variáveis e secret do GitHub Actions

| Nome | Tipo | Conteúdo |
| --- | --- | --- |
| `GCP_PROJECT_ID` | Variable | projeto GCP |
| `GCP_REGION` | Variable | `us-east1` (o workflow também aceita o padrão) |
| `CLOUD_RUN_SERVICE` | Variable | nome do serviço Cloud Run |
| `CLOUD_RUN_MIGRATION_JOB` | Variable | nome do Cloud Run Job de migração |
| `CLOUD_SCHEDULER_JOB` | Variable | nome do job HTTP do Scheduler |
| `ARTIFACT_REPOSITORY` | Variable | repositório Docker do Artifact Registry |
| `IMAGE_NAME` | Variable, opcional | nome da imagem; padrão `futebol-api` |
| `WIF_PROVIDER` | Variable | nome completo do provider WIF |
| `DEPLOY_SERVICE_ACCOUNT` | Variable | e-mail da service account de deploy |
| `SECRET_DB_POOLED`, `SECRET_DB_DIRECT` | Variable | referências completas `projects/<projeto>/secrets/<nome>/versions/<N>` |
| `SECRET_PFX_BUNDLE` | Variable, opcional | referência do JSON com certificado e senha (seção 2); quando definida, substitui as duas abaixo |
| `SECRET_PFX`, `SECRET_PFX_PASSWORD` | Variable | referências completas do certificado e da senha; dispensadas com `SECRET_PFX_BUNDLE` |
| `SECRET_SCHEDULER` | Variable | referência do segredo do gatilho do Scheduler |
| `SECRET_SETUP_CODE` | Variable | referência do `AdminSetupCode`; usada só em `bootstrap` |
| `SECRET_MERCADOPAGO` | Variable, opcional | referência do bundle JSON; usada só em `production` |
| `WEBPUSH_PUBLIC_KEY` | Variable comum, opcional | chave pública VAPID em base64url (87 caracteres); não é segredo; só vale junto de `SECRET_WEBPUSH_PRIVATE` |
| `SECRET_WEBPUSH_PRIVATE` | Variable, opcional | referência completa da chave privada VAPID; só vale junto de `WEBPUSH_PUBLIC_KEY` |
| `WEBPUSH_SUBJECT` | Variable comum, condicional | contato VAPID não sensível (`mailto:` operacional ou URI `https://`); obrigatória somente com o par VAPID completo |
| `CLOUD_RUN_URL` | Variable | URL HTTPS do serviço, para o smoke |
| `VERCEL_PRODUCTION_URL` | Variable | URL HTTPS de produção da Vercel, nunca um preview |
| `DEPLOY_AUTOMATIC` | Variable | `true` só depois de M8; ausente/false mantém push desligado |
| `ARTIFACT_STORAGE_LIMIT_BYTES` | Variable, opcional | limite do preflight; padrão 512 MiB |
| `IMAGE_COMPRESSED_BYTES_ESTIMATE` | Variable, opcional | estimativa antes do build; padrão 256 MiB |
| `SMOKE_RETRIES`, `SMOKE_DELAY_SECONDS` | Variable, opcional | retentativas e intervalo dos smokes |
| `SEED_ADMIN_PHONE` | **Secret** | telefone do admin; chega como `Seed__AdminPhone` e fica mascarado nos logs |

As referências de segredo do workflow são completas (`projects/<projeto>/secrets/<nome>/versions/<N>`). O script valida que o projeto da referência é exatamente `PROJECT_ID`, recusa projetos externos e converte para a forma curta `<nome>:<N>` aceita pelo Cloud Run. Nenhuma variável acima contém o valor do segredo. `SEED_ADMIN_PHONE` fica em **Settings → Secrets and variables → Actions → Secrets**, não no Secret Manager, para não consumir a cota de seis versões.

**Web Push opt-in (par VAPID).** A chave pública é enviada a todo navegador que ativa o push e não é segredo ([RFC 8292](https://www.rfc-editor.org/rfc/rfc8292)): vai na variável comum `WEBPUSH_PUBLIC_KEY` e chega ao serviço como `WebPush__PublicKey`. Só a privada é segredo: `SECRET_WEBPUSH_PRIVATE` é uma referência versionada como as demais e vira `WebPush__PrivateKey`; o Job de migração nunca a recebe. Tudo é conferido antes de migrar ou promover:

- Só uma das duas: `WEBPUSH_CONFIG_INCOMPLETE` (também na conferência da fase, antes do build).
- Chave pública fora do formato: `WEBPUSH_PUBLIC_KEY_INVALID`.
- Sem contato: `WEBPUSH_SUBJECT_MISSING`. O `WEBPUSH_SUBJECT` precisa ser `mailto:` de endereço operacional (domínio público com TLD, nunca `.local`) ou URI `https://` de contato, sem vírgula nem espaço, senão falha com `WEBPUSH_SUBJECT_INVALID`.
- Mais de cinco segredos no serviço: `SECRET_MATRIX_EXCEEDED`. Com o Mercado Pago ativo, use `SECRET_PFX_BUNDLE` para abrir a vaga.

Sem o par, o deploy define `WebPush__Mode=Disabled` e o endpoint responde `503` com `push_not_configured` (o aviso dentro do app continua). **IAM é ação manual:** o `infra/provision-deploy.sh` não conhece os segredos do VAPID nem do bundle do certificado; antes de publicar as variáveis, crie as versões e conceda `roles/secretmanager.secretAccessor` à service account do runtime em cada um. O deploy não lê valores: um par descasado só aparece na tentativa de envio.

- **O que o `200` prova:** `GET /api/notifications/vapid-public-key` responder `200` prova apenas que a configuração chegou ao serviço (modo diferente de `Disabled` com as duas chaves presentes). Não prova entrega: ainda é preciso inscrição ativa de cada aparelho, sessão válida, aceite do serviço de push do navegador e uma tentativa real de envio.
- **Background sem garantia:** com `--cpu-throttling`, a CPU é alocada durante o processamento da requisição e sofre *throttling* após a resposta, o que pode pausar o ciclo de fundo do `NotificationDispatcher` entre requisições; com `--min-instances=0`, a instância ociosa ainda pode escalar a zero. Um aviso criado enquanto o serviço está dormindo fica pendente no banco e só é processado quando uma requisição acordar a instância; a entrega em background pontual não é garantida neste desenho de custo zero.
- **Troca do par:** as inscrições ficam vinculadas ao identificador derivado da chave pública; trocar o par invalida as inscrições existentes e exige nova inscrição de cada aparelho.

`CLOUD_SCHEDULER_JOB` é o nome público do job e é **obrigatório para a agenda**: o workflow trata a ausência como configuração faltante e falha antes do build, e o deploy só grava `RegistrationSchedule__Scheduler__ProjectId`, `...__Location` e `...__JobName` quando ele existe. Sem essa variável, o POST ainda executa o ciclo, mas o app não atualiza, pausa ou retoma o job; o Scheduler criado pelo provisionamento permanece pausado. O job também não é retomado por um deploy: quem o retoma é a reconciliação da agenda ao salvar uma janela elegível.

### Reexecução segura

- Repetir o workflow com o mesmo SHA reusa o digest já publicado, quando existir; não cria imagem nova nem reserva bytes.
- Repetir `infra/provision-deploy.sh` com os mesmos parâmetros preserva imagem ativa, tráfego, cron, estado e cabeçalho do Scheduler; reaplica IAM, limites service-level e a política de duas versões de forma idempotente. Um job com cron real (operado) não é tocado. Depois da remoção do setup, repita sem `--secret-admin-setup` para não reintroduzir um código destruído.
- Repetir o POST agendado é idempotente: a ocorrência e o aviso têm unicidade, então a reentrega não duplica partida nem aviso.
- Reexecutar o provisionamento **não** corrige um job em `UPDATE_FAILED` nem o retoma: o app não mascara esse estado; siga a seção 0.5.1 antes de salvar a agenda de novo.

### Quota por fase

| Fase | Referências do serviço | Referência do Job | Contagem de versões (serviço; Job à parte) | Observação |
| --- | --- | --- | --- | --- |
| `bootstrap` (setup) | Pooled, certificado, Scheduler e `AdminSetupCode`; privada VAPID se configurada | Direct | serviço **4** (**5** com o par VAPID); Job **1**; total 5 ou 6 | o serviço não recebe Direct; o Job não recebe Pooled nem VAPID |
| `remove-admin-setup` | Pooled, certificado e Scheduler; privada VAPID se configurada | Direct | serviço **3** (**4** com o par); Job **1**; total 4 ou 5 depois de destruída a versão do setup | a versão do setup só sai da conta depois de ser destruída |
| `production` | Pooled, certificado e Scheduler; Mercado Pago e privada VAPID se houver | Direct | serviço **3 a 5**; Job **1**; total 4 a **6** | o bundle do Mercado Pago só entra em `production` |

As três fases usam o mesmo serviço Cloud Run com mínimo 0 e máximo 2; a migração soma uma execução do Job por deploy, com uma tarefa e sem retentativa automática. O Job não fica ligado entre deploys.

- A tabela conta o certificado em `SECRET_PFX_BUNDLE`; na forma antiga, com PFX e senha separados, some 1. A spec de produção exige **no máximo seis versões ativas** por fase, que é a franquia do Secret Manager, e o deploy recusa mais de cinco no serviço (`SECRET_MATRIX_EXCEEDED`). Versões desativadas também contam: mantenha uma única versão ativa por segredo e destrua a anterior ao rotacionar.
- O Job recebe **somente** `ConnectionStrings__Default` com a referência Direct. O serviço recebe **somente** Pooled, nunca Direct.
- O `AdminSetupCode` é temporário. Depois de configurar a senha do admin e confirmar a revisão sem a referência (M6), destrua a versão e remova `SECRET_SETUP_CODE` das variáveis.
- O Mercado Pago usa **um** segredo JSON (`MercadoPago__CredentialsJson`) com `accessToken` e `webhookSecret`, não dois segredos separados. O bundle é a fonte autoritativa quando presente; JSON inválido ou incompleto impede a inicialização. Sem bundle, os bindings legados continuam valendo, mas a operação deve usar o bundle.
- Rotações do PFX podem exigir os certificados anteriores por alguns meses; eles contam na cota e devem ser inventariados antes de criar novas versões.

### Quota de imagem e validação local

- O Artifact Registry mantém as **duas versões mais recentes por pacote**; a política é aplicada pelo provisionamento. Como essa limpeza é assíncrona, o deploy também roda `infra/deploy-api.sh prune` antes de medir a margem e depois do smoke do Cloud Run: ficam a imagem em tráfego e a mais recente além dela, para o rollback. A falha da limpeza vira aviso; quem bloqueia é o preflight.
- O preflight bloqueia com `IMAGE_QUOTA_EXCEEDED` quando a ocupação do repositório mais a imagem estimada ultrapassam `ARTIFACT_STORAGE_LIMIT_BYTES`. O build mede o tar OCI e só publica o mesmo artefato com `skopeo copy --preserve-digests`; antes da cópia ele relê a `main` com o token restrito ao passo e não envia nada se o commit do run deixou de ser o topo ou se a consulta falhar.
- Um digest já publicado para o mesmo SHA é reusado sem exportar, medir, reservar bytes, consultar a `main` ou enviar.

Validadores offline, sem nuvem nem credenciais:

```bash
node infra/tests/deploy-harness.mjs
node infra/tests/deploy-harness.mjs --self-test
node infra/tests/deploy-harness.mjs --filter smoke
bash infra/tests/provision-deploy.contract.test.sh
bash -n infra/deploy-api.sh
bash -n infra/provision-deploy.sh
actionlint .github/workflows/deploy-api.yml
```

O harness cobre 59 contratos do workflow e do script de deploy, incluindo cold start, erro de prontidão, erro do rewrite, migração falha, reuso de digest, quota de imagem, guarda da `main` imediatamente antes do upload, diagnóstico de serviço/Job ausente e de versão/artefato ausente, normalização de segredos, ordem do cutover no bootstrap, o par VAPID do Web Push ausente, parcial e completo, o Subject ausente/inválido, os máximos de referências do serviço e a conferência da fase executada de forma isolada. O contrato de provisionamento cobre 25 casos: recursos, reexecução, IAM, WIF, segredos, setup opcional, ausência versus permissão/API desativada, identificadores contendo `403` e recuperação de pausa do Scheduler.

## 0.4 Sequência de primeiro deploy (M1–M9)

Esta é a ordem dos passos manuais do operador. Ela não é executada pelo worker de documentação; cada etapa registra evidência sem valores sensíveis. O resumo detalhado está em `openspec/changes/deploy-custo-zero/tasks.md`, seção **Workflow follow-up**.

| Passo | Ação | Evidência de conclusão |
| --- | --- | --- |
| **M1 · Projeto, faturamento e cotas** | Criar o projeto GCP dedicado; vincular a conta com cartão; criar orçamento de R$ 1 com alerta por e-mail; habilitar as APIs da seção 0.1; conferir as franquias no Billing e o saldo do GitHub Actions | projeto vinculado, alerta visível e margem registrada para todos os recursos |
| **M2 · Neon e segredos de setup** | Criar o projeto Neon Free em `aws-us-east-1`; copiar as conexões Pooled e Direct em formato Npgsql com TLS; gerar o PFX e a senha (seção 2); criar as versões Pooled, Direct, PFX, senha, setup (20+ caracteres) e segredo do Scheduler; reservar o recurso Mercado Pago sem versão | seis versões ativas, hosts Pooled e Direct diferentes e inventário restrito dos números de versão |
| **M3 · Provisionamento, WIF e Scheduler** | No Cloud Shell autenticado, executar `bash infra/provision-deploy.sh` com os parâmetros da seção 0.1; no Console do Scheduler, adicionar o cabeçalho `X-Registration-Schedule-Secret` e manter o job pausado; registrar as variáveis do workflow, incluindo `CLOUD_SCHEDULER_JOB`, e `SEED_ADMIN_PHONE`; manter `DEPLOY_AUTOMATIC` desligado | serviço, Job e Scheduler únicos, bindings e WIF conforme a matriz, política de duas versões e URL do serviço registrada; cabeçalho conferido sem exportar a definição do job |
| **M4 · Vercel Hobby** | Importar o projeto, escolher Hobby, Next.js e Root Directory `apps/web`; manter `main` em produção; aplicar `API_ORIGIN` só em Production e deixar `NEXT_PUBLIC_API_URL` vazio; redeployar se as variáveis vieram depois do build; registrar `VERCEL_PRODUCTION_URL` | deploy da `main` e URL de preview de um PR elegível no painel |
| **M5 · Primeiro deploy e admin** | Em **Actions → Deploy API → Run workflow**, escolher `main` e `bootstrap`; aguardar a migração e os dois smokes; abrir `/configuracao-inicial` na Vercel, informar código, telefone e nova senha; sair e entrar novamente | run verde e login do admin pela URL da Vercel |
| **M6 · Retirar o código temporário** | Disparar `remove-admin-setup`; confirmar a revisão sem a referência, os smokes e o login; destruir a versão do segredo de setup e remover `SECRET_SETUP_CODE` | cinco versões ativas e login válido na revisão sem a referência |
| **M7 · Webhook e operação** | No Mercado Pago, configurar `https://<serviço-cloud-run>/api/webhooks/mercadopago` em modo produção e selecionar pagamentos; se a tarifa couber no custo zero, publicar uma versão do JSON no recurso reservado e rodar `production`; senão, rodar `production` com Pix pendente | run e smokes verdes, até seis versões ativas e URL de webhook registrada; teste do provedor sem cobrança real |
| **M8 · Agenda e habilitação** | Em **Admin → Aberturas da lista**, salvar os horários de mensalistas e avulsos no fuso do grupo; conferir o próximo disparo e uma execução no Scheduler; revisar partida e caixa de entrada; conferir uso e egress; só então definir `DEPLOY_AUTOMATIC=true` | job no horário confirmado, avisos únicos, dois smokes verdes, referência de rollback registrada e franquias conferidas |
| **M9 · Rollback, quando acionado** | Seguir o checklist da seção 0.5.2; parar novas promoções, escolher revisão compatível e só então mexer no tráfego | prontidão nas duas URLs, login e próxima execução da agenda coerentes com o estado recuperado |

## 0.5 Verificação pós-deploy, recuperação do Scheduler e rollback

O workflow `.github/workflows/deploy-api.yml` promove o digest já migrado e só conclui com os dois smokes de prontidão verdes. Cada smoke chama `GET /health/ready` e aceita apenas HTTP 200 com corpo começando em `Healthy`; o endpoint usa o check de banco do `Program.cs`, então `GET /health` (que só devolve `{"status":"ok"}`) não serve de aceite.

| Comando | Variável de destino | Sucesso | Marcador de falha |
| --- | --- | --- | --- |
| `bash infra/deploy-api.sh smoke cloud-run` | `CLOUD_RUN_URL` | 200 + `Healthy` no Cloud Run | `CLOUD_RUN_SMOKE_FAILED` |
| `bash infra/deploy-api.sh smoke vercel` | `VERCEL_PRODUCTION_URL` | 200 + `Healthy` pelo rewrite da Vercel | `VERCEL_SMOKE_FAILED` |

- **Cold start:** com `--min-instances=0`, as primeiras chamadas podem responder `503` enquanto a instância sobe. O smoke repete com `SMOKE_RETRIES` e `SMOKE_DELAY_SECONDS` (padrão 5 s; o workflow passa 5 tentativas quando a variável não está definida, e o script usa 6 na Vercel quando chamado direto). O tempo total é limitado por `SMOKE_TOTAL_TIMEOUT_SECONDS` (padrão 120 s, entre 30 e 600), então retentativas e cold start nunca viram espera aberta. `503` até o fim das tentativas é prontidão não confirmada; aumente as tentativas só se o log mostrar a instância subindo.
- **Erro de prontidão:** `500`, `503` persistente ou `200` com corpo `Unhealthy`/vazio indicam banco ou inicialização. O resumo do run identifica o destino; confira no Cloud Run os logs da revisão, a referência Pooled e a saúde do Neon antes de agir.
- **Erro do rewrite (pode aparecer só depois da promoção):** o smoke da Vercel nunca usa a URL do Cloud Run. Um `500` com `NEXT_REWRITE_FAILED` no HTML, `404` ou uma página do Next no lugar de `Healthy` significa que `/health/ready` não chegou à API, mesmo com o Cloud Run saudável. Confira `API_ORIGIN` (HTTPS, sem barra final), o rewrite de `next.config.ts` e se o deploy de produção da Vercel é o da `main`; variável alterada exige novo build. Se a API está saudável e só o caminho público quebrou, o rollback de web (item 2 do checklist) promove o deploy anterior antes de qualquer mudança no Cloud Run.
- **Resumo:** `bash infra/deploy-api.sh summary` roda com `if: always()` no workflow e não falha o passo, mesmo quando a publicação falha. Publica no Summary do run o commit, a revisão anterior, a revisão candidata, o digest e o resultado de cada destino; não imprime segredos, telefone nem referências de versão. Com qualquer destino diferente de `success`, o texto marca **Publicação incompleta**; o portão final do workflow reprova o run. O smoke do Cloud Run falha o run diretamente; o da Vercel é isolado (`continue-on-error`) para o resumo mostrar o rewrite sem esconder a falha.

### 0.5.1 Recuperação do Scheduler

O app mantém um único job HTTP. O estado normal é `ENABLED` com o cron da próxima janela ou `PAUSED` quando não há janela elegível. `UPDATE_FAILED` e `DISABLED` são estados que o app **não mascara**: a reconciliação fica pendente com o código estável `scheduler_sync_failed`, a agenda salva é preservada e a chamada do ciclo retorna `503` recuperável. A pendência fica num registro próprio por instalação (`RegistrationScheduleSyncStates`, uma linha), gravado **antes** da chamada externa e fora do `SettingsJson` dos grupos: salvar ou limpar a pendência não reescreve a agenda, o Pix nem as demais preferências, e um cliente que desconecta no meio da rede não apaga o sinal de recuperação. Cada marcação incrementa uma geração atômica, e a limpeza só vale para a geração observada antes de projetar — uma reconciliação antiga nunca apaga a pendência de uma agenda confirmada no meio do caminho. O próximo salvamento ou a próxima chamada agendada relê o estado confirmado, reaplica a reconciliação e limpa a pendência se o provedor voltar a responder. Bancos que ainda tinham `SchedulerSync.Pending=true` no JSON têm a pendência importada pela migração.

| Sintoma | O que significa | Ação |
| --- | --- | --- |
| `PAUSED` e existe janela futura | a sincronização ainda não retomou o job | salvar a agenda novamente em **Admin → Aberturas da lista**; o app atualiza o cron e retoma. Conferir `state` e `schedule` depois |
| `PAUSED` e não existe janela | comportamento esperado | nenhuma ação; o app retoma quando uma agenda ativa gerar a próxima janela |
| `UPDATE_FAILED` | o provedor recusou a última atualização | ler o estado e a mensagem no Console/Logs do Scheduler, corrigir a causa (URI, permissão, cron, cabeçalho) e salvar a agenda de novo. Não edite o cron manualmente: o app é a fonte da agenda |
| `DISABLED` | job desabilitado fora do fluxo do app | conferir quem desabilitou; habilitar/pausar conforme o caso e salvar a agenda para reconciliar |
| `scheduler_sync_failed` na resposta da agenda ou no ciclo | a confirmação externa falhou e a pendência foi registrada | manter a agenda salva, corrigir a causa e repetir o salvamento ou uma chamada agendada; a operação é idempotente |
| job ausente | alguém removeu o recurso | recriar com `bash infra/provision-deploy.sh` usando os mesmos parâmetros; o job nasce pausado, com placeholder. Reconfigurar o cabeçalho no Console e salvar a agenda |
| rollback para revisão sem reconciliação | a revisão anterior pode não executar o ciclo agendado | manter o job pausado até publicar uma revisão compatível; depois salvar a agenda e conferir a próxima execução |

Comandos de diagnóstico, sem exportar a definição completa nem o cabeçalho:

```bash
gcloud scheduler jobs describe <job> --project <projeto> --location us-east1 \
  --format='value(state,schedule,lastAttemptTime)'
gcloud scheduler jobs run <job> --project <projeto> --location us-east1   # dispara com o cabeçalho já configurado
```

Use **Run now** no Console quando não quiser lidar com a CLI. Uma execução manual serve para testar a recuperação; não substitui a agenda e não deve virar polling. Depois de qualquer recuperação, confirme `state=ENABLED` com o cron da próxima janela, a partida materializada e o aviso na caixa de entrada. Não crie chamadas periódicas para `/health/ready` nem para o POST interno.

### 0.5.2 Checklist de rollback

Registre antes de agir: commit, revisão anterior, revisão candidata, digest e resultado dos smokes no Summary do run. O rollback de imagem não desfaz migração; a compatibilidade com o esquema já migrado é pré-requisito.

No `bootstrap`, o cutover move o tráfego para a candidata **antes** de abrir o ingress externo. Se a promoção falhar, o serviço permanece interno e nenhum tráfego foi exposto; se a abertura do ingress falhar depois da promoção, o estado intermediário é tráfego 100% na candidata com serviço ainda interno. Nesse caso, repita a abertura (`gcloud run services update <serviço> --region us-east1 --ingress=all`) ou faça rollback do tráfego para a revisão anterior antes de reabrir; não trate o serviço como público até o ingress externo confirmar.

- [ ] **Parar novas promoções:** definir `DEPLOY_AUTOMATIC=false`, cancelar runs enfileirados e não cancelar uma migração em andamento. Não apague a revisão candidata: ela é o diagnóstico.
- [ ] **Escolher a revisão anterior:** confirmar no Cloud Run a revisão que servia tráfego e que ela aceita as referências de segredo ainda existentes. Revisões com referências destruídas (por exemplo, o código de setup) ficam fora do conjunto de rollback.
- [ ] **Tráfego da API:** **Revisões → Gerenciar tráfego**, 100% para a revisão anterior. Equivalente: `gcloud run services update-traffic <serviço> --region us-east1 --to-revisions=<revisão-anterior>=100`.
- [ ] **Web:** na Vercel, **Deployments**, promover o último deploy saudável de produção. Se `API_ORIGIN` estava errada, corrigir a variável e redeployar, porque a variável só vale em builds novos; confirmar o rewrite pelo smoke da Vercel.
- [ ] **Configurações:** voltar as referências de `--set-secrets` e as variáveis comuns da revisão anterior, respeitando a matriz da seção 0.3. Não reutilizar referências de versões destruídas. Se a revisão anterior não executa a agenda agendada, manter o Scheduler pausado.
- [ ] **Dados:** migrações aditivas em geral são compatíveis com a revisão anterior; migração destrutiva ou incidente de esquema/dados exige procedimento manual validado (backup/restauração do Neon) antes de reabrir tráfego, preservando o banco para diagnóstico. Não rodar `--migrate-only` de uma revisão anterior sobre um esquema mais novo sem verificar compatibilidade.
- [ ] **Scheduler:** se a revisão anterior não reconcilia a agenda ou o job está em `UPDATE_FAILED`, seguir a seção 0.5.1 e manter o job pausado até publicar uma revisão compatível.
- [ ] **Confirmar:** repetir os dois smokes na fase correspondente (`production` ou `bootstrap`), conferir login e, com a agenda ativa, a próxima execução do Scheduler. Só então liberar novas promoções e reativar `DEPLOY_AUTOMATIC`.

## 1. Autenticação (Telefone + Senha vs. PIN)
- O sistema utiliza **telefone + senha** (sem fluxo de PIN e sem JWT); a identidade do admin vem do seed/setup inicial.
- O cookie de sessão (`fa_auth`) é `HttpOnly`, sem renovação deslizante (`SlidingExpiration = false`), com `SecurePolicy = Always` automático em `Production`.
- `SameSite` é `Lax`. O frontend chama a API pelo rewrite do Next.js (`/api/*` → Cloud Run, em `next.config.ts`), no mesmo domínio da Vercel; por isso não há CORS nem `SameSite=None`. Chamada direta do navegador ao Cloud Run não é usada.
- O Data Protection usa o banco compartilhado (`DataProtectionKeys`) com `SetApplicationName("FutebolAtemporal")`. Em Production, as chaves persistidas são criptografadas por certificado X.509 PFX carregado em memória; falta, corrupção, senha errada ou certificado inválido interrompe a inicialização antes de aceitar tráfego. Não há fallback para key ring efêmero ou XML em texto claro.
- O PFX e sua senha são secretos. Armazene-os no Google Secret Manager, juntos num JSON (`SECRET_PFX_BUNDLE`) ou em dois segredos, e injete-os como variáveis do Cloud Run; nunca versione, imprima em logs ou coloque seus valores em comandos/documentos compartilhados.

## 2. Data Protection compartilhado (Cloud Run + Neon)

### Configuração do serviço API

Configure todas as instâncias/revisões com o mesmo key ring, nome de aplicação, certificado ativo e certificados anteriores:

| Variável de ambiente | Uso |
| --- | --- |
| `DataProtection__CertificateJson` | Certificado ativo e senha num segredo só: `{"certificateBase64":"...","password":"..."}`. Tem precedência sobre as duas variáveis abaixo; JSON inválido impede a inicialização, sem mostrar o conteúdo. |
| `DataProtection__CertificateBase64` | Obrigatória em Production sem o JSON acima: conteúdo Base64 do PFX que contém certificado + chave privada RSA. É o certificado ativo que criptografa novas chaves. |
| `DataProtection__CertificatePassword` | Senha do PFX, se ele foi exportado com senha; mantenha como secret separado. |
| `DataProtection__PreviousCertificates__0__CertificateBase64` | Certificado PFX anterior para descriptografar chaves já gravadas. Adicione índices `1`, `2` etc. ao acumular rotações. |
| `DataProtection__PreviousCertificates__0__Password` | Senha do PFX anterior, quando aplicável. |

Use certificados com validade atual para o ativo e mantenha a chave privada em todos os certificados anteriores. O código usa `X509CertificateLoader` com `EphemeralKeySet`, portanto a chave privada não precisa ser gravada no filesystem/container. Em Development, a ausência do certificado é permitida; as chaves continuam no banco de desenvolvimento, mas não ficam criptografadas em repouso. O comando `--migrate-only` também não exige certificado porque não serve tráfego nem emite cookies.

### Criar e provisionar sem expor o valor

Gere o certificado fora do repositório e proteja localmente os arquivos temporários. Exemplo conceitual com OpenSSL (a senha deve vir de um gerenciador seguro, nunca de literal na linha de comando):

```bash
openssl req -x509 -newkey rsa:3072 -sha256 -days 3650 \
  -keyout dp-private.key -out dp-public.crt -subj "/CN=Futebol Atemporal Data Protection" \
  -passout file:/caminho/seguro/key-password.txt
openssl pkcs12 -export -out dp-current.pfx -inkey dp-private.key -in dp-public.crt \
  -passin file:/caminho/seguro/key-password.txt -passout file:/caminho/seguro/pfx-password.txt
openssl base64 -A -in dp-current.pfx -out dp-current.pfx.b64
gcloud secrets create futebol-atemporal-dp-current-pfx-b64 --data-file=dp-current.pfx.b64
gcloud secrets create futebol-atemporal-dp-current-pfx-password --data-file=/caminho/seguro/pfx-password.txt
```

O exemplo cria o segredo e não vincula acesso do serviço. Lucas/operador ainda deve conceder à service account do Cloud Run apenas `Secret Manager Secret Accessor` nos segredos necessários e mapear as referências de versão para as variáveis acima. Não passe valores de segredo como argumento `--set-env-vars`; use referências `--set-secrets`/Secret Manager. Remova com segurança os artefatos privados locais depois de conferir que o backup protegido foi feito.

### Juntar certificado e senha num segredo

Para liberar uma versão grátis sem trocar o certificado, monte o JSON com os dois valores atuais direto de um comando para o outro, sem imprimir nem gravar em arquivo:

1. Crie o segredo novo (`gcloud secrets create ... --data-file=-`) e dê acesso à service account do runtime.
2. Defina `SECRET_PFX_BUNDLE` no GitHub e publique. O certificado é o mesmo, então ninguém precisa entrar de novo.
3. Confirme o login em produção e só então destrua as versões dos dois segredos antigos. Depois disso, as revisões anteriores não sobem mais: um rollback precisa usar uma revisão que já leia o JSON.

### Backup, rotação e perda

- Faça backup criptografado e controlado do PFX ativo, da senha e de cada PFX anterior; teste a recuperação em ambiente descartável. O banco contém chaves Data Protection criptografadas pelo PFX, não substitui o backup do certificado.
- Para rotação sem indisponibilidade: crie PFX novo; publique-o como `CertificateBase64` ativo e o antigo como `PreviousCertificates:0` em Secret Manager; atualize todas as instâncias/revisões juntas; confirme que todas leem o mesmo key ring e conseguem validar cookies antigos. Em novas chaves, o certificado ativo passa a criptografar; as anteriores servem apenas à leitura.
- Não remova certificados antigos por prazo fixo: XMLs antigos permanecem no key ring compartilhado e não há tarefa de recriptografia/limpeza implementada. Mantenha os certificados anteriores enquanto houver chave persistida que dependa deles; remoção exige inventário e plano de retenção/teste explícito.
- Perder o certificado privado ou sua senha torna ilegíveis as chaves do key ring criptografadas por ele. Cookies `fa_auth` e quaisquer outros payloads Data Protection correspondentes não poderão ser descriptografados; restaure o backup ou os usuários precisarão entrar novamente. O banco de negócio não é apagado.
- Rotacionar sem incluir os certificados anteriores torna ilegíveis os payloads criados sob as chaves protegidas pelos certificados removidos. Uma alteração incompleta entre réplicas também causa falhas intermitentes de autenticação; mantenha configuração consistente.

### Migrations da tabela de chaves

A tabela `DataProtectionKeys` é criada por migration EF em ambos os provedores e compartilha `AppDbContext`:

- SQLite: `20261128123402_AddDataProtectionKeys` em `Persistence/Migrations/`.
- PostgreSQL: `20261128123429_AddDataProtectionKeys` em `Persistence/PostgresMigrations/`.

Inclua essas migrations na execução pré-deploy já documentada. Para Neon, execute o Cloud Run Job com a mesma imagem e `--migrate-only`, usando Neon **Direct URL**, sem pooler. Não rode `dotnet ef database update` diretamente: o contexto PostgreSQL da aplicação não está configurado para criação pelo EF CLI. O Job executa as migrations pelo pipeline suportado da aplicação.

O serviço Cloud Run usa `ConnectionStrings__Default` com Neon pooled e `Database__InitializeOnStartup=false`. A API não aplica migrations automaticamente em produção. SQLite continua usando migration própria para testes/dev.

## 3. Variáveis de Ambiente Obrigatórias (Production)

### API (Cloud Run)

- `ASPNETCORE_ENVIRONMENT=Production`
- `PORT=8080` (injetado pelo Cloud Run)
- `Database__UseSqlite=false`
- `Database__InitializeOnStartup=false` (padrão em `Production`; migrações rodam via Job explícito)
- `ConnectionStrings__Default=<referência ao secret do Neon PostgreSQL com sslmode=require>` *(serviço web/API usa **Neon Pooled**; Job de migração usa **Neon Direct**, sem pooler)*
- `Seed__AdminPhone=<telefone do admin>` (obrigatório em `Production`; falha na inicialização se ausente, sem fallback; chega pelo secret `SEED_ADMIN_PHONE` do GitHub Actions)
- `DataProtection__CertificateJson=<referência ao JSON com certificado e senha>` ou, na forma antiga, `DataProtection__CertificateBase64` e `DataProtection__CertificatePassword` (o serviço API falha cedo em `Production` se faltar ou for inválido)
- `Seed__AdminSetupCode=<referência ao secret temporário com 20+ caracteres>` *(secret no Cloud Run apenas na fase `bootstrap`; `--migrate-only` não define senha)*
- `RegistrationSchedule__TriggerSecret=<referência ao secret do cabeçalho do Scheduler>` *(comum às três fases; sem ele o POST interno responde `404`)*
- `RegistrationSchedule__WorkerEnabled=false` (o ciclo agendado roda no POST do Scheduler, não no worker local)
- `RegistrationSchedule__Scheduler__ProjectId`, `RegistrationSchedule__Scheduler__Location` e `RegistrationSchedule__Scheduler__JobName` (identificadores públicos do job; o deploy os define quando `CLOUD_SCHEDULER_JOB` está configurado)
- `WebPush__Mode=Live` com o par VAPID configurado, ou `WebPush__Mode=Disabled` explícito sem o par (o deploy define nos dois casos)
- `WebPush__PublicKey=<valor da variável comum WEBPUSH_PUBLIC_KEY>` e `WebPush__PrivateKey=<referência à chave privada VAPID>` (somente com o par completo; metade é erro `WEBPUSH_CONFIG_INCOMPLETE`)
- `WebPush__Subject=<valor da variável comum WEBPUSH_SUBJECT>` (somente com o par; `mailto:` operacional sem `.local` ou `https://` válido, sem vírgula nem espaço; ausente é `WEBPUSH_SUBJECT_MISSING`, inválido é `WEBPUSH_SUBJECT_INVALID`)
- `MercadoPago__CredentialsJson=<referência ao bundle JSON>` (apenas em `production`, quando o Pix couber no custo zero; contém `accessToken` e `webhookSecret`)

`Cors__Origins__0` e `Auth__CookieSameSite` não são definidas: o modo com rewrite usa o mesmo domínio e o padrão `Lax`. Não defina `MercadoPago__AccessToken` nem `MercadoPago__WebhookSecret` ao lado do bundle: o bundle é a fonte autoritativa e os bindings legados só existem para ambientes antigos.

### Segredos no Secret Manager (6 versões na franquia)

A matriz completa por fase está na seção 0.3. Os valores sensíveis são somente:

1. `ConnectionStrings__Default` do serviço (Neon **Pooled**)
2. `ConnectionStrings__Default` do Job de migração (Neon **Direct**)
3. `DataProtection__CertificateJson` (certificado e senha; na forma antiga são dois segredos)
4. `RegistrationSchedule__TriggerSecret`
5. `Seed__AdminSetupCode`: temporário. Depois de configurar a senha do admin, remova a variável do serviço e **destrua a versão** do segredo.
6. `MercadoPago__CredentialsJson`: opcional, só em `production`; o JSON tem `accessToken` e `webhookSecret`.
7. `WebPush__PrivateKey`: opcional, só com o par; chave privada VAPID, nunca no Job de migração.

O código de setup e o Mercado Pago nunca estão ativos juntos, então a instalação completa usa 6: cinco no serviço e a Direct no Job. Valores não sensíveis (`ASPNETCORE_ENVIRONMENT`, `Database__*`, `Seed__AdminPhone`, identificadores do Scheduler, `WebPush__PublicKey` e `WebPush__Subject` quando houver par) vão como variáveis comuns. Mantenha uma única versão ativa por segredo: ao trocar um valor, destrua a versão anterior. Na rotação do certificado (seção 2), os segredos do certificado anterior passam da cota por alguns centavos por mês enquanto forem necessários.

### Frontend (Vercel)

- `API_ORIGIN=<URL HTTPS do Cloud Run, sem barra final>` — usada pelo rewrite em `next.config.ts`, apenas no escopo **Production**.
- `NEXT_PUBLIC_API_URL=` — deixar **vazia ou ausente** no modo same-origin com rewrite. A base vazia é o que faz o browser chamar `/api/*` no mesmo domínio.
- `VERCEL_PRODUCTION_URL` é uma **Variable do GitHub Actions**, não uma variável da Vercel: deve apontar para a URL estável de produção, nunca para um preview.

Detalhes de Root Directory, previews e verificação do rewrite estão na seção 0.2.

## 4. Plano de Migrações e Webhook

- **Migrações (Neon):** execute um Cloud Run Job antes do tráfego da nova revisão usando a mesma imagem:
  ```bash
  dotnet FutebolAtemporal.Api.dll --migrate-only
  ```
  Requer `ConnectionStrings__Default` (**Neon Direct**, não pooler), `Database__UseSqlite=false` e `Seed__AdminPhone`. Não define senha do admin (usar `Seed__AdminSetupCode` no serviço apenas na fase `bootstrap`). O workflow já faz isso com `gcloud run jobs execute ... --wait` antes de criar ou promover a revisão.
- **Webhook (Mercado Pago):** configure a URL pública do serviço Cloud Run no painel do Mercado Pago, em modo produção: `https://<serviço-cloud-run>/api/webhooks/mercadopago`. O segredo do webhook vem do campo `webhookSecret` do bundle `MercadoPago__CredentialsJson`; não crie uma variável separada. A URL do webhook não passa pela Vercel.
- **Primeiro deploy em base vazia:** o Job `--migrate-only` cria o esquema no Neon vazio antes de qualquer tráfego. O serviço sobe com `Database__InitializeOnStartup=false`; `GET /health/ready` confirma o banco. O admin é criado pelo `/configuracao-inicial` com o `Seed__AdminSetupCode` temporário e o telefone de `Seed__AdminPhone`.

## 5. Escolhas, Custos e Acessos Pendentes

1. **Custos e Plano**: a meta é custo zero seguindo a seção 0; o free tier não é garantia contratual, por isso o orçamento com alerta é obrigatório. O plano **Vercel Hobby é para uso pessoal não comercial**: uma pelada que só divide custos entre os jogadores se enquadra; se o app virar negócio, migre para um plano pago ou outro host.
2. **Acessos/Credenciais**: projeto GCP (Cloud Run + Artifact Registry + Secret Manager + Cloud Scheduler), conta de faturamento com orçamento e alerta, banco Neon, projeto Vercel e credenciais de produção do Mercado Pago. Nenhum recurso, segredo ou deploy real foi criado nesta preparação.
3. **Cookie/Roteamento**: decidido: rewrite do Next.js (`/api/*` → Cloud Run, `SameSite=Lax`), com `API_ORIGIN` só em Production e `NEXT_PUBLIC_API_URL` vazio. Detalhes na seção 0.2.
4. **Smoke de Container Local**: iniciar o Docker Desktop localmente para validar `docker build` e `GET /health` antes do primeiro deploy.
5. **Data Protection**: criar, guardar e conceder acesso à service account aos segredos do certificado/PFX e senha; manter backup e inventário das versões antigas.
6. **Abertura de inscrições no horário (resolvido)**: o POST interno `/internal/registration-openings/run`, protegido por `X-Registration-Schedule-Secret`, executa o ciclo dentro da requisição e o Scheduler acompanha a agenda salva no app. A recuperação de job pausado ou em `UPDATE_FAILED` está na seção 0.5.1; não é mais uma pendência de código.
