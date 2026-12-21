# Tasks

## 1. Backend — Domínio, Persistência e API de Goleiros

- [ ] 1.1 [opencode] Atualizar domínio e migrations (SQLite e PostgreSQL) para função principal de goleiro, limites configuráveis (`PlayerLimit` padrão 21, `GoalkeeperLimit` padrão 4), slot de inscrição (`Line` | `Goalkeeper`), `WaitlistLogic` isolado por slot e `ThreeColorDraw` usando exclusivamente confirmados da lista de goleiros (sem fallback da linha), verificando com testes unitários xUnit.
  - ALVOS: `apps/api/src/FutebolAtemporal.Domain/Entities/CoreEntities.cs`, `apps/api/src/FutebolAtemporal.Domain/Services/DomainPolicies.cs`, `apps/api/src/FutebolAtemporal.Domain/Services/ThreeColorDraw.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Persistence/AppDbContext.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Persistence/Migrations/`, `apps/api/src/FutebolAtemporal.Infrastructure/Persistence/PostgresMigrations/`, `apps/api/tests/FutebolAtemporal.Tests/ThreeColorDrawTests.cs`, `apps/api/tests/FutebolAtemporal.Tests/WaitlistLogicTests.cs`
  - DEPENDE DE: nenhuma
  - VALIDADOR: `dotnet test apps/api/FutebolAtemporal.slnx`
  - REF: `design.md` (Decisões 1, 2 e 3); `specs/match-registration-ui/spec.md`; `specs/matchday-admin-ui/spec.md`

- [ ] 1.2 [opencode] Expor lista e fila de goleiros separadas, regra de uma lista por vez, janela de mensalistas em ambos os slots, inscrição/exceção de goleiro e `PrimaryRole` nos contratos, serviços e endpoints da API, verificando com testes de integração xUnit.
  - ALVOS: `apps/api/src/FutebolAtemporal.Application/Matches/MatchContracts.cs`, `apps/api/src/FutebolAtemporal.Api/Controllers/MatchesController.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Services/MatchService.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Services/RegistrationService.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Services/DrawService.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Services/GroupQueryService.cs`, `apps/api/tests/FutebolAtemporal.Tests/MatchesIntegrationTests.cs`
  - DEPENDE DE: 1.1
  - VALIDADOR: `dotnet test apps/api/FutebolAtemporal.slnx`
  - REF: `design.md` (Decisões 1, 2 e 3); `specs/match-registration-ui/spec.md`; `specs/admin-hub-ui/spec.md`

## 2. Design System — Seletores Customizados em Folha Inferior

- [ ] 2.1 [opencode] Implementar o componente reutilizável de seletor customizado em folha inferior (`CustomSelect` / evolução de `PlayerSelect` e `Select.tsx`, com escolha única, busca, agrupamento opcional, multi-select com limite, contador `n/max`, chips removíveis, botão `"Confirmar (n)"`, estados vazio/preenchido/foco/sem resultado e acessibilidade `combobox`/`listbox`, teclado e alvo ≥ 44 px) e gerar os ícones Material Symbols necessários, fiel a `prototipos/seletores/board-seletores.html`, verificando com testes Vitest (incluindo regressão de `Select.tsx` nas telas que já o consomem).
  - ALVOS: `apps/web/src/components/ui/CustomSelect.tsx`, `apps/web/src/components/ui/CustomSelect.test.tsx`, `apps/web/src/components/ui/PlayerSelect.tsx`, `apps/web/src/components/ui/PlayerSelect.test.tsx`, `apps/web/src/components/ui/Select.tsx`, `apps/web/src/components/ui/ui.test.tsx`, `apps/web/scripts/gen-icons.mjs`, `apps/web/src/components/icons/Icon.tsx`, `apps/web/src/components/icons/icons.generated.ts`
  - DEPENDE DE: nenhuma
  - VALIDADOR: `npm --prefix apps/web run lint; npm --prefix apps/web run typecheck; npm --prefix apps/web run test; npm --prefix apps/web run build`
  - REF: `openspec/changes/goleiros-lista-e-seletores/prototipos/seletores/board-seletores.html`; `specs/ui-design-system/spec.md`; `docs/DESIGN.md`

- [ ] 2.2 [opencode] Migrar os seletores do dia de jogo (`GameEditor.tsx` — `"Autor do gol"` agrupado por time e times do jogo; `CloseDayTab.tsx` — `"Melhores da partida"` até 3 e `"Melhores goleiros"` até 2; `DayCheckTab.tsx` e `LiveTab.tsx`) para o novo seletor customizado em folha inferior fiel às Telas 1, 2 e 3 do board, verificando com testes Vitest.
  - ALVOS: `apps/web/src/components/admin/live/GameEditor.tsx`, `apps/web/src/components/admin/live/CloseDayTab.tsx`, `apps/web/src/components/admin/live/DayCheckTab.tsx`, `apps/web/src/components/admin/live/LiveTab.tsx`, `apps/web/src/components/admin/live/DayCheckTab.test.tsx`, `apps/web/src/components/admin/live/CloseDayTab.test.tsx`, `apps/web/src/components/admin/live/LiveTab.test.tsx`
  - DEPENDE DE: 2.1
  - VALIDADOR: `npm --prefix apps/web run lint; npm --prefix apps/web run typecheck; npm --prefix apps/web run test; npm --prefix apps/web run build`
  - REF: `openspec/changes/goleiros-lista-e-seletores/prototipos/seletores/board-seletores.html`; `specs/matchday-admin-ui/spec.md`

- [ ] 2.3 [opencode] Migrar os demais `<select>` nativos das páginas administrativas (`admin/notificacoes/page.tsx`, `admin/registro/page.tsx` e `admin/sorteio/page.tsx`) para o componente customizado único, verificando com testes Vitest.
  - ALVOS: `apps/web/src/app/(app)/admin/notificacoes/page.tsx`, `apps/web/src/app/(app)/admin/notificacoes/notificacoes.test.tsx`, `apps/web/src/app/(app)/admin/registro/page.tsx`, `apps/web/src/app/(app)/admin/registro/registro.test.tsx`, `apps/web/src/app/(app)/admin/sorteio/page.tsx`, `apps/web/src/app/(app)/admin/sorteio/sorteio.test.tsx`
  - DEPENDE DE: 2.1
  - VALIDADOR: `npm --prefix apps/web run lint; npm --prefix apps/web run typecheck; npm --prefix apps/web run test; npm --prefix apps/web run build`
  - REF: `openspec/changes/goleiros-lista-e-seletores/prototipos/seletores/board-seletores.html`; `specs/ui-design-system/spec.md`

## 3. Frontend — Elenco & Notas e Telas de Partida (Lista e Fila de Goleiros)

- [ ] 3.1 [opencode] Atualizar tipos e cliente HTTP web (`api.ts` e `ratings.ts`) para `primaryRole`, `goalkeeperLimit`, `goalkeeperConfirmed`, `goalkeeperWaitlist`, `mySlot`, `canPlayGoalkeeper` e parâmetro `slot` nas chamadas de inscrição e exceção, verificando com testes Vitest.
  - ALVOS: `apps/web/src/lib/api.ts`, `apps/web/src/lib/api.test.ts`, `apps/web/src/lib/ratings.ts`, `apps/web/src/lib/ratings.test.ts`
  - DEPENDE DE: 1.2
  - VALIDADOR: `npm --prefix apps/web run lint; npm --prefix apps/web run typecheck; npm --prefix apps/web run test`
  - REF: `design.md` (Decisão 2)

- [ ] 3.2 [opencode] Atualizar Elenco & Notas (`09-G`) com controle `"Função principal: Linha | Goleiro"` dentro de `"NOTAS (0 A 10)"`, acoplamento com `"Apto para o gol"` (permitindo jogar na linha) e selos `"Goleiro"` e `"Apto p/ gol"` nos cards fechados, fiel a `prototipos/novas/09-G-elenco-notas-funcao-principal.html`, verificando com testes Vitest.
  - ALVOS: `apps/web/src/app/(app)/admin/elenco/page.tsx`, `apps/web/src/components/admin/PlayerEditor.tsx`, `apps/web/src/app/(app)/admin/elenco/elenco.test.tsx`
  - DEPENDE DE: 3.1
  - VALIDADOR: `npm --prefix apps/web run lint; npm --prefix apps/web run typecheck; npm --prefix apps/web run test; npm --prefix apps/web run build`
  - REF: `openspec/changes/goleiros-lista-e-seletores/prototipos/novas/09-G-elenco-notas-funcao-principal.html`; `specs/admin-hub-ui/spec.md`

- [ ] 3.3 [opencode] Implementar a visão do jogador na Partida (`04s-G` e `04s-H`) com seção `LISTA DE GOLEIROS`, `Goleiros confirmados`, `Fila de goleiros`, estado bloqueado com aviso âmbar para quem não é apto e migração do seletor de partida para `CustomSelect`, fiel aos HTMLs dos protótipos, verificando com testes Vitest.
  - ALVOS: `apps/web/src/app/(app)/partida/page.tsx`, `apps/web/src/app/(app)/partida/partida.test.tsx`
  - DEPENDE DE: 2.1, 3.1
  - VALIDADOR: `npm --prefix apps/web run lint; npm --prefix apps/web run typecheck; npm --prefix apps/web run test; npm --prefix apps/web run build`
  - REF: `openspec/changes/goleiros-lista-e-seletores/prototipos/novas/04s-G-partida-jogador-lista-goleiros.html`; `openspec/changes/goleiros-lista-e-seletores/prototipos/novas/04s-H-jogador-sem-aptidao-gol.html`; `specs/match-registration-ui/spec.md`

- [ ] 3.4 [opencode] Implementar a visão do admin na Partida (`04a-G`) com abas `Linha` e `Goleiros`, contadores reais no topo, aviso âmbar de goleiros faltantes, configuração de `GoalkeeperLimit` e `"Inscrever goleiro"` (filtrado a aptos) com os `<select>` de `RegistrationControls.tsx` migrados para `CustomSelect`, fiel a `prototipos/novas/04a-G-partida-admin-lista-goleiros.html`, verificando com testes Vitest.
  - ALVOS: `apps/web/src/app/(app)/partida/page.tsx`, `apps/web/src/components/admin/RegistrationControls.tsx`, `apps/web/src/components/admin/RegistrationControls.test.tsx`, `apps/web/src/app/(app)/partida/partida.test.tsx`
  - DEPENDE DE: 3.3
  - VALIDADOR: `npm --prefix apps/web run lint; npm --prefix apps/web run typecheck; npm --prefix apps/web run test; npm --prefix apps/web run build`
  - REF: `openspec/changes/goleiros-lista-e-seletores/prototipos/novas/04a-G-partida-admin-lista-goleiros.html`; `specs/match-registration-ui/spec.md`

## 4. Prova Visual Obrigatória (390×844)

- [ ] 4.1 [opencode] Criar spec Playwright determinístico em `390×844` gerando capturas implementadas e imagens lado a lado (`protótipo | implementação`) para as 4 telas novas (`04s-G`, `04s-H`, `04a-G`, `09-G`) e as 4 telas do `board-seletores` (incluindo todos os estados da tela 4) usando os dados de referência dos protótipos, além de adicionar verificação estática de zero `<select>` nativo em `apps/web/src`, e verificar execução com zero erros.
  - ALVOS: `apps/web/e2e/goleiros-seletores-fidelity.spec.ts`, `apps/web/e2e/fixtures/goleiros-seletores.ts`, `apps/web/src/lib/designTokens.test.ts`
  - DEPENDE DE: 2.2, 2.3, 3.2, 3.3, 3.4
  - VALIDADOR: `npm --prefix apps/web run test; npm --prefix apps/web run test:e2e -- goleiros-seletores-fidelity.spec.ts`
  - REF: `openspec/changes/goleiros-lista-e-seletores/prototipos/`; `specs/visual-fidelity-review/spec.md`

## Workflow follow-up

- Conferir prints lado a lado em `390×844` e checklist de diferenças por tela na revisão cruzada (Codex) antes do merge na `dev`.
- Arquivar o change após todas as fatias entrarem na `dev`.
