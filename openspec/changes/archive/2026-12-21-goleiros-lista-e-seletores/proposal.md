Trilha: Completa
Orquestrador: agy · Revisor: Codex
Dependências novas: nenhuma
Migração: aditiva (PlayerProfile.PrimaryRole, Match.GoalkeeperLimit, MatchRegistration.Slot em SQLite e PostgreSQL)

# Proposal

## Why

Hoje todos os jogadores entram em uma única lista de confirmados e fila de espera, sem controle explícito de quem vai jogar no gol e sem distinguir jogadores cuja função principal é goleiro dos jogadores de linha aptos a quebrar um galho. Além disso, os seletores de jogadores e de opções em telas-chave ainda usam `<select>` nativo ou dropdown simples que fogem do novo padrão visual mobile-first projetado no Stitch.

## What Changes

- **Lista e fila próprias de goleiros na partida (`04s-G`, `04s-H`, `04a-G`):**
  - A lista de goleiros abre junto com a lista de linha (seguindo a mesma janela de mensalistas antes de avulsos), mas aparece como seção separada (`LISTA DE GOLEIROS`) com sua própria fila (`Fila de goleiros`).
  - Limites configuráveis pelos admins por partida e na configuração padrão do grupo, com padrão de **21 vagas de linha** e **4 vagas de goleiro** (separadas; não disputam as mesmas vagas).
  - Regra de **uma lista por vez**: um jogador não pode estar confirmado ou na fila de linha e na de goleiros simultaneamente.
  - Apenas jogadores marcados como `"Apto para o gol"` (`CanPlayGoalkeeper = true`) podem entrar na lista/fila de goleiros; quem não é apto vê o botão bloqueado com cadeado e explicação (`04s-H`).
  - Na tela do admin (`04a-G`), a gestão das duas listas usa as abas `Linha` e `Goleiros`, com contadores reais da partida, aviso quando faltarem goleiros para os 3 times e ação `"Inscrever goleiro"` filtrada a jogadores aptos.
  - **BREAKING (sorteio):** o sorteio de 3 cores passa a usar **exclusivamente** os confirmados da lista de goleiros para as vagas de gol; se faltar goleiro confirmado, o time fica sem goleiro e exibe o aviso correspondente, sem puxar jogador apto da lista de linha.
- **Função principal "Goleiro" em Elenco & Notas (`09-G`):**
  - Novo campo persistido no `PlayerProfile` (`PrimaryRole`: `Line` | `Goalkeeper`, padrão `Line`).
  - No card de edição em Elenco & Notas, dentro de `"Notas (0 a 10)"`, entra o controle `"Função principal: Linha | Goleiro"`.
  - Exige `"Apto para o gol"` ativo (`CanPlayGoalkeeper = true`), mas **permite** que o jogador escolha entrar na lista de linha se quiser (uma lista por vez).
  - Cards fechados do elenco exibem os selos `"Goleiro"` (para função principal goleiro) e `"Apto p/ gol"` (para apto de linha).
- **Seletores customizados mobile-first (`board-seletores`):**
  - Componente único reutilizável de seletor customizado (escolha única em folha inferior com busca e agrupamento opcional por time; multi-select com limite, contador `n/max`, chips removíveis, botão `"Confirmar (n)"`, e estados vazio, preenchido, foco e busca sem resultado), com acessibilidade `combobox`/`listbox`, teclado, foco visível e alvo mínimo de 44 px.
  - Migração de **todos** os `<select>` nativos do app: substituição da implementação interna de `components/ui/Select.tsx` (cobrindo automaticamente `admin/aberturas`, `admin/mensalistas`, `rankings` e `PixAdmin`) e migração direta de todos os `<select>` nas telas e componentes (`GameEditor.tsx`, `CloseDayTab.tsx`, `DayCheckTab.tsx`, `LiveTab.tsx`, `admin/registro/page.tsx`, `admin/sorteio/page.tsx`, `admin/notificacoes/page.tsx`, `partida/page.tsx` e `RegistrationControls.tsx`), zerando o uso de `<select>` nativo em `apps/web/src`.
- **Fidelidade visual obrigatória (390×844):**
  - Protótipos HTML/PNG copiados em `openspec/changes/goleiros-lista-e-seletores/prototipos/` como contrato visual da interface (`novas/04s-G`, `novas/04s-H`, `novas/04a-G`, `novas/09-G`, `seletores/board-seletores`).
  - Teste Playwright em 390×844 gerando capturas determinísticas lado a lado (protótipo vs implementação) para as 4 telas novas e as 4 telas do board de seletores, acompanhado de checklist de diferenças justificadas no PR.

### Fora de escopo

- Alteração de valores de mensalidade/diária ou regras financeiras específicas para goleiros.
- Novas cores de time ou alteração do número fixo de 3 times no sorteio.

## Capabilities

### New Capabilities
*(Nenhuma — todas as mudanças estendem capacidades já catalogadas em `openspec/specs/`.)*

### Modified Capabilities
- `match-registration-ui`: Lista e fila próprias de goleiros separadas na partida do jogador (`04s-G`, `04s-H`) e abas Linha/Goleiros na partida do admin (`04a-G`), limites configuráveis com padrão 21 linha + 4 goleiros, exclusividade de uma lista por vez e janela de mensalistas nas duas listas.
- `admin-hub-ui`: Controle `"Função principal: Linha | Goleiro"` no editor de Elenco & Notas (`09-G`), exigindo `"Apto para o gol"` e permitindo escolha de lista, além dos selos `"Goleiro"` e `"Apto p/ gol"` nos cards fechados.
- `matchday-admin-ui`: Sorteio de 3 cores usando exclusivamente confirmados da lista de goleiros (sem fallback da lista de linha) e adoção dos novos seletores customizados em folha inferior em "Autor do gol", "Melhores da partida" e "Melhores goleiros".
- `ui-design-system`: Especificação do componente reutilizável de seletor customizado (único e múltiplo) em folha inferior conforme `prototipos/seletores/board-seletores.html`.
- `visual-fidelity-review`: Prova visual obrigatória lado a lado em 390×844 para as 4 telas novas e as 4 telas do board de seletores, com dados de referência dos protótipos e checklist de diferenças no PR.

## Impact

- **Backend (`apps/api`):**
  - Entidades/Migrations (SQLite e PostgreSQL): `PlayerProfile.PrimaryRole`, `Match.GoalkeeperLimit` (padrão `4`), `Match.PlayerLimit` padrão atualizado para `21`, `GroupSettings.DefaultPlayerLimit = 21` e `DefaultGoalkeeperLimit = 4`, `MatchRegistration.Slot` (`Line` | `Goalkeeper`).
  - Domínio: `WaitlistLogic` (rebalance/place por slot), `ThreeColorDraw` (seleção de goleiros apenas a partir dos inscritos como goleiro), `RegistrationWindowPolicy` (aplicada a ambos os slots).
  - API/Contratos: `MatchDto`, `MatchDetailDto`, `RegistrationPlayerDto`, `JoinMatchRequest`, `AdminEnrollRequest`, `CreateMatchRequest`, `UpdateMatchRequest`, `PlayerProfile` DTOs/endpoints.
- **Frontend (`apps/web`):**
  - Componentes: novo/evoluído seletor customizado (`CustomSelect` / `PlayerSelect` / `Select.tsx`), `RegistrationControls`, `PlayerEditor`, telas `/partida`, `/admin/elenco`, `/admin/notificacoes`, `/admin/registro`, `/admin/sorteio`, `DayCheckTab`, `GameEditor`, `LiveTab` e `CloseDayTab`.
  - Ícones: atualizar `apps/web/scripts/gen-icons.mjs` com os Material Symbols usados nos protótipos HTML.
  - Testes: Vitest unitários/componentes, xUnit backend e Playwright visual fidelity em 390×844.
- **Dependências novas:** nenhuma.
- **Migração de banco:** aditiva com defaults seguros (`PrimaryRole = Line`, `GoalkeeperLimit = 4`, `Slot = Line` para inscrições existentes).
