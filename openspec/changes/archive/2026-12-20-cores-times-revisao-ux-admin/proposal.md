# Proposal: cores-times-revisao-ux-admin

Trilha: Completa
Orquestrador: agy · Revisor: Codex
Dependências novas: nenhuma
Migração: Apenas aditiva — coluna opcional `Color` (nullable) em `MatchTeams` para separar a identidade do time (`Time 1`/`Time 2`/`Time 3`) da cor de colete atribuída. Nenhuma alteração em registros históricos existentes.

## Why

O grupo passou a operar com 4 cores de colete disponíveis (Vermelho, Verde, Laranja e Preto, usando 3 por rodada) e precisa parametrizar as cores em vez de mantê-las fixas no código. Ao mesmo tempo, o uso real em campo revelou atritos de UX no dia de jogo e no painel admin: necessidade de montar/editar times manualmente sem obrigar sorteio, atribuir cores no gramado, corrigir quebras e sobreposições na súmula e no menu de mensalistas, substituir selects nativos por seletores de jogador no Design System (com suporte a múltiplos melhores) e revisar a hierarquia e os CTAs da Central do Admin.

## What Changes

### Parte A — Parametrização das cores dos times
- Catalogar 4 cores disponíveis no domínio e no Design System: **Vermelho**, **Verde**, **Laranja** e **Preto** (adicionando tokens `--team-red` e `--team-red-text` com contraste WCAG AA).
- Parametrizar as **3 cores ativas do grupo** em `GroupSettings` (`SettingsJson`), com padrão atual `["Vermelho", "Verde", "Laranja"]` e endpoint/UI para o admin alterar as 3 cores ativas dentre as 4 disponíveis.
- Preservar integralmente a leitura histórica atual para registros já salvos no banco (`MatchTeam.Color` nulo): `Name = "Vermelho"` legado continua lendo como `"Laranja"`, e `"Preto"`, `"Laranja"` e `"Verde"` seguem como estão, sem nenhum `UPDATE` em dados históricos. Novas atribuições gravam a cor explicitamente em `MatchTeam.Color`, onde **Vermelho**, **Verde**, **Laranja** e **Preto** são lidas como cores independentes.

### Parte B — Revisão de UX de Times, Súmula e Admin
1. **Defesas de pênalti (`SavesCounter`)**: trocar a pílula com o nome da cor por apenas a bolinha da cor (com texto acessível `sr-only`), evitando quebra de linha nos controles `- 0 +` com apelidos longos.
2. **Súmula ao vivo (`LiveTab`)**: remover `sticky` do botão `"Finalizar Partida #X e preparar #Y"`, deixando-o no fluxo normal ao fim da página para não cobrir os cards de jogadores.
3. **Menu "⋯" (`RowMenu`)**: renderizar o menu via portal (`createPortal`) com posicionamento fixo, `z-index` elevado e flip automático para cima quando próximo ao rodapé, evitando corte por `overflow-hidden` em Admin > Mensalistas e demais listas.
4. **Seletores de jogador no Design System (`PlayerSelect`)**: substituir `<select>` nativos em **Autor do gol** (seleção única), **Melhores da partida** (seleção múltipla) e **Melhores goleiros** (seleção múltipla) por componente no Design System com avatar/foto do jogador (com fallback de iniciais), bolinha da cor do time (sem texto redundante `(Verde)`) e estado de seleção claro — seguindo o protótipo no Stitch (`https://stitch.google.com/projects/18402809461993918489`). Estender API/domínio para múltiplos vencedores de Melhor da Partida e Melhor Goleiro, mantendo retrocompatibilidade com rodadas existentes.
5. **Times primeiro, cor depois + montagem/edição manual**: sorteio e criação passam a trabalhar com **Time 1, Time 2, Time 3**; admin pode sortear automaticamente **ou** montar times manualmente (alocando/movendo jogadores e definindo goleiro) e atribuir/alterar a cor de cada time (dentre as 4 cores disponíveis, sem duplicar cor) conforme os coletes decididos no gramado.
6. **Ocultar lista geral redundante após times definidos**: quando os times da rodada já estão confirmados (sorteados ou montados), não exibir novamente a lista geral aberta de confirmados na tela da partida (`/partida`), mantendo os times, a pelada ao vivo e a fila de espera.
7. **Central do Admin — CTAs e revisão de fluxo/ordem**: após os times definidos, tirar "Sortear times" do CTA principal amarelo e destacar **"Súmula ao vivo"** junto de **"Editar times"**; revisar a ordem e o fluxo dos blocos da Central do Admin para priorizar a operação da rodada no topo.
8. **Remover título "MÓDULOS DO GRUPO"**: apagar o cabeçalho `"MÓDULOS DO GRUPO"` na Central do Admin para melhorar a hierarquia visual dos agrupamentos.

## Capabilities

### New Capabilities
<!-- Nenhuma capability nova: todas as mudanças estendem capabilities existentes. -->

### Modified Capabilities
- `team-colors`: catálogo parametrizado de 4 cores (Vermelho, Verde, Laranja, Preto), configuração das 3 cores ativas do grupo, preservação exata da leitura histórica para registros legados (`Color == null`) com cores independentes nas novas atribuições (`Color != null`), e suporte a times sem cor atribuída (`Time 1`/`Time 2`/`Time 3`).
- `matchday-admin-ui`: criação/edição manual de times por Time 1/2/3 com atribuição de cor posterior, remoção de sticky na súmula ao vivo, bolinha sem texto em defesas de pênalti, seletores de jogador (single/multi) com foto e bolinha para autor do gol e múltiplos melhores da partida/goleiros.
- `match-registration-ui`: ocultação da lista geral de confirmados na tela da partida quando os times da rodada já estão definidos/confirmados.
- `admin-hub-ui`: revisão dos CTAs pós-definição de times ("Súmula ao vivo" + "Editar times" em destaque), revisão da ordem dos blocos da Central e remoção do título "MÓDULOS DO GRUPO".
- `ui-design-system`: tokens `--team-red` e `--team-red-text`, `RowMenu` em portal escapando de `overflow-hidden`, e novo componente `PlayerSelect` (single/multi) com avatar e bolinha de time.

## Visual Reference
- Board de Seletores (Item 4): https://stitch.google.com/projects/18402809461993918489 (4 telas: Autor do gol seleção única, Melhores da partida multi, Melhores goleiros multi, estados do componente; fotos ilustrativas).
- Demais ajustes (Itens 1, 2, 3, 5, 6, 7, 8): seguem os tokens e componentes do Design System atual (`openspec/specs/ui-design-system/spec.md`) e os 4 prints/áudio do Lucas de 19/12/2026.

## Out of Scope
- Suporte a quantidade de times diferente de 3 (continuam 3 times por pelada; a parametrização é das cores de colete).
- Upload ou edição de foto de perfil do jogador (o seletor usa `photoUrl` existente quando houver e fallback com iniciais quando ausente).
- Mudanças nas regras de pontuação, rankings de temporada além da inclusão da 4ª cor no gráfico/tabela de cores e contabilização de múltiplos prêmios.
- Alterações no fluxo de pagamento Pix ou regras de multa de cancelamento.

## Impact
- **API (.NET)**: `ThreeColorDraw`, `GroupSettings`, `MatchTeam`, `DrawService`, `RoundSheet`, `RoundResultService`, `MatchesController` (novos endpoints para configurar cores do grupo, montagem/edição manual de times e atribuição de cor por time; extensão retrocompatível de prêmios múltiplos), migração EF Core apenas aditiva (coluna nullable `Color` em `MatchTeams`).
- **Web (Next.js)**: `globals.css`, `tailwind.config.ts`, `lib/teams.ts`, `lib/rankings.ts`, `lib/roundStep.ts`, `lib/api.ts`, `components/admin/RowMenu.tsx`, `components/ui/PlayerSelect.tsx` (novo), `components/admin/live/SavesCounter.tsx`, `LiveTab.tsx`, `GameEditor.tsx`, `CloseDayTab.tsx`, `app/(app)/admin/sorteio/page.tsx`, `app/(app)/admin/page.tsx`, `app/(app)/partida/page.tsx`.
- **Risco e reversibilidade**: mudanças na Web e endpoints aditivos são reversíveis com `git revert`; a coluna `Color` em `MatchTeams` é nullable e aditiva (compatível com código anterior), sem nenhuma modificação em dados existentes.
