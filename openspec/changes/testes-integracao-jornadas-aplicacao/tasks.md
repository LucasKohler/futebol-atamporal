# Tasks

## 1. Contrato de cobertura e ambiente

- [x] 1.1 [codex] Inventariar comportamentos atuais a partir das rotas web, endpoints, testes de API, `openspec/specs/` e `docs/DOMAIN_RULES.md`; criar `apps/web/e2e/integration/coverage.md` com IDs, papéis, estados, variações e teste correspondente. Verificar: cada área da matriz em `design.md` tem linhas rastreadas ou exclusão justificada, e divergências do PRD histórico estão sinalizadas.
- [x] 1.2 [codex] Definir e implementar executor da suíte com Next.js, API real, SQLite temporário, simuladores Pix/push e espera por `/health/ready`; configurar isolamento/limpeza sem `.env` ou credenciais reais. Verificar: dois cenários vazios em execuções consecutivas não compartilham estado e falha de inicialização retorna código não zero.
- [x] 1.3 [codex] Criar fixtures determinísticas de admin, jogadores, grupo e partida por APIs existentes; permitir seed de banco somente para pré-condições sem API e documentar limites. Verificar: recarga/nova sessão lêem os dados persistidos e nenhum fixture escreve o resultado testado.
- [x] 1.4 [codex] Separar projeto/comando Playwright `integration` do teste `jornada-principal.spec.ts` com API simulada e documentar os dois comandos. Verificar: a suíte integrada falha se a API é desligada e não possui interceptação de `/api/*`.

## 2. Acesso, grupo, abertura e inscrição

- [x] 2.1 [opencode] Escrever cenários integrados de cadastro, login, recuperação de acesso do admin, sessão após recarga, logout, bloqueio e autorização por papel/usuário. Verificar: ações na web alteram sessão real; acesso indevido é negado também pela API. REF: `apps/web/e2e/integration/fixtures.ts` (1.3) e `apps/web/e2e/integration/group-profile.spec.ts` (2.2); ALVOS: `apps/web/e2e/integration/access.spec.ts` e `apps/web/e2e/integration/coverage.md` e `apps/web/scripts/run-integration.mjs` (somente para isolar a recuperação do admin); VALIDADOR: `npm --prefix apps/web run test:integration`. Gate 3: revisão do diff inteiro.
- [x] 2.2 [opencode] Implementar cenários de contexto de grupo e perfil. REF: `design.md` (Decisão 3), `docs/DOMAIN_RULES.md` e `apps/api/tests/FutebolAtemporal.Api.Tests/PlayerRatingsApiTests.cs`; ALVOS: `apps/web/e2e/integration/group-profile.spec.ts` e `coverage.md`; VALIDADOR: comando Playwright `integration`, com estado persistido após recarga e isolamento de outro usuário.
- [x] 2.3 [opencode] Escrever cenários de agenda de abertura, `abrir agora`, elegibilidade mensalista/avulso, última vaga e lista fechada. Verificar: web mostra os estados vindos da API e limites/negações são persistidos sem exceder a capacidade. REF: `apps/web/e2e/integration/fixtures.ts` (1.3) e `apps/web/e2e/integration/group-profile.spec.ts` (2.2); ALVOS: `apps/web/e2e/integration/registration.spec.ts` e `apps/web/e2e/integration/coverage.md`; VALIDADOR: `npm --prefix apps/web run test:integration`.
- [x] 2.4 [opencode] Escrever cenários de fila, promoção automática/manual, reordenação e disputa pela vaga. Verificar: posição e confirmados após recarga obedecem limite e ordem, com cobertura dos casos negativos na matriz. REF: `apps/web/e2e/integration/fixtures.ts` (1.3) e `apps/web/e2e/integration/group-profile.spec.ts` (2.2); ALVOS: `apps/web/e2e/integration/waitlist.spec.ts` e `apps/web/e2e/integration/coverage.md`; VALIDADOR: `npm --prefix apps/web run test:integration`.
- [x] 2.5 [opencode] Implementar cenários de Home e navegação nas etapas da semana para jogador/admin. REF: `design.md` (Decisão 3), `openspec/specs/player-home/spec.md` e `openspec/specs/app-navigation/spec.md`; ALVOS: `apps/web/e2e/integration/home-navigation.spec.ts`, `coverage.md` e `apps/web/e2e/integration/fixtures.spec.ts` (somente limpeza da partida criada pelo próprio cenário); VALIDADOR: comando Playwright `integration`, com estados provenientes da API real e links funcionais.

## 3. Sorteio, dia de jogo e histórico

- [x] 3.1 [opencode] Implementar cenário de sorteio de três cores e persistência. REF: `design.md` (Decisão 3), `openspec/specs/team-colors/spec.md` e `apps/api/tests/FutebolAtemporal.Api.Tests/ThreeColorDrawApiTests.cs`; ALVOS: `apps/web/e2e/integration/draw.spec.ts` e `coverage.md`; VALIDADOR: comando Playwright `integration`, com mesmo sorteio após recarga.
- [x] 3.2 [opencode] Escrever cenários de ações administrativas no dia de jogo, presença, súmula e fechamento, inclusive transição inválida e usuário sem papel. Verificar: placar, presença e fechamento aparecem após recarga e nas consultas da API. REF: `apps/web/e2e/integration/fixtures.ts` (1.3) e `apps/web/e2e/integration/group-profile.spec.ts` (2.2); ALVOS: `apps/web/e2e/integration/matchday.spec.ts` e `apps/web/e2e/integration/coverage.md`; VALIDADOR: `npm --prefix apps/web run test:integration`.
- [x] 3.3 [opencode] Implementar cenários de rankings e histórico a partir de partida concluída e estado vazio. REF: `design.md` (Decisão 3), `openspec/specs/rankings-ui/spec.md` e `apps/api/tests/FutebolAtemporal.Api.Tests/RoundResultApiTests.cs`; ALVOS: `apps/web/e2e/integration/rankings-history.spec.ts` e `coverage.md`; VALIDADOR: comando Playwright `integration`, com resultado derivado da partida executada.

## 4. Financeiro, avisos e administração

- [x] 4.1 [opencode] Escrever cenários de mensalidade, diária e multa com Pix simulado aprovado/expirado, dispensa admin e autorização. Verificar: obrigação e cobrança permanecem coerentes após recarga, sem chamada ao provedor real. REF: `apps/web/e2e/integration/fixtures.ts` (1.3) e `apps/web/e2e/integration/group-profile.spec.ts` (2.2); ALVOS: `apps/web/e2e/integration/payments.spec.ts` e `apps/web/e2e/integration/coverage.md`; VALIDADOR: `npm --prefix apps/web run test:integration`. Gate 3: revisão do diff inteiro.
- [x] 4.2 [opencode] Escrever cenários de aviso gerado por ação real, leitura, preferência/inscrição push e isolamento por usuário. Verificar: contador e estado de leitura persistem; transporte permanece em modo simulador. REF: `apps/web/e2e/integration/fixtures.ts` (1.3) e `apps/web/e2e/integration/group-profile.spec.ts` (2.2); ALVOS: `apps/web/e2e/integration/notifications.spec.ts` e `apps/web/e2e/integration/coverage.md`; VALIDADOR: `npm --prefix apps/web run test:integration`.
- [x] 4.3 [opencode] Implementar cenários da central administrativa por etapa, elenco e configurações de grupo. REF: `design.md` (Decisão 3), `openspec/specs/admin-hub-ui/spec.md` e `apps/api/tests/FutebolAtemporal.Api.Tests/StateContractTests.cs`; ALVOS: `apps/web/e2e/integration/admin.spec.ts` e `coverage.md`; VALIDADOR: comando Playwright `integration`, incluindo recusa para jogador.

## 5. Gate e aceitação integrada

- [ ] 5.1 [opencode] Integrar o comando à `.github/workflows/ci-zero-token.yml` com API, web, banco temporário e artefatos de trace/screenshot em falha. Verificar: job falha quando um cenário falha ou a API não sobe; relatório aponta ID da matriz. REF: `.github/workflows/ci-zero-token.yml`; ALVO: `.github/workflows/ci-zero-token.yml`; VALIDADOR: CI do PR.
- [ ] 5.2 [codex] Conferir a matriz inteira contra testes executados, registrar lacunas justificadas e repetir a suíte com ordem/paralelismo alterados. Verificar: nenhuma linha fica sem teste ou justificativa, duas execuções passam sem estado residual, e `npm --prefix apps/web run lint`, `typecheck`, `test`, `build` e `dotnet test apps/api/FutebolAtemporal.slnx` passam no gate aplicável.

## Workflow follow-up

- Revisão cruzada do diff conforme `~/eng-home/REVIEW.md` antes do PR; aplicação autorizada pelo Lucas nesta sessão.
- Arquivar a change após revisão e aceite da suíte integrada.

