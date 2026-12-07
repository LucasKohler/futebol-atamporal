# Guia de Deploy: Vercel + Cloud Run + Neon

## 0. Regra de custo zero (free tier)

O app atende uma pelada entre amigos, sem pico de acesso. A regra é custo **zero**: toda configuração abaixo existe para ficar dentro das cotas grátis. Limites conferidos em dezembro de 2026; confira as páginas de preço antes de subir, porque elas mudam.

### Cloud Run (API)
- **Escala a zero, sempre:** `--min-instances=0`. Nunca use instância mínima ≥ 1.
- **Cobrança por requisição** (padrão): não use `--no-cpu-throttling` (CPU sempre alocada).
- **Teto de instâncias:** `--max-instances=2`, para limitar o custo se algo sair do controle.
- **Por que importa:** a API tem dois loops em segundo plano (`RegistrationScheduleWorker`, a cada 1 min, e `NotificationDispatcher`, a cada 30 s), e ambos consultam o banco. Com uma instância ligada o tempo todo, eles rodam 24 horas por dia: o Cloud Run passa da cota grátis (cerca de 180 mil vCPU-segundos por mês na cobrança por requisição) e o Neon nunca dorme (ver abaixo).
- Cota grátis de referência: 2 milhões de requisições, 180 mil vCPU-segundos e 360 mil GiB-segundos por mês, por conta de faturamento. A primeira requisição depois de um tempo parado espera o .NET subir (alguns segundos); isso é aceito.

### Região
API e banco na mesma região, porque cada requisição faz várias consultas. Padrão: Cloud Run em `us-east1` e Neon em `aws-us-east-1` (a cota grátis do Cloud Run vale com certeza nas regiões de nível 1; latência de cerca de 130 ms até o Brasil). Para usar São Paulo (`southamerica-east1` + Neon `aws-sa-east-1`), confirme antes na tabela de preços do Cloud Run se a cota grátis dessa região atende.

### Neon (banco)
- Plano Free: 100 CU-horas de computação por projeto por mês, 1 GB de armazenamento e 5 GB de transferência. O banco suspende depois de 5 minutos sem uso.
- Ao estourar a cota, o Neon **suspende o banco até o mês seguinte** (o app sai do ar), sem cobrar. Um banco de 0,25 CU ligado o mês inteiro gasta cerca de 180 CU-horas: por isso a API precisa escalar a zero.
- Não crie ping periódico para "manter acordado": isso reproduz o problema.

### Conta Google Cloud
- O Cloud Run exige conta de faturamento com cartão. Crie um **orçamento de R$ 1 com alerta por e-mail** (Billing → Budgets & alerts). O alerta não bloqueia a cobrança; o bloqueio prático vem do `--max-instances` e da escala a zero.
- **Artifact Registry:** cota grátis de 0,5 GB; cada imagem da API tem por volta de 150 MB. Configure uma política de limpeza que mantenha só as 2 versões mais recentes.
- **Secret Manager:** a cota grátis cobre 6 versões ativas de segredo; cada versão a mais custa centavos por mês. Ver a lista na seção 3.
- **Cloud Scheduler:** 3 jobs grátis por conta de faturamento (usado na abertura de inscrições, abaixo).

### Abertura de inscrições com a API dormindo
Com escala a zero, o `RegistrationScheduleWorker` só roda quando há uma instância ativa. Se ninguém abrir o app, a partida da semana é criada e o aviso "lista abriu" sai só no primeiro acesso (comportamento já previsto no código; `GET /api/matches/upcoming` também cria a partida).

Para o aviso sair no horário, crie um job no Cloud Scheduler (ou um cron do GitHub Actions) que chame `GET /health/ready` **apenas no horário de abertura** da lista (por exemplo, um disparo por semana). A chamada sobe uma instância, e o worker roda o primeiro ciclo ao iniciar. Como na cobrança por requisição a CPU é reduzida depois da resposta, o ciclo pode não terminar nessa chamada; se o aviso continuar atrasando, a correção é um endpoint protegido que execute o ciclo dentro da requisição (pendência de código, item 6 da seção 5).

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
| deploy | `roles/artifactregistry.writer` | repositório Docker | enviar imagens |
| deploy | `roles/run.developer` | serviço Cloud Run específico, depois de criado | atualizar revisões e tráfego |
| deploy | `roles/run.developer` | Job de migração específico, depois de criado | atualizar e executar o Job |
| deploy | `roles/iam.serviceAccountUser` | service account do runtime | atuar como o runtime na revisão |
| deploy | `roles/iam.serviceAccountUser` | service account do Job | atuar como o Job na migração |
| deploy | `roles/iam.workloadIdentityUser` | própria service account de deploy, por `principalSet` do `repository_id` | autenticar por WIF |
| runtime | papel customizado `<scheduler-role>` | projeto | `cloudscheduler.jobs.get/update/pause/resume` |
| runtime | `roles/secretmanager.secretAccessor` | segredos Pooled, PFX, senha do PFX, gatilho do Scheduler e `AdminSetupCode`; Mercado Pago quando configurado | ler só os segredos do serviço |
| Job | `roles/secretmanager.secretAccessor` | segredo Direct | ler só a conexão de migração |

Os bindings `secretAccessor` do runtime e do Job são aplicados antes de o serviço existir. O CI não recebe `roles/run.developer` no projeto: o papel é concedido no serviço e no Job individualmente, somente depois que o provisionamento os cria ou reconcilia. A identidade de deploy escreve apenas no repositório de imagens, atua nas duas contas de runtime e não lê segredos.

O papel customizado do Scheduler tem exatamente quatro permissões: `cloudscheduler.jobs.get`, `cloudscheduler.jobs.update`, `cloudscheduler.jobs.pause` e `cloudscheduler.jobs.resume`. A criação e a exclusão ficam com o operador. A permissão get permite ler a definição do job. O app solicita somente os campos necessários à reconciliação. O Job não recebe o papel do Scheduler nem a conexão Pooled; o runtime não recebe a conexão Direct nem escrita no Artifact Registry.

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

`--secret-mercadopago <segredo>:<versão>` é opcional e, quando presente, entra apenas no serviço. Durante o setup, a referência versionada pode não existir: use `--secret-mercadopago-resource <segredo>` para conceder `secretAccessor` do runtime ao recurso reservado **pelo nome**, sem versão e sem ler valores; o serviço não recebe essa variável até a fase `production`. `--help` lista a interface e não chama o `gcloud`. A reexecução com os mesmos parâmetros é idempotente: não recria o que existe, preserva imagem ativa, tráfego, cron, estado e cabeçalho do Scheduler, e reaplica apenas os limites service-level do Cloud Run e a política de duas versões. A primeira execução cria o Scheduler habilitado com um cron placeholder e o pausa em seguida; configure `X-Registration-Schedule-Secret` manualmente no Console antes de habilitar a agenda.

### Saídas seguras e validação

A saída de verificação mostra apenas projeto, região, nomes dos recursos, estado do Scheduler, resumo do IAM e a URL pública do serviço. Ela não contém valores de segredo, o cabeçalho do Scheduler nem a definição completa do job: as leituras usam `--format=value(...)` com campos mínimos. Para conferir sem expor conteúdo, use listagens de metadados, como `gcloud secrets versions list <nome> --format='value(name,state)'`; nunca `gcloud secrets versions access`.

O validador offline é `bash infra/tests/provision-deploy.contract.test.sh`. Ele usa um `gcloud` simulado, não acessa rede, credenciais ou valores reais, e cobre a interface, os recursos, a reexecução, a distinção entre ausente e acesso negado, a matriz de IAM, as claims autorizadas/recusadas do WIF e a ausência de dados sensíveis na saída.

Referências oficiais: [WIF para pipelines de deploy](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines), [controle de acesso do Cloud Scheduler](https://docs.cloud.google.com/scheduler/docs/access-control) e [IAM de recursos do Cloud Run](https://cloud.google.com/run/docs/securing/managing-access).

## 0.2 Verificação pós-deploy e rollback

O workflow `.github/workflows/deploy-api.yml` promove o digest já migrado e só conclui com os dois smokes de prontidão verdes. Cada smoke chama `GET /health/ready` e aceita apenas HTTP 200 com corpo começando em `Healthy`; o endpoint usa o check de banco do `Program.cs`, então `GET /health` (que só devolve `{"status":"ok"}`) não serve de aceite.

| Comando | Variável de destino | Sucesso | Marcador de falha |
| --- | --- | --- | --- |
| `bash infra/deploy-api.sh smoke cloud-run` | `CLOUD_RUN_URL` | 200 + `Healthy` no Cloud Run | `CLOUD_RUN_SMOKE_FAILED` |
| `bash infra/deploy-api.sh smoke vercel` | `VERCEL_PRODUCTION_URL` | 200 + `Healthy` pelo rewrite da Vercel | `VERCEL_SMOKE_FAILED` |

- **Cold start:** com `--min-instances=0`, as primeiras chamadas podem responder `503` enquanto a instância sobe. O smoke repete com `SMOKE_RETRIES` e `SMOKE_DELAY_SECONDS` (padrão 5 s; o workflow passa 5 tentativas quando a variável não está definida, e o script usa 6 na Vercel quando chamado direto). O tempo total é limitado por `SMOKE_TOTAL_TIMEOUT_SECONDS` (padrão 120 s, entre 30 e 600), então retentativas e cold start nunca viram espera aberta. `503` até o fim das tentativas é prontidão não confirmada; aumente as tentativas só se o log mostrar a instância subindo.
- **Erro de prontidão:** `500`, `503` persistente ou `200` com corpo `Unhealthy`/vazio indicam banco ou inicialização. O resumo do run identifica o destino; confira no Cloud Run os logs da revisão, a referência Pooled e a saúde do Neon antes de agir.
- **Erro do rewrite (pode aparecer só depois da promoção):** o smoke da Vercel nunca usa a URL do Cloud Run. Um `500` com `NEXT_REWRITE_FAILED` no HTML, `404` ou uma página do Next no lugar de `Healthy` significa que `/health/ready` não chegou à API, mesmo com o Cloud Run saudável. Confira `API_ORIGIN` (HTTPS, sem barra final), o rewrite de `next.config.ts` e se o deploy de produção da Vercel é o da `main`; variável alterada exige novo build. Se a API está saudável e só o caminho público quebrou, o rollback de web (item 2) promove o deploy anterior antes de qualquer mudança no Cloud Run.
- **Resumo:** `bash infra/deploy-api.sh summary` roda com `if: always()` no workflow e não falha o passo, mesmo quando a publicação falha. Publica no Summary do run o commit, a revisão anterior, a revisão candidata, o digest e o resultado de cada destino; não imprime segredos, telefone nem referências de versão. Com qualquer destino diferente de `success`, o texto marca **Publicação incompleta**; o portão final do workflow reprova o run. O smoke do Cloud Run falha o run diretamente; o da Vercel é isolado (`continue-on-error`) para o resumo mostrar o rewrite sem esconder a falha.
- **Configuração operacional:** `SEED_ADMIN_PHONE` fica em **GitHub → Settings → Secrets and variables → Actions → Secrets** (mascarado nos logs) e chega ao deploy como `Seed__AdminPhone`. Não crie versão desse número no Secret Manager, para não consumir a cota de seis versões; o valor não aparece no resumo.

### Rollback

Ordem: parar novas promoções, escolher uma revisão anterior compatível com o esquema já migrado e com referências de segredo válidas e só então mexer no tráfego.

1. **Tráfego da API:** no Cloud Run, **Revisões → Gerenciar tráfego**, 100% para a revisão anterior registrada no resumo. Equivalente: `gcloud run services update-traffic <serviço> --region us-east1 --to-revisions=<revisão-anterior>=100`. Não apague a candidata antes de decidir: ela é o diagnóstico.
2. **Web:** na Vercel, **Deployments**, promover o último deploy saudável de produção. Se `API_ORIGIN` estava errada, corrigir a variável e redeployar, porque a variável só vale em builds novos. Confirmar o rewrite pelo smoke da Vercel.
3. **Configurações:** voltar as referências de `--set-secrets` e as variáveis comuns da revisão anterior, respeitando a matriz da seção 3. Não reutilize referências de versões destruídas (por exemplo, o código de setup). Se a revisão anterior não executa a agenda agendada ou o Scheduler está em `UPDATE_FAILED`, mantenha o job pausado até publicar uma revisão compatível.
4. **Dados:** rollback de imagem não desfaz migração. Migrações aditivas em geral são compatíveis com a revisão anterior; migração destrutiva ou incidente de esquema/dados exige procedimento manual validado (backup/restauração do Neon) antes de reabrir tráfego, preservando o banco para diagnóstico. Não rode `--migrate-only` de uma revisão anterior sobre um esquema mais novo sem verificar compatibilidade.
5. **Confirmação:** repetir os dois smokes na fase correspondente (`production` ou `bootstrap`), conferir login e, com a agenda ativa, a próxima execução do Scheduler. Só então liberar novas promoções.

## 1. Autenticação (Telefone + Senha vs. PIN)
- O sistema utiliza **telefone + senha** (sem fluxo de PIN e sem JWT); a identidade do admin vem do seed/setup inicial.
- O cookie de sessão (`fa_auth`) é `HttpOnly`, sem renovação deslizante (`SlidingExpiration = false`), com `SecurePolicy = Always` automático em `Production`.
- `SameSite` é `Lax`. O frontend chama a API pelo rewrite do Next.js (`/api/*` → Cloud Run, em `next.config.ts`), no mesmo domínio da Vercel; por isso não há CORS nem `SameSite=None`. Chamada direta do navegador ao Cloud Run não é usada.
- O Data Protection usa o banco compartilhado (`DataProtectionKeys`) com `SetApplicationName("FutebolAtemporal")`. Em Production, as chaves persistidas são criptografadas por certificado X.509 PFX carregado em memória; falta, corrupção, senha errada ou certificado inválido interrompe a inicialização antes de aceitar tráfego. Não há fallback para key ring efêmero ou XML em texto claro.
- O PFX e sua senha são secretos distintos. Armazene-os no Google Secret Manager e injete-os como variáveis do Cloud Run; nunca versione, imprima em logs ou coloque seus valores em comandos/documentos compartilhados.

## 2. Data Protection compartilhado (Cloud Run + Neon)

### Configuração do serviço API

Configure todas as instâncias/revisões com o mesmo key ring, nome de aplicação, certificado ativo e certificados anteriores:

| Variável de ambiente | Uso |
| --- | --- |
| `DataProtection__CertificateBase64` | Obrigatória em Production: conteúdo Base64 do PFX que contém certificado + chave privada RSA. É o certificado ativo que criptografa novas chaves. |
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
- `ConnectionStrings__Default=<string de conexão Neon PostgreSQL com sslmode=require>` *(serviço web/API usa **Neon Pooled**; Job de migração usa **Neon Direct**, sem pooler)*
- `Seed__AdminPhone=<telefone do admin>` (obrigatório em `Production`; falha na inicialização se ausente, sem fallback)
- `DataProtection__CertificateBase64=<referência a secret do PFX em Base64>` (obrigatório para o serviço API em `Production`; a aplicação falha cedo se ausente/inválido)
- `DataProtection__CertificatePassword=<referência a secret da senha do PFX>` (quando o PFX exigir senha)
- `Seed__AdminSetupCode=<segredo com 20+ caracteres>` *(secret no Cloud Run para configuração única da senha do admin; `--migrate-only` não define senha)*
- `MercadoPago__AccessToken=<token de produção>`
- `MercadoPago__WebhookSecret=<segredo do webhook>`

`Cors__Origins__0` e `Auth__CookieSameSite` não são definidas: o modo com rewrite usa o mesmo domínio e o padrão `Lax`.

### Segredos no Secret Manager (cota grátis: 6 versões ativas)
Vão para o Secret Manager, referenciados com `--set-secrets`, só os valores sensíveis:

1. `ConnectionStrings__Default` do serviço (Neon **Pooled**)
2. `ConnectionStrings__Default` do Job de migração (Neon **Direct**)
3. `DataProtection__CertificateBase64`
4. `DataProtection__CertificatePassword`
5. `MercadoPago__AccessToken`
6. `MercadoPago__WebhookSecret`
7. `Seed__AdminSetupCode`: temporário. Depois de configurar a senha do admin, remova a variável do serviço e **destrua a versão** do segredo, voltando a 6.

Valores não sensíveis (`ASPNETCORE_ENVIRONMENT`, `Database__*`, `Seed__AdminPhone`) vão como variáveis comuns. Mantenha uma única versão ativa por segredo: ao trocar um valor, destrua a versão anterior. Na rotação do certificado (seção 2), os segredos do certificado anterior passam da cota por alguns centavos por mês enquanto forem necessários.

### Frontend (Vercel)
- `API_ORIGIN=<URL do Cloud Run>` (usada pelo rewrite em `next.config.ts`)
- `NEXT_PUBLIC_API_URL=` (deixar vazio no modo same-origin com rewrite)

## 4. Plano de Migrações e Webhook
- **Migrações (Neon)**: Executar um Cloud Run Job antes do tráfego da nova revisão usando a mesma imagem:
  ```bash
  dotnet FutebolAtemporal.Api.dll --migrate-only
  ```
  Requer `ConnectionStrings__Default` (**Neon Direct**, não pooler), `Database__UseSqlite=false` e `Seed__AdminPhone`. Não define senha do admin (usar `Seed__AdminSetupCode` no serviço).
- **Webhook (Mercado Pago)**: Configurar a URL pública do serviço Cloud Run no painel do Mercado Pago com `MercadoPago__WebhookSecret` definido no ambiente.

## 5. Escolhas, Custos e Acessos Pendentes
1. **Custos e Plano**: a meta é custo zero seguindo a seção 0; o free tier não é garantia contratual, por isso o orçamento com alerta é obrigatório. O plano **Vercel Hobby é para uso pessoal não comercial**: uma pelada que só divide custos entre os jogadores se enquadra; se o app virar negócio, migre para um plano pago ou outro host.
2. **Acessos/Credenciais**: Projeto GCP (Cloud Run + Artifact Registry + Secret Manager + Cloud Scheduler), conta de faturamento com orçamento e alerta, banco Neon, projeto Vercel e credenciais de produção do Mercado Pago.
3. **Cookie/Roteamento**: decidido: rewrite do Next.js (`/api/*` → Cloud Run, `SameSite=Lax`).
4. **Smoke de Container Local**: Iniciar o Docker Desktop localmente para validar `docker build` e `GET /health`.
5. **Data Protection**: criar, guardar e conceder acesso à service account aos segredos do certificado/PFX e senha; manter backup e inventário das versões antigas. Nenhum recurso ou segredo foi criado nesta preparação.
6. **Abertura de inscrições no horário (código)**: se o job agendado da seção 0 não bastar para o aviso sair no horário, criar um endpoint protegido por segredo que execute o ciclo do `RegistrationScheduleWorker` dentro da requisição e apontar o job para ele.
