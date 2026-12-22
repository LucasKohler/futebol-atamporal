# Design

## Mapa de contexto

- **Backend (`apps/api/src/`):**
  - `FutebolAtemporal.Domain/Entities/CoreEntities.cs`: `PlayerProfile` (já possui `CanPlayGoalkeeper`, `GoalkeeperRating`), `Match` (possui `PlayerLimit = 14`), `MatchRegistration` (possui `Status`, `PriorityClass`, `WaitlistPosition`, `WaitlistedAt`).
  - `FutebolAtemporal.Domain/Enums/DomainEnums.cs`: `TeamRole` (`Line = 0`, `Goalkeeper = 1`) já existe e pode ser reutilizado ou espelhado por `RegistrationSlot` (`Line = 0`, `Goalkeeper = 1`).
  - `FutebolAtemporal.Domain/Services/DomainPolicies.cs`: `GroupSettings` (`DefaultPlayerLimit = 14`), `WaitlistLogic` (`Place`, `QueueOrder`, `Rebalance`, `SetPosition`).
  - `FutebolAtemporal.Domain/Services/ThreeColorDraw.cs`: `DrawCandidate`, `Draw(...)`, `BuildKeeperSets(...)` — hoje puxa goleiros entre todos os `CanPlayGoalkeeper` confirmados.
  - `FutebolAtemporal.Application/Matches/MatchContracts.cs` e `FutebolAtemporal.Infrastructure/Services/*`: serviços de criação/edição de partida, inscrição, saída, rebalanceamento, exceção, sorteio e edição de perfil/elenco.
  - `FutebolAtemporal.Infrastructure/Persistence/Migrations/` (SQLite) e `PostgresMigrations/` (PostgreSQL): ambas as pastas mantêm migrações pareadas.
- **Frontend (`apps/web/src/`):**
  - `components/ui/PlayerSelect.tsx` (397 linhas, já usado em `GameEditor.tsx` e `CloseDayTab.tsx`) e `components/ui/Select.tsx` (`<select>` nativo estilizado).
  - `components/ui/Sheet.tsx` (folha inferior já existente com trap de foco, scrim e fechamento por Esc/arrasto).
  - `components/icons/Icon.tsx` + `scripts/gen-icons.mjs` (Material Symbols inline).
  - Telas afetadas: `app/(app)/partida/page.tsx`, `app/(app)/admin/partida/page.tsx` (ou rota equivalente do admin de partida), `app/(app)/admin/elenco/page.tsx`, `components/admin/RegistrationControls.tsx`, `components/admin/live/GameEditor.tsx`, `components/admin/live/CloseDayTab.tsx`.
  - Testes E2E/visuais: `apps/web/e2e/` e protótipos de referência em `openspec/changes/goleiros-lista-e-seletores/prototipos/`.
- **Riscos mapeados:**
  - Divergência entre migrations SQLite e Postgres se apenas um provider for atualizado.
  - Quebra de contratos existentes para consumidores/testes se novos campos não tiverem defaults retrocompatíveis.
  - Desvio visual dos workers em relação aos protótipos HTML do Stitch.

## Context

Veja `proposal.md` para motivação e escopo. As decisões de produto foram confirmadas pelo Lucas:
1. Limites configuráveis por admins na partida e no grupo, com padrão **21 de linha** e **4 de goleiro** (vagas separadas).
2. Fila própria de goleiros e **uma lista por vez** por jogador na partida.
3. Função principal **Goleiro** exige `"Apto para o gol"` ativo, mas **permite escolher jogar na linha**.
4. Janela de mensalistas antes de avulsos vale também para a lista de goleiros; o **sorteio usa apenas confirmados da lista de goleiros** (sem fallback de aptos da lista de linha; se faltar, time fica sem goleiro e avisa).
5. Migração de `<select>`: **todos** os `<select>` nativos do app (`Select.tsx` + todos os `<select>` em `admin/notificacoes`, `admin/registro`, `admin/sorteio`, `partida`, `RegistrationControls`, `DayCheckTab`, `GameEditor` e `LiveTab`) migram para o componente customizado único.

## Goals / Non-Goals

**Goals:**
- Modelar `Slot` (`Line` | `Goalkeeper`) em `MatchRegistration`, `GoalkeeperLimit` em `Match` / `GroupSettings` e `PrimaryRole` em `PlayerProfile` de forma aditiva e retrocompatível.
- Isolar `WaitlistLogic` por slot para que vagas, confirmações, filas e promoções de linha e goleiro nunca interfiram entre si, mantendo a restrição única de `(MatchId, PlayerProfileId)` (uma lista por vez).
- Atualizar `ThreeColorDraw` para considerar apenas candidatos inscritos no slot `Goalkeeper` como elegíveis ao gol titular no sorteio automático.
- Entregar um componente único reutilizável de seletor customizado em folha inferior (`CustomSelect` / evolução de `PlayerSelect` e `Select.tsx`) fiel ao `board-seletores.html` e eliminar todos os `<select>` nativos em `apps/web/src`.
- Garantir fidelidade visual pixel-accurate com os protótipos HTML em `prototipos/` via mapeamento direto de tokens e prova Playwright lado a lado em `390×844`.

**Non-Goals:**
- Não alterar a mecânica financeira (diárias/mensalidades/multas) nem o número fixo de 3 times.

## Decisions

### 1. Modelagem de dados aditiva (SQLite + PostgreSQL)
- **`PlayerProfile.PrimaryRole`**: enum `TeamRole` (`Line = 0`, `Goalkeeper = 1`), default `Line`. Invariante de domínio: `PrimaryRole == TeamRole.Goalkeeper` exige `CanPlayGoalkeeper == true`. Ao atualizar perfil com `PrimaryRole = Goalkeeper`, `CanPlayGoalkeeper` deve ser `true` (ou recusado se explicitamente `false`).
- **`Match.GoalkeeperLimit`**: `int`, default `4`. **`Match.PlayerLimit`**: default atualizado para `21` (partidas já criadas preservam seu valor salvo). **`GroupSettings`**: `DefaultPlayerLimit = 21`, `DefaultGoalkeeperLimit = 4`.
- **`MatchRegistration.Slot`**: enum `TeamRole` (`Line = 0`, `Goalkeeper = 1`), default `Line`. Como o índice único `(MatchId, PlayerProfileId)` já existe, a regra **"uma lista por vez"** fica garantida no banco e no domínio!
- **Alternativa descartada:** tabela separada `MatchGoalkeeperRegistration` — duplicaria lógica de presença, auditoria, multa de cancelamento, horários de entrada e janelas de abertura.

### 2. Regras de inscrição, troca de lista e fila por slot
- `JoinMatchRequest` ganha campo opcional `Slot` (`"Line"` padrão | `"Goalkeeper"`).
- Para entrar com `Slot = Goalkeeper`: o jogador precisa ter `CanPlayGoalkeeper == true` (senão `DomainException` com código estável `not_goalkeeper_eligible`), respeitar `RegistrationWindowPolicy` (mensalistas antes de avulsos) e não estar ativo (`Confirmed`/`Waitlisted`) no outro slot (se o usuário acionar `"Entrar na lista de goleiros"` estando na linha, o frontend pode chamar saída + entrada ou endpoint com flag de troca atômica; preferimos suportar `Slot` no `Join` com recusa explícita quando já inscrito no outro slot, e ação dedicada ou `SwitchSlot` atômico para evitar perder vaga à toa na UX — vamos especificar `JoinAsync` recusando duplicidade por padrão e aceitando `SwitchSlot: true` opcional quando o jogador apto troca intencionalmente de lista, sempre respeitando a janela e fila do slot de destino).
- `WaitlistLogic.Rebalance` e `WaitlistLogic.SetPosition` passam a receber a fatia de inscrições do respectivo `Slot` (`r.Slot == slot`) e o limite correspondente (`match.PlayerLimit` para `Line`, `match.GoalkeeperLimit` para `Goalkeeper`).
- Contratos de resposta (`MatchDetailDto` e `MatchDto`): mantêm `Confirmed`, `Waitlist`, `PlayerLimit`, `ConfirmedCount`, `WaitlistCount`, `SpotsRemaining` para a lista de linha (preservando retrocompatibilidade) e adicionam `GoalkeeperLimit`, `GoalkeeperConfirmedCount`, `GoalkeeperWaitlistCount`, `GoalkeeperSpotsRemaining`, `GoalkeeperConfirmed`, `GoalkeeperWaitlist`, `MySlot`, `CanPlayGoalkeeper`, `PrimaryRole` (e `CanPlayGoalkeeper`/`PrimaryRole`/`GoalkeeperRating` em `RegistrationPlayerDto` para os selos `"Goleiro principal"` / `"Apto para o gol"` e nota na aba do admin).

### 3. Sorteio de 3 cores exclusivamente com confirmados da lista de goleiros
- `DrawCandidate` passa a carregar `TeamRole RegisteredSlot` (default `TeamRole.Line`).
- Em `ThreeColorDraw.Draw`, apenas candidatos com `RegisteredSlot == TeamRole.Goalkeeper` entram no conjunto de candidatos a goleiro titular.
- Se houver 0, 1 ou 2 confirmados na lista de goleiros, apenas esses são alocados como `TeamRole.Goalkeeper`; os demais times ficam com `Goalkeeper = null` e recebem o aviso `"{cor} sem goleiro apto"`.
- Se houver 4+ confirmados na lista de goleiros, 3 são escolhidos como titulares de gol (equilibrando `GoalkeeperRating`) e os excedentes jogam na linha usando `LineRating`.

### 4. Componente único de seletor customizado em folha inferior
- Evoluir `PlayerSelect.tsx` (ou criar `CustomSelect.tsx` como primitivo genérico usado por `PlayerSelect.tsx`) sobre o `Sheet.tsx` já existente, seguindo exatamente o HTML/CSS de `prototipos/seletores/board-seletores.html`:
  - Gatilho com altura `>= 44px`, estados vazio/preenchido/foco (`border-action` + chevron rotacionado), chips removíveis no multi-select.
  - Folha inferior com cabeçalho (`título` em Barlow uppercase + badge contador `n/max` no multi-select + botão fechar `×`), subtítulo `"Escolha até N"`, campo de busca com ícone `search` e botão `×` limpar, estado vazio com ícone `person_search` e `"Nenhum jogador encontrado"`.
  - Lista com suporte a grupos (ex.: bolinha da cor + `TIME 1`), avatar/iniciais, bolinha da cor do time, ícone de goleiro (quando aplicável), check dourado (única) ou checkbox circular dourado (múltipla) e botão primário fixo no rodapé `"Confirmar (n)"` no modo múltiplo.
  - Acessibilidade: `role="combobox"`, `aria-expanded`, `aria-controls`, `role="listbox"`, `aria-multiselectable`, `role="option"`, `aria-selected`, navegação por teclado (`ArrowUp/Down`, `Home/End`, `Enter/Space`, `Escape`).
- Todos os `<select>` do app migram nesta change:
  1. `components/ui/Select.tsx` passa a renderizar o novo seletor customizado em folha inferior (mantendo ergonomia de uso e cobrindo `admin/aberturas`, `admin/mensalistas`, `rankings` e `PixAdmin`).
  2. `GameEditor.tsx` ("Autor do gol" agrupado por time + times do jogo), `CloseDayTab.tsx` ("Melhores da partida" até 3 e "Melhores goleiros" até 2), `DayCheckTab.tsx`, `LiveTab.tsx`, `admin/registro/page.tsx`, `admin/sorteio/page.tsx` e `admin/notificacoes/page.tsx`.
  3. `app/(app)/partida/page.tsx` e `components/admin/RegistrationControls.tsx` (inscrição de exceção/goleiro).
  4. Teste estático garante que não resta nenhum `<select` nativo em `apps/web/src`.

### 5. Protocolo de fidelidade visual (390×844)
- Todo worker de UI **MUST** abrir o `.html` correspondente em `openspec/changes/goleiros-lista-e-seletores/prototipos/` antes de editar código, mapear classes para tokens de `docs/DESIGN.md` (sem hex literal em tela, respeitando `designTokens.test.ts`), e adicionar ícones Material Symbols faltantes via `apps/web/scripts/gen-icons.mjs`.
- Divergências conhecidas e previamente autorizadas pelo Lucas (devem constar no checklist do PR):
  1. `04a-G`: contadores do topo usam os números reais da partida (corrigindo a inconsistência interna do protótipo).
  2. `09-G`: texto auxiliar sob `"Função principal"` reflete a regra real aprovada pelo Lucas (exige apto para o gol e permite escolher jogar na linha), em vez de dizer que entra direto e obrigatoriamente no gol.
- Spec Playwright dedicado em `apps/web/e2e/goleiros-seletores-fidelity.spec.ts` (viewport `390×844`) captura as 8 telas com fixtures determinísticas iguais aos protótipos e gera PNGs lado a lado (`protótipo | implementação`) para revisão obrigatória antes do merge.

## Risks / Trade-offs

- **[Mudança de padrão `PlayerLimit` de 14 para 21]** → Testes existentes que assumem default `14` em `Match` ou `GroupSettings` podem precisar de ajuste ou passagem explícita de `PlayerLimit = 14`. Mitigação: manter `PlayerLimit` configurável e atualizar apenas testes de default, preservando testes de limite explícito.
- **[Quebra de comportamento no sorteio sem fallback de linha]** → Partidas sem confirmados na lista de goleiros passarão a gerar times sem goleiro com aviso. Mitigação: decisão explícita do Lucas; cobrir com testes unitários claros em `ThreeColorDrawTests`.
- **[Migrations em dois provedores (SQLite e Postgres)]** → Esquecer um dos provedores quebra deploy no Neon. Mitigação: tarefa explícita de backend exige gerar/validar ambas as migrations (`Migrations/` e `PostgresMigrations/`) e rodar `dotnet test apps/api/FutebolAtemporal.slnx`.
- **[Escopo grande (>25 arquivos no total)]** → Dividir a execução em **5 fatias verticais/coesas** no `tasks.md`, respeitando `conferir_ondas`, com PR e validação independentes por fatia.

## Migration Plan

1. Aplicar migrations aditivas (`PrimaryRole` default `0`, `GoalkeeperLimit` default `4`, `Slot` default `0`) em SQLite e PostgreSQL — zero downtime, sem perda de dados.
2. Inscrições e partidas anteriores continuam funcionando como `Slot = Line` e mantendo seu `PlayerLimit` salvo.
3. Rollback em código via `git revert` por fatia; colunas novas são aditivas e ignoradas com segurança por versões anteriores se necessário.
