# production-deployment Specification

## Purpose

Define como publicar, verificar e recuperar o Futebol Atemporal em produção dentro das franquias gratuitas dos provedores.

## Requirements

### Requirement: Deploy federado da API
O deploy da API SHALL rodar no GitHub Actions em push na `main` com mudança em `apps/api/**` ou por disparo manual na `main`. A identidade de deploy MUST usar WIF restrita ao repositório e ao workflow de produção. O pipeline SHALL publicar a imagem no Artifact Registry e implantar pelo digest.

#### Scenario: Disparo autorizado
- **WHEN** um push na `main` muda a API ou Lucas dispara o workflow na `main`
- **THEN** o fluxo pode publicar usando credenciais temporárias federadas e fixa o digest para toda a execução

#### Scenario: Ref ou workflow fora da política
- **WHEN** uma execução de outra ref, repositório ou workflow tenta usar a identidade de deploy
- **THEN** a federação recusa o token

### Requirement: Migrações antes do tráfego
O Cloud Run Job SHALL executar `--migrate-only` com o mesmo digest da revisão e a conexão Neon Direct. O serviço SHALL usar Neon Pooled e inicialização de banco desativada. O workflow MUST aguardar a conclusão do Job antes de transferir tráfego à revisão.

#### Scenario: Job bem-sucedido
- **WHEN** a execução de migração termina com sucesso
- **THEN** o workflow pode promover o digest migrado

#### Scenario: Job falha
- **WHEN** o Job falha ou extrapola seu prazo
- **THEN** o workflow falha e mantém o destino atual do tráfego

### Requirement: Controles da franquia gratuita
O Cloud Run em `us-east1` SHALL ter cobrança por requisição, mínimo zero e máximo dois por revisão e por serviço. O Neon em `aws-us-east-1` SHALL usar o plano Free, a Vercel SHALL usar Hobby e o Artifact Registry SHALL manter uma política de retenção das duas versões recentes. O Scheduler SHALL usar um job HTTP para as aberturas, acionado apenas por horários de abertura e tentativas limitadas, e MAY usar um segundo job que chama somente `GET /health` para manter a API acordada. Sem aviso pendente, a API MUST NOT consultar o banco em intervalo menor que uma hora, para o Neon poder suspender.

#### Scenario: Configuração reconciliada duas vezes
- **WHEN** Lucas repete o provisionamento com os mesmos parâmetros públicos
- **THEN** existe um único conjunto de recursos, os parâmetros de custo são aplicados e a imagem ativa, o estado do Scheduler e seu cabeçalho continuam válidos

#### Scenario: API acordada com o banco dormindo
- **WHEN** o job de aquecimento chama `GET /health` e não há aviso pendente
- **THEN** a API responde sem consultar o banco, e o Neon pode suspender por inatividade

#### Scenario: Franquia insuficiente para publicar
- **WHEN** a verificação prévia identifica que a imagem excederia a margem disponível do repositório ou que a instalação ultrapassaria as cotas gratuitas
- **THEN** a publicação fica bloqueada até a regularização da franquia

### Requirement: Referências e ciclo de vida dos segredos
Serviço e Job SHALL receber segredos por referências versionadas do Secret Manager com `--set-secrets`. O Job MUST ter acesso apenas à conexão Direct. A instalação SHALL consumir no máximo seis versões ativas em cada fase, incluindo o segredo do Scheduler, e o deploy MUST recusar mais de cinco no serviço. A chave pública VAPID SHALL ir como variável comum. O código de setup MUST ser removido da revisão ativa e destruído após validação do login.

#### Scenario: Passagem do setup inicial para operação
- **WHEN** Lucas confirma o login e o CI publica a revisão sem código de setup
- **THEN** Lucas destrói a versão temporária antes de ativar a versão com as credenciais do Mercado Pago

#### Scenario: Provisionamento sem valores
- **WHEN** o script e o workflow recebem os parâmetros da instalação
- **THEN** eles operam com nomes, versões e identidades, e suas saídas e artefatos omitem valores sensíveis

### Requirement: Publicação da web e prontidão
A integração Git da Vercel SHALL publicar a `main` em produção e gerar previews dos PRs elegíveis ao Hobby. Em produção, o navegador SHALL usar o rewrite same-origin. O workflow MUST exigir sucesso de `GET /health/ready` tanto no serviço Cloud Run como pela URL de produção da Vercel.

#### Scenario: Deploy saudável
- **WHEN** uma revisão foi promovida após a migração
- **THEN** o workflow só conclui com sucesso quando as duas URLs respondem com prontidão

#### Scenario: Rewrite indisponível
- **WHEN** o Cloud Run responde saudável e a verificação pela Vercel falha
- **THEN** o workflow identifica o destino com falha e sinaliza que a publicação está incompleta

### Requirement: Rollback operacional
O procedimento de rollback SHALL identificar uma revisão anterior compatível com o banco já migrado e com as referências de segredo válidas. O rollback do frontend SHALL poder promover uma publicação anterior da Vercel. Alterações de esquema que exijam recuperação de dados MUST seguir um procedimento manual validado antes de voltar o tráfego.

#### Scenario: Rollback após uma migração aditiva
- **WHEN** a revisão anterior lê o esquema atual e continua com credenciais válidas
- **THEN** Lucas pode restaurar o tráfego nessa revisão e verificar a prontidão pelas duas URLs
