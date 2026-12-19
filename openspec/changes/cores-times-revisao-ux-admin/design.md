# Design: cores-times-revisao-ux-admin

## Context

Veja `proposal.md` para a motivação (junção dos itens 8 e 9 da fila).

### Mapa de Contexto (arquivos, dependências e riscos)
- **Domínio e Persistência (.NET — `apps/api`)**:
  - `FutebolAtemporal.Domain/Services/ThreeColorDraw.cs`: hoje fixa `Colors = ["Laranja", "Preto", "Verde"]` e `LegacyOrange = "Vermelho"` (mapeando `"Vermelho" -> "Laranja"`).
  - `FutebolAtemporal.Domain/Services/DomainPolicies.cs`: `GroupSettings` serializado em `FootballGroup.SettingsJson` (onde já vivem `DefaultPlayerLimit`, `DefaultMatchDayFee`, `RegistrationSchedule`, `CancellationFine`).
  - `FutebolAtemporal.Domain/Entities/CoreEntities.cs`: `MatchTeam` tem `Name` e `SortOrder` (sem coluna `Color` separada); `PlayerProfile` já possui `PhotoUrl`; `PlayerAward` já é uma tabela N:1 (`MatchId`, `PlayerProfileId`, `Type`), permitindo múltiplos registros por tipo sem mudar a tabela!
  - `FutebolAtemporal.Domain/Services/RoundSheet.cs` e `FutebolAtemporal.Application/Results/RoundContracts.cs`: hoje `RoundSheet` guarda `BestPlayerId` / `BestGoalkeeperId` (únicos); precisa estender para listas (`BestPlayerIds`, `BestGoalkeeperIds`) mantendo retrocompatibilidade com JSON antigo.
  - `FutebolAtemporal.Infrastructure/Services/DrawService.cs` e `FutebolAtemporal.Application/Draws/DrawContracts.cs`: hoje suporta apenas `CreateDrawAsync` (sorteio automático) e `SwapPlayersAsync` (troca 1x1).
  - `FutebolAtemporal.Infrastructure/Services/RoundResultService.cs`: usa `ThreeColorDraw.Colors` para rankings de cor e mapeia `LivePlayerDto` (hoje sem `PhotoUrl`).
  - `FutebolAtemporal.Api/Controllers/MatchesController.cs`: expõe rotas de grupo, partidas, sorteio e súmula.
- **Frontend (Next.js — `apps/web`)**:
  - Tokens e cores: `src/app/globals.css`, `tailwind.config.ts`, `src/lib/teams.ts`, `src/lib/rankings.ts`, `src/components/ui/TeamDot.tsx`.
  - Menu e overflow: `src/components/admin/RowMenu.tsx` (usado em `admin/mensalistas/page.tsx` dentro de `<ul className="overflow-hidden ...">`, `DayCheckTab.tsx` e `partida/page.tsx`).
  - Súmula e seletores: `src/components/admin/live/SavesCounter.tsx`, `LiveTab.tsx`, `GameEditor.tsx`, `CloseDayTab.tsx`, `src/lib/live.ts`, `src/lib/api.ts`.
  - Times/Sorteio: `src/app/(app)/admin/sorteio/page.tsx`.
  - Lista da partida: `src/app/(app)/partida/page.tsx`.
  - Central do Admin: `src/app/(app)/admin/page.tsx`, `src/lib/roundStep.ts`, `src/components/admin/RoundStepper.tsx`, `src/lib/adminModules.ts`.
- **Riscos principais**:
  - Preservação integral dos registros históricos no banco: rodadas já salvas (ex.: `"Preto"`, `"Laranja"`, `"Verde"`) não devem ser alteradas nem remapeadas, e devem continuar sendo lidas com suas cores originais.
  - Compatibilidade retroativa de `MatchResultRevision.SheetJson` (rodadas antigas têm `BestPlayerId`/`BestGoalkeeperId` escalares).
  - Testes existentes (API e Web) que assumem exatamente 3 cores fixas `["Laranja", "Preto", "Verde"]` ou `<select>` nativo em `GameEditor`/`CloseDayTab`.

## Goals / Non-Goals

**Goals:**
- Desacoplar identidade do time (`Time 1`, `Time 2`, `Time 3`) da cor de colete (`Vermelho`, `Verde`, `Laranja`, `Preto`) mantendo compatibilidade com rodadas antigas.
- Permitir configuração das 3 cores ativas do grupo e atribuição/troca de cor por time a qualquer momento antes do fechamento da rodada.
- Permitir montagem e edição manual de times como cidadão de primeira classe, no mesmo fluxo do sorteio automático.
- Entregar componente `PlayerSelect` (single/multi) aderente ao Design System e ao board Stitch, com suporte real a múltiplos prêmios na API.
- Eliminar bugs de layout/overflow (`SavesCounter`, `LiveTab` sticky, `RowMenu` cortado) e enxugar a UX da tela de Partida e da Central do Admin.

**Non-Goals:**
- Suportar N ≠ 3 times por rodada.
- Adicionar upload de avatar ou crop de imagem (usa `photoUrl` existente com fallback para iniciais).
- Alterar regras financeiras, Pix ou agenda de aberturas.

## Decisions

### 1. Catálogo de 4 cores, `GroupSettings.ActiveTeamColors` e coluna `MatchTeam.Color`
- **Escolha**:
  - `ThreeColorDraw.AvailableColors = ["Vermelho", "Verde", "Laranja", "Preto"]` (catálogo fechado de 4 cores).
  - `ThreeColorDraw.DefaultActiveColors = ["Vermelho", "Verde", "Laranja"]`.
  - `GroupSettings.ActiveTeamColors` (`List<string>?`, padrão `["Vermelho", "Verde", "Laranja"]` quando ausente) armazenado em `FootballGroup.SettingsJson`, validado no domínio para ter exatamente 3 cores distintas pertencentes a `AvailableColors`.
  - Adicionar coluna nullable `Color` (`varchar(30)`) em `MatchTeam`.
  - Resolução de cor na leitura (`ThreeColorDraw.ColorOf(MatchTeam)`):
    - Se `team.Color` estiver preenchida e válida (nova atribuição explícita): retorna `team.Color` literalmente (todas as 4 cores independentes: `"Vermelho"`, `"Verde"`, `"Laranja"`, `"Preto"`).
    - Se `team.Color` for `null` (registro histórico anterior ou time novo sem colete): aplica exatamente a regra histórica atual sobre `team.Name` (`"Vermelho" -> "Laranja"`, `"Laranja"/"Preto"/"Verde"` literais, demais nomes `null`).
- **Alternativas consideradas**:
  - Guardar cor apenas em `MatchTeam.Name`: descartada porque impediria manter o nome estável `"Time 1"`/`"Time 2"`/`"Time 3"` quando o admin troca coletes no gramado ou ainda não escolheu a cor.
  - Tabela separada de cores por grupo: descartada por excesso de complexidade; `GroupSettings` em `SettingsJson` já é o padrão do projeto.

### 2. Preservação da leitura histórica e cores independentes nas novas atribuições
- **Escolha**:
  - Manter `LegacyOrange = "Vermelho"` exclusivamente no caminho legado (`ColorOf(string? teamName)` quando `MatchTeam.Color` é `null`). Assim, qualquer registro antigo salvo com `Name = "Vermelho"` e `Color = null` continua aparecendo e contabilizando no ranking como `"Laranja"`, e registros antigos com `Name = "Preto"`, `"Laranja"` ou `"Verde"` continuam idênticos.
  - Em toda atribuição nova (sorteio com cor, montagem manual com cor ou troca de cor), gravar a cor em `MatchTeam.Color`; quando `MatchTeam.Color` está preenchida, `ColorOf(MatchTeam)` lê literalmente dentre as 4 cores (`Vermelho`, `Verde`, `Laranja`, `Preto`), sem alias.
  - Na Web (`teams.ts` e `rankings.ts`): definir estilos próprios para as 4 cores (`Vermelho`, `Verde`, `Laranja`, `Preto`) e remover o remapeamento `Vermelho -> Laranja` no frontend (pois a API já resolve `Color == null && Name == "Vermelho"` para `"Laranja"` e devolve `"Vermelho"` apenas para novas atribuições com `Color = "Vermelho"`).
  - Migração EF Core **estritamente aditiva**: adiciona apenas a coluna nullable `Color` em `MatchTeams`, **sem nenhum `UPDATE` em registros existentes**.
- **Alternativas consideradas**:
  - Remover globalmente o alias `Vermelho -> Laranja` na leitura: descartada porque alteraria a exibição e o ranking de rodadas antigas salvas com `Name = "Vermelho"`.
  - Reescrever registros históricos via `UPDATE`: descartada por decisão explícita do Lucas de não tocar no histórico existente.

### 3. Sorteio opcional, montagem manual e atribuição de cores (`DrawService`)
- **Escolha**:
  - `ThreeColorDraw.Draw` gera 3 times nomeados `"Time 1"`, `"Time 2"`, `"Time 3"` (`SortOrder` 0, 1, 2) e atribui inicialmente `Color = null` (ou permite passar cores iniciais opcionais; na UI o admin pode aplicar as 3 cores ativas do grupo com 1 toque ou escolher a cor de cada time livremente dentre as 4 disponíveis).
  - Novos comandos em `IDrawService` / `MatchesController`:
    - `POST /api/matches/{matchId}/draw/manual`: cria um `TeamDraw` (`AlgorithmVersion = "manual-v1"`, `Seed = "manual"`) a partir de uma distribuição manual de 3 times (`Time 1`, `Time 2`, `Time 3`) com jogadores confirmados, papéis (`Goalkeeper`/`Line`) e cores opcionais.
    - `PUT /api/matches/{matchId}/draws/{drawId}/roster`: atualiza a composição manual (mover jogador entre times, trocar papéis/goleiro) mantendo auditoria e invalidando confirmação anterior se estava confirmado (mesma regra do `SwapPlayersAsync`).
    - `PUT /api/matches/{matchId}/draws/{drawId}/colors`: atribui ou altera a `Color` de cada `MatchTeam` (nullable ou uma das 4 cores disponíveis, sem duplicar cor não-nula no mesmo sorteio). Permitido enquanto a partida não estiver `Completed` nem `Cancelled` (inclusive com partida `Drawn` ou `InProgress`, pois os coletes podem ser definidos/corrigidos no gramado!).
    - `GET/PUT /api/groups/{groupId}/team-colors`: lê e atualiza `ActiveTeamColors` do grupo (3 cores distintas dentre as 4 disponíveis).
  - Na tela `/admin/sorteio`:
    - Antes de existir escalação: dois caminhos claros — **"Sortear times"** (automático) e **"Montar times manualmente"** (abre editor com lista de confirmados para alocar em Time 1 / Time 2 / Time 3 e marcar goleiro).
    - Com escalação criada (sorteada ou manual): cada card de time exibe título (`Time 1` + bolinha/seletor de cor), botão rápido para escolher a cor do colete (Vermelho, Verde, Laranja, Preto ou Sem cor), e modo de edição permitindo tanto troca em 2 toques quanto mover jogador de time ou alternar goleiro.
- **Alternativas consideradas**:
  - Exigir cor obrigatória antes de confirmar: descartada porque o Lucas explicitou que a definição das cores acontece no gramado conforme os coletes disponíveis.

### 4. `RowMenu` em portal sem corte por `overflow-hidden`
- **Escolha**:
  - Alterar `RowMenu.tsx` para renderizar o painel de opções via `createPortal(..., document.body)` com `position: fixed` e `z-50` (compatível com `src/lib/elevation.ts`).
  - Ao abrir (e em `resize`/`scroll`), medir `buttonRef.current.getBoundingClientRect()` e a altura do popover: posicionar abaixo alinhado à direita do botão; se `bottom + menuHeight > window.innerHeight - 16`, abrir acima do botão (`bottom` ancorado no topo do botão).
  - Fechar ao clicar fora (verificando tanto `rootRef` quanto `menuRef` do portal) ou ao pressionar `Escape` (devolvendo foco ao botão).
- **Alternativas consideradas**:
  - Remover `overflow-hidden` das listas: descartada porque quebraria os cantos arredondados dos `<li>` em hover e não resolveria outras listas com rolagem horizontal.

### 5. `PlayerSelect` (single e multi) e múltiplos prêmios no fechamento
- **Escolha**:
  - **API**:
    - Em `LivePlayerDto`, adicionar `string? PhotoUrl` (aditivo, vindo de `PlayerProfile.PhotoUrl`).
    - Em `RoundSheet` (JSON) e `CloseLiveDayRequest` / `RoundResultDto`, adicionar `IReadOnlyList<Guid> BestPlayerIds` e `IReadOnlyList<Guid> BestGoalkeeperIds` (além de `BestPlayerNames` / `BestGoalkeeperNames` na resposta).
    - Retrocompatibilidade total: na leitura de `SheetJson` antigo, se `BestPlayerIds` estiver vazio/nulo e `BestPlayerId` preenchido, normalizar para `[BestPlayerId.Value]`; na escrita, preencher `BestPlayerId = BestPlayerIds.FirstOrDefault()` (ou `null`) para consumidores antigos; gravar um `PlayerAward` por vencedor selecionado na tabela `PlayerAwards` (que já suporta múltiplos registros por `MatchId` + `Type`).
    - No ranking de prêmios (`RoundResultService`), contabilizar todos os IDs em `BestPlayerIds` / `BestGoalkeeperIds`.
  - **Web**:
    - Criar `apps/web/src/components/ui/PlayerSelect.tsx` seguindo os tokens do Design System e o board Stitch (`18402809461993918489`):
      - Props: `mode: "single" | "multi"`, `options: PlayerOption[]` (`id`, `name`, `photoUrl?`, `teamColor?`, `teamName?`, `subtitle?`), `value: string | string[]`, `onChange`, `placeholder`, `emptyLabel` (ex.: `"Sem prêmio"`), `disabled`, `label`.
      - Cada opção exibe: avatar circular (`<img>` se `photoUrl`, senão iniciais em círculo com fundo `bg-raised`), nome do jogador, bolinha da cor do time (`TeamDot` com `showLabel={false}` + `sr-only`), subtítulo opcional (estatísticas), e indicador claro de seleção (borda/fundo `bg-selected`, check dourado).
      - No gatilho fechado: em `single`, mostra avatar + nome + bolinha do jogador escolhido (ou placeholder); em `multi`, mostra chips/resumo dos selecionados (ou `"Sem prêmio"`).
      - Painel dropdown renderizado com camada acima dos cards (portal ou popover com foco acessível e navegação por teclado/Escape).
    - Substituir `<select>` nativos em `GameEditor.tsx` (Autor do gol — `single`) e `CloseDayTab.tsx` (Melhores da partida — `multi`, Melhores goleiros — `multi`).

### 6. Ajustes de UX na Súmula, Partida e Central do Admin
- **SavesCounter (Item 1)**: substituir a pílula `{swatch} {colorOf(k.teamId)}` por apenas a bolinha da cor (`h-2.5 w-2.5 rounded-full`, com `<span className="sr-only">{colorOf(k.teamId)}</span>`), usando `flex items-center justify-between gap-2` sem `flex-wrap` forçando os controles `- 0 +` para baixo (`min-w-0 flex-1` no nome com `break-words` e `shrink-0` nos controles).
- **LiveTab (Item 2)**: remover `sticky bottom-24 z-20 -mx-page-mobile bg-page/95 px-page-mobile py-3 backdrop-blur` e o atributo `data-sticky-save` do container do botão `"Finalizar Partida #n e preparar #n+1"`, deixando-o como bloco normal ao final da `<section>`.
- **Partida (`/partida`, Item 6)**: quando `draw` está confirmado (`draw !== null`), não renderizar `<PlayerList title="Confirmados" ... />` expandido; os jogadores já aparecem em `<ConfirmedTeams draw={draw} />`. Se for admin e `!frozen`, oferecer um `<details>` recolhido ("Gerenciar lista geral de confirmados") apenas para casos excepcionais de remoção, mantendo a tela limpa por padrão.
- **Central do Admin (`/admin`, Itens 7 e 8)**:
  - Remover o `<h2>MÓDULOS DO GRUPO</h2>` em `admin/page.tsx`.
  - Atualizar `roundStep.ts` e `RoundStepper.tsx`: quando os times já estão definidos (`status === "Drawn"` ou `"InProgress"` ou `"AwaitingClose"`), o CTA principal dourado é **"Súmula ao vivo"** (`/admin/registro`) e a ação secundária em destaque logo junto é **"Editar times"** (`/admin/sorteio`, desabilitada apenas se bloqueada após início, ou levando à visualização/troca de cores). Na etapa `"Drawn"`, iniciar a partida fica acessível direto na Súmula ao vivo ou no botão secundário sem esconder a Súmula.
  - Revisar a ordem dos blocos da Central:
    1. **Card da Partida Atual** (título, status, stepper de 4 etapas com CTAs principais da etapa, "Copiar resumo" / "Editar partida").
    2. **Navegação da Rodada Semanal** (`RODADA SEMANAL`) logo abaixo do card da partida (acesso imediato ao dia de jogo).
    3. **Indicadores da Rodada** (`Vagas`, `Elenco ativo`, `Mensalidades do mês`, `Diária avulsa`).
    4. **Demais grupos de gestão** (`PESSOAS`, `FINANCEIRO`, `GRUPO`, incluindo configuração de **Cores dos coletes** no grupo/rodada).

## Risks / Trade-offs

- **[Compatibilidade de leitura de registros históricos com `Color = null`]** → `ColorOf(MatchTeam)` diferencia explicitamente `Color != null` (nova atribuição independente nas 4 cores) de `Color == null` (leitura histórica preservada: `"Vermelho" -> "Laranja"`, `"Preto"/"Laranja"/"Verde"` literais), mantendo 100% do histórico e rankings intactos sem modificar o banco.
- **[Testes existentes quebrando com mudança de `<select>` para `PlayerSelect` e 4 cores]** → Cada fatia atualiza os testes unitários e E2E da área correspondente no mesmo PR, mantendo a `dev` sempre verde.
- **[Atribuição de cor durante `InProgress` vs `Completed`]** → Permitir atribuir/alterar cor até antes de `Completed` garante flexibilidade no gramado sem alterar o histórico de rodadas já fechadas.

## Migration Plan

1. Executar migração EF Core estritamente aditiva (apenas nova coluna `MatchTeams.Color` nullable, sem alterar nenhum registro existente).
2. Deploy da API antes ou junto da Web: novos campos (`Color`, `PhotoUrl`, `BestPlayerIds`, `BestGoalkeeperIds`, `ActiveTeamColors`) são 100% aditivos e retrocompatíveis.
3. **Rollback**: código de aplicação reverte via `git revert`; coluna `Color` nullable não quebra versões anteriores da API e nenhum dado histórico foi modificado.
