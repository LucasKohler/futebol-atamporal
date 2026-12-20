# Tasks: cores-times-revisao-ux-admin

## 1. Parametrização de cores e schema aditivo (API — área sensível)

- [x] 1.1 [worker] Escrever testes de domínio e persistência para as 4 cores parametrizadas (Vermelho, Verde, Laranja, Preto), configuração das 3 cores ativas do grupo, times sem cor (`Time 1`/`Time 2`/`Time 3`), distinção explícita entre leitura histórica (`Color == null`: `"Vermelho" -> "Laranja"` e `"Preto"/"Laranja"/"Verde"` preservados) e novas atribuições independentes (`Color != null`: `"Vermelho"`, `"Verde"`, `"Laranja"`, `"Preto"` literais), e garantia de que registros históricos existentes permanecem intactos após a migração aditiva da coluna `Color`. Verificar que os novos testes falham antes da implementação.
  - DEPENDE DE: nenhuma
  - ALVOS: `apps/api/tests/FutebolAtemporal.Domain.Tests/ThreeColorDrawTests.cs`, `apps/api/tests/FutebolAtemporal.Api.Tests/TeamColorMigrationTests.cs`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/specs/team-colors/spec.md`, `openspec/changes/cores-times-revisao-ux-admin/design.md`
  - VALIDADOR: `dotnet test apps/api/FutebolAtemporal.slnx`

- [x] 1.2 [worker] Implementar catálogo de 4 cores (`AvailableColors` e `DefaultActiveColors`), `GroupSettings.ActiveTeamColors` com validação de 3 cores distintas, coluna nullable `MatchTeam.Color`, `ColorOf(MatchTeam)` preservando a leitura histórica quando `Color == null` (`"Vermelho" -> "Laranja"`, `"Preto"/"Laranja"/"Verde"` literais) e lendo as 4 cores independentes quando `Color != null`, e migrações EF Core estritamente aditivas (SQLite e PostgreSQL, sem `UPDATE` em dados históricos). Não alterar os arquivos de teste de 1.1. Verificar passando `dotnet test apps/api/FutebolAtemporal.slnx`.
  - DEPENDE DE: 1.1
  - ALVOS: `apps/api/src/FutebolAtemporal.Domain/Services/ThreeColorDraw.cs`, `apps/api/src/FutebolAtemporal.Domain/Services/DomainPolicies.cs`, `apps/api/src/FutebolAtemporal.Domain/Entities/CoreEntities.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Persistence/AppDbContext.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Persistence/Migrations/20261219150000_ParametrizedTeamColors.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Persistence/Migrations/20261219150000_ParametrizedTeamColors.Designer.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Persistence/Migrations/AppDbContextModelSnapshot.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Persistence/PostgresMigrations/20261219150000_ParametrizedTeamColors.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Persistence/PostgresMigrations/20261219150000_ParametrizedTeamColors.Designer.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Persistence/PostgresMigrations/PostgresAppDbContextModelSnapshot.cs`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/design.md`
  - TESTES: `apps/api/tests/FutebolAtemporal.Domain.Tests/ThreeColorDrawTests.cs`, `apps/api/tests/FutebolAtemporal.Api.Tests/TeamColorMigrationTests.cs`
  - VALIDADOR: `dotnet test apps/api/FutebolAtemporal.slnx`

## 2. Correções de UX e componentes base (Web)

- [x] 2.1 [worker] Renderizar `RowMenu` ("⋯") via `createPortal` no `document.body` com posicionamento `fixed`, `z-index` elevado e flip vertical automático quando próximo ao rodapé, mantendo fechamento por clique fora e `Escape` com retorno de foco. Adicionar testes unitários garantindo ausência de corte em listas com `overflow-hidden` (incluindo cenário de Admin > Mensalistas). Verificar com lint, typecheck e test.
  - DEPENDE DE: nenhuma
  - ALVOS: `apps/web/src/components/admin/RowMenu.tsx`, `apps/web/src/components/admin/RowMenu.test.tsx`, `apps/web/src/app/(app)/admin/mensalistas/financeiro.test.tsx`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/specs/ui-design-system/spec.md`, `openspec/changes/cores-times-revisao-ux-admin/design.md`
  - VALIDADOR: `npm --prefix apps/web run lint && npm --prefix apps/web run typecheck && npm --prefix apps/web run test`

- [x] 2.2 [worker] Na súmula ao vivo: (1) trocar em `SavesCounter` a pílula com nome da cor por apenas a bolinha da cor (com texto `sr-only`), mantendo nome longo e controles `- 0 +` alinhados sem quebra de linha; (2) remover `sticky` e `data-sticky-save` do botão `"Finalizar Partida #n e preparar #n+1"` em `LiveTab`, deixando-o no fluxo normal ao fim da página. Atualizar testes em `LiveTab.test.tsx` cobrindo apelido longo e ausência de sticky.
  - DEPENDE DE: nenhuma
  - ALVOS: `apps/web/src/components/admin/live/SavesCounter.tsx`, `apps/web/src/components/admin/live/LiveTab.tsx`, `apps/web/src/components/admin/live/LiveTab.test.tsx`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/specs/matchday-admin-ui/spec.md`
  - VALIDADOR: `npm --prefix apps/web run lint && npm --prefix apps/web run typecheck && npm --prefix apps/web run test`

- [x] 2.3 [worker] Adicionar tokens `--team-red` / `--team-red-text` com contraste WCAG AA, atualizar `teams.ts` e `rankings.ts` para consumir a cor já resolvida pela API nas 4 cores independentes (sem remapeamento no frontend: preserva exibição e ranking legados vindos da API como `Laranja`/`Preto`/`Verde` e exibe `Vermelho` independente nas novas atribuições) e times sem cor (`Time 1`/`Time 2`/`Time 3`), e criar o componente reutilizável `PlayerSelect` (modos `single` e `multi`) no Design System com avatar/foto (fallback iniciais), bolinha da cor do time sem texto redundante e estado de seleção claro. Cobrir ambos os casos (legado resolvido pela API e `Vermelho` independente) em testes unitários.
  - DEPENDE DE: nenhuma
  - ALVOS: `apps/web/src/app/globals.css`, `apps/web/tailwind.config.ts`, `apps/web/src/lib/teams.ts`, `apps/web/src/lib/teams.test.ts`, `apps/web/src/lib/rankings.ts`, `apps/web/src/lib/rankings.test.ts`, `apps/web/src/lib/designTokens.test.ts`, `apps/web/src/components/ui/PlayerSelect.tsx`, `apps/web/src/components/ui/PlayerSelect.test.tsx`, `apps/web/src/components/ui/index.ts`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/specs/team-colors/spec.md`, `openspec/changes/cores-times-revisao-ux-admin/specs/ui-design-system/spec.md`, `https://stitch.google.com/projects/18402809461993918489`
  - VALIDADOR: `npm --prefix apps/web run lint && npm --prefix apps/web run typecheck && npm --prefix apps/web run test`

## 3. API de times manuais, cores e múltiplos prêmios

- [x] 3.1 [worker] Estender `IDrawService`, `DrawService` e `MatchesController` para: gerar sorteios como `Time 1`/`Time 2`/`Time 3`, criar escalação manual (`POST /api/matches/{matchId}/draw/manual`), editar elenco manualmente (`PUT /api/matches/{matchId}/draws/{drawId}/roster`), atribuir/alterar cores por time sem duplicar cor (`PUT /api/matches/{matchId}/draws/{drawId}/colors`, permitido até antes de `Completed`) e ler/atualizar cores ativas do grupo (`GET/PUT /api/groups/{groupId}/team-colors`). Cobrir todos os cenários e validações em `ThreeColorDrawApiTests.cs`.
  - DEPENDE DE: 1.2
  - ALVOS: `apps/api/src/FutebolAtemporal.Application/Draws/DrawContracts.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Services/DrawService.cs`, `apps/api/src/FutebolAtemporal.Api/Controllers/MatchesController.cs`, `apps/api/tests/FutebolAtemporal.Api.Tests/ThreeColorDrawApiTests.cs`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/specs/team-colors/spec.md`, `openspec/changes/cores-times-revisao-ux-admin/specs/matchday-admin-ui/spec.md`, `openspec/changes/cores-times-revisao-ux-admin/design.md`
  - VALIDADOR: `dotnet test apps/api/FutebolAtemporal.slnx`

- [x] 3.2 [worker] Estender `RoundSheet`, `RoundContracts` e `RoundResultService` para: suportar zero, um ou múltiplos vencedores em `BestPlayerProfileIds` e `BestGoalkeeperProfileIds` (com retrocompatibilidade total para `SheetJson` antigo e preenchimento de `PlayerAwards` e rankings), incluir `PhotoUrl` em `LivePlayerDto` e contabilizar todas as 4 cores no ranking de cores da temporada preservando a distinção entre registros históricos (`Color == null`, `"Vermelho" -> "Laranja"`) e novas atribuições (`Color != null`, 4 cores independentes). Cobrir com testes de domínio e API.
  - DEPENDE DE: 1.2
  - ALVOS: `apps/api/src/FutebolAtemporal.Domain/Services/RoundSheet.cs`, `apps/api/src/FutebolAtemporal.Application/Results/RoundContracts.cs`, `apps/api/src/FutebolAtemporal.Infrastructure/Services/RoundResultService.cs`, `apps/api/tests/FutebolAtemporal.Domain.Tests/RoundSheetTests.cs`, `apps/api/tests/FutebolAtemporal.Api.Tests/RoundResultApiTests.cs`, `apps/api/tests/FutebolAtemporal.Api.Tests/LiveMatchApiTests.cs`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/specs/matchday-admin-ui/spec.md`, `openspec/changes/cores-times-revisao-ux-admin/design.md`
  - VALIDADOR: `dotnet test apps/api/FutebolAtemporal.slnx`

## 4. Contrato HTTP da Web

- [x] 4.1 [worker] Atualizar `api.ts` e `live.ts` com os novos tipos e chamadas HTTP: montagem manual (`createManualDraw`), edição de elenco (`updateDrawRoster`), atribuição de cores (`updateDrawColors`), configuração de cores do grupo (`getTeamColors`/`updateTeamColors`), `photoUrl` em `LivePlayer` e `bestPlayerProfileIds`/`bestGoalkeeperProfileIds` em fechamento e resultado da rodada. Atualizar `live.test.ts`.
  - DEPENDE DE: 2.3, 3.1, 3.2
  - ALVOS: `apps/web/src/lib/api.ts`, `apps/web/src/lib/live.ts`, `apps/web/src/lib/live.test.ts`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/design.md`
  - VALIDADOR: `npm --prefix apps/web run lint && npm --prefix apps/web run typecheck && npm --prefix apps/web run test`

## 5. Integração nas telas Web (Súmula, Times, Partida e Central do Admin)

- [x] 5.1 [worker] Substituir `<select>` nativos por `PlayerSelect` em `GameEditor.tsx` (Autor do gol, modo `single` com avatar e bolinha) e em `CloseDayTab.tsx` (Melhores da partida e Melhores goleiros, modo `multi` com avatar, bolinha e resumo de estatísticas, enviando arrays no fechamento e exibindo todos os premiados na celebração). Atualizar testes em `CloseDayTab.test.tsx` e `DayCheckTab.test.tsx`.
  - DEPENDE DE: 2.3, 4.1
  - ALVOS: `apps/web/src/components/admin/live/GameEditor.tsx`, `apps/web/src/components/admin/live/CloseDayTab.tsx`, `apps/web/src/components/admin/live/CloseDayTab.test.tsx`, `apps/web/src/components/admin/live/DayCheckTab.tsx`, `apps/web/src/components/admin/live/DayCheckTab.test.tsx`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/specs/matchday-admin-ui/spec.md`, `https://stitch.google.com/projects/18402809461993918489`
  - VALIDADOR: `npm --prefix apps/web run lint && npm --prefix apps/web run typecheck && npm --prefix apps/web run test`

- [x] 5.2 [worker] Atualizar `/admin/sorteio` para trabalhar com `Time 1`, `Time 2` e `Time 3`: oferecer "Sortear times" ou "Montar times manualmente", edição manual completa (trocar em 2 toques, mover jogador de time, alternar goleiro), seletor de cor por time dentre as 4 cores disponíveis (sem repetir cor) e controle para configurar as 3 cores ativas padrão do grupo. Atualizar `sorteio.test.tsx`.
  - DEPENDE DE: 2.3, 4.1
  - ALVOS: `apps/web/src/app/(app)/admin/sorteio/page.tsx`, `apps/web/src/app/(app)/admin/sorteio/sorteio.test.tsx`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/specs/team-colors/spec.md`, `openspec/changes/cores-times-revisao-ux-admin/specs/matchday-admin-ui/spec.md`
  - VALIDADOR: `npm --prefix apps/web run lint && npm --prefix apps/web run typecheck && npm --prefix apps/web run test`

- [x] 5.3 [worker] Na tela da Partida (`/partida`), ocultar a lista geral expandida de confirmados quando os times da rodada já estiverem confirmados (`draw !== null`), mantendo os times, a pelada ao vivo e a fila de espera (com acesso recolhido opcional só para o admin gerenciar remoções enquanto não congelado). Atualizar `partida.test.tsx`.
  - DEPENDE DE: 4.1
  - ALVOS: `apps/web/src/app/(app)/partida/page.tsx`, `apps/web/src/app/(app)/partida/partida.test.tsx`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/specs/match-registration-ui/spec.md`
  - VALIDADOR: `npm --prefix apps/web run lint && npm --prefix apps/web run typecheck && npm --prefix apps/web run test`

- [x] 5.4 [worker] Revisar a Central do Admin (`/admin`): remover o cabeçalho `"MÓDULOS DO GRUPO"`, atualizar `roundStep.ts` e `RoundStepper.tsx` para destacar **"Súmula ao vivo"** como CTA principal e **"Editar times"** junto em destaque após os times definidos (no lugar de "Sortear times"), e reordenar os blocos priorizando a operação da rodada no topo (card da partida → `RODADA SEMANAL` → indicadores → `PESSOAS`, `FINANCEIRO`, `GRUPO`). Atualizar `roundStep.test.ts`, `adminModules.test.ts` e `central.test.tsx`.
  - DEPENDE DE: 4.1
  - ALVOS: `apps/web/src/lib/roundStep.ts`, `apps/web/src/lib/roundStep.test.ts`, `apps/web/src/components/admin/RoundStepper.tsx`, `apps/web/src/lib/adminModules.ts`, `apps/web/src/lib/adminModules.test.ts`, `apps/web/src/app/(app)/admin/page.tsx`, `apps/web/src/app/(app)/admin/central.test.tsx`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/specs/admin-hub-ui/spec.md`, `openspec/changes/cores-times-revisao-ux-admin/design.md`
  - VALIDADOR: `npm --prefix apps/web run lint && npm --prefix apps/web run typecheck && npm --prefix apps/web run test`

## 6. Verificação integrada e E2E

- [x] 6.1 [worker] Atualizar fixtures e testes de integração E2E para cobrir as 4 cores parametrizadas, montagem/edição manual de times (`Time 1/2/3` → cores), seletores `PlayerSelect` (single/multi), menu em portal sem corte e nova hierarquia da Central do Admin. Verificar passando lint, typecheck, test e build completos.
  - DEPENDE DE: 2.1, 2.2, 5.1, 5.2, 5.3, 5.4
  - ALVOS: `apps/web/e2e/fixtures/mock-api.ts`, `apps/web/e2e/integration/draw.spec.ts`, `apps/web/e2e/integration/matchday.spec.ts`, `apps/web/e2e/integration/rankings-history.spec.ts`, `apps/web/e2e/integration/admin.spec.ts`
  - REF: `openspec/changes/cores-times-revisao-ux-admin/proposal.md`
  - VALIDADOR: `npm --prefix apps/web run lint && npm --prefix apps/web run typecheck && npm --prefix apps/web run test && npm --prefix apps/web run build`

Próximo passo: sessão nova de agy neste worktree, pedindo: aplicar cores-times-revisao-ux-admin.
