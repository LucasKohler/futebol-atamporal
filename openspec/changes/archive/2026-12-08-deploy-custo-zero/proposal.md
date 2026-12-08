Orquestrador: Codex · Revisor: Gemini

# Proposal

## Why

O Futebol Atemporal precisa publicar API, web e banco nas franquias gratuitas, com uma sequência de deploy reproduzível. A abertura de inscrições também precisa funcionar quando a API está em escala zero e sem alguém abrir o app.

## What Changes

- Publicar o Next.js na Vercel Hobby e a API .NET no Cloud Run em `us-east1`, com PostgreSQL Neon Free em `aws-us-east-1`.
- Expor um POST interno protegido por segredo que conclui o ciclo de aberturas durante a requisição. O Scheduler acompanha as janelas de mensalistas e avulsos configuradas no app, no fuso do grupo.
- Criar workflow de deploy da API na `main` para mudanças em `apps/api/**` e disparo manual. Autenticar via WIF, publicar imagem no Artifact Registry, aplicar migrações por Cloud Run Job com Neon Direct e só então colocar a revisão em tráfego. Validar `GET /health/ready` no Cloud Run e pelo rewrite da Vercel.
- Provisionar recursos por script idempotente operado por Lucas. Manter duas versões recentes de imagem, seis versões ativas de segredos no máximo e o serviço com cobrança por requisição, mínimo zero e máximo dois.
- Atualizar o guia com a integração Git da Vercel, o primeiro deploy, as tarefas manuais e o rollback de aplicação, configuração e banco.

## Capabilities

### New Capabilities

- `production-deployment` — Publicação reproduzível, verificações e recuperação da instalação de produção nas franquias gratuitas.

### Modified Capabilities

- `registration-openings` — O aviso passa a ser acionado pela agenda salva mesmo com a API em escala zero.

## Impact

- API em `apps/api/`, automação em `.github/workflows/`, provisionamento em `infra/` e guia em `docs/DEPLOY_VERCEL_CLOUDRUN_NEON.md`. O rewrite existente em `apps/web/next.config.ts` já cobre a API e a prontidão.
- Lucas opera contas, orçamento, console, segredos, Vercel, Mercado Pago e configuração inicial do admin. A identidade federada do CI executa o deploy programado após o provisionamento.
- Fora do escopo estão alterações de tela, troca de provedores, contratação de recursos pagos, testes de carga e domínio próprio.
