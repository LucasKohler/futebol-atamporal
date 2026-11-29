# Testing — Futebol Atemporal

## Estratégia

Priorizar risco: regras de domínio e fluxos críticos antes de cobertura cosmética.

| Camada | Ferramenta (inicial) | Foco |
|--------|----------------------|------|
| Domain unit | xUnit | Prioridade, fila, sorteio, rankings |
| API integration | xUnit + WebApplicationFactory + Testcontainers/PostgreSQL | Auth, inscrição concorrente, fechamento |
| Frontend unit/component | Vitest + Testing Library | Componentes críticos |
| E2E | Playwright | Jornada principal em navegador; API isolada por mocks |

## E2E local

Em `apps/web`, instale as dependências e o browser Chromium uma vez; depois rode a suíte:

```bash
npm ci
npx playwright install chromium
npm run test:e2e
```

`playwright.config.ts` inicia `next dev` em `127.0.0.1:3000`. Para apontar para um servidor já iniciado, defina `E2E_BASE_URL`; em CI, defina também `CI=true` para bloquear `test.only`, habilitar tentativas e limitar workers.

A spec `e2e/jornada-principal.spec.ts` usa seed sintético em memória e intercepta as APIs: submete o login, entra na fila numa partida cheia e abre o inbox para verificar um aviso de promoção. Isso valida renderização e integração do browser com os contratos HTTP simulados, não o backend, banco, regra transacional de fila nem serviço de envio. O inbox simulado não exercita `PushManager`, entrega via Service Worker ou provedor Web Push. Nenhum pipeline CI existe neste repositório no momento; a configuração é compatível com runner CI quando acionada por pipeline futuro.

## Fase 1 (smoke)

- API sobe e `/health` retorna Healthy
- Registro (celular+nome) / login (só celular) / `me` com cookie
- Build Next.js e lint

## Prioridade de testes (fases seguintes)

1. Capacidade e última vaga concorrente
2. Ordenação/promoção da fila
3. Prioridade mensalista + prazo
4. Pagamento e elegibilidade
5. Sorteio seeded / persistência
6. Fechamento de partida e agregados
7. Isolamento entre grupos
8. Autorização admin vs jogador

## Comandos

```bash
dotnet test apps/api/FutebolAtemporal.slnx
cd apps/web && npm test && npm run lint && npm run build
```
