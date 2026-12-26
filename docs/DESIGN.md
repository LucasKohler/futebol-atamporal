# Design System — Futebol Atemporal

Fonte canônica: [`references/stitch-export-2026-12/design_system_futebol_atemporal.md`](../references/stitch-export-2026-12/design_system_futebol_atemporal.md) (Google Stitch, revisão de 03/12/2026). Jornada: [`jornada_do_usu_rio_futebol_atemporal.md`](../references/stitch-export-2026-12/jornada_do_usu_rio_futebol_atemporal.md). Movimento: [`anima_es_movimento_revis_o.md`](../references/stitch-export-2026-12/anima_es_movimento_revis_o.md). Telas: `references/stitch-export-2026-12/<tela>/code.html`.

Mudança OpenSpec que implementa este documento: `openspec/changes/redesign-stitch-dark-gold`.

Refino visual de 12/2026: projeto do Stitch "Futebol Atemporal — Refino visual (dez/2026)" (`9158218036007085522`), com 12 telas de referência. As regras dele estão na seção 6.

## 1. Atmosfera

Transmissão esportiva à noite: fundo quase preto, cards grafite e **um único acento dourado** que marca o que importa. A energia vem da tipografia condensada em itálico, não de muitas cores. Mobile first (375 px), legível na beira do campo, com uma mão e sol na tela. Só tema escuro.

## 2. Tokens (fonte: `apps/web/src/app/globals.css`)

Telas usam **só tokens semânticos** (classes Tailwind em `tailwind.config.ts`). Cor literal ou alias Material 3 em tela é barrado por `src/lib/designTokens.test.ts`.

| Papel | Token CSS | Classe Tailwind | Valor |
|---|---|---|---|
| Fundo da tela | `--bg-page` | `bg-page` | `#0A0A0B` |
| Card | `--surface` | `bg-card` | `#1C1C20` |
| Bloco de apoio | `--surface-subtle` | `bg-subtle` | `#121214` |
| Sobre o card | `--surface-raised` | `bg-raised` | `#27272C` |
| Selecionado | `--surface-selected` | `bg-selected` | `#2B2105` |
| Texto | `--text-primary/secondary/muted/placeholder` | `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-fg-placeholder` | `#F5F5F4`, `#C8C8D0`, `#A1A1AA`, `#8A8A94` |
| Texto da marca | `--text-brand` | `text-fg-brand` | `#FFC20E` |
| Texto sobre dourado | `--text-on-brand` | `text-fg-on-brand` | `#050506` |
| Borda | `--border-subtle`, `--border-control` | `border-line-subtle`, `border-line-control` | `#3A3A41`, `#6E6E78` |
| Foco | `--focus-ring` | `outline-focus` | `#FFDF5E` |
| Ação principal | `--action-primary` (+ `-pressed`) | `bg-action` | `#FFC20E` (`#F0A800`) |
| Perigo | `--action-danger` | `bg-action-danger` | `#DC2626` |
| Status | `--success/warning/danger/info-text` + `-bg` | `text-success bg-success-bg` etc. | verde, âmbar, vermelho, cinza sobre fundo tingido |
| Times | `--team-orange`, `--team-black`, `--team-green` (+ `-text`) | `bg-team-orange` etc. | `#FF6A13`, `#0A0A0A` (contorno claro), `#22C55E` |
| Pódio | `--podium-gold/silver/bronze` | `text-podium-gold` etc. | `#FFC20E`, `#C9CDD2`, `#F08C1A` |
| Véu | `--scrim` | `bg-scrim` | preto a 64% |

Elevação: `shadow-elevation-0..3`, `shadow-elevation-sheet`, `shadow-elevation-bar(-top)`, brilhos `shadow-glow-primary`, `shadow-glow-active`, `shadow-glow-brand-ring`. No máximo **um** elemento com `elevation-2`/brilho por tela.

Espaço e forma: grade de 4 px; margem lateral 24 px, padding de card 16 px, 20 px entre cards, 32 px entre seções. Raios: `rounded-badge` 8 (selos), `rounded-control` 12 (campos, números), `rounded-card` 16 (cards, folhas), `rounded-full` (botões, chips, abas). Alvos: `min-h-touch` 44 px; súmula `min-h-touch-game` 56 px.

## 3. Tipografia

| Família | Uso | Classe |
|---|---|---|
| Barlow Condensed 700/800 (normal e itálico) | logotipo, título de tela, placar, números, títulos de card | `font-display` + `text-display-*` |
| Inter | toda a interface | padrão (`font-sans`) |
| Permanent Marker | só pincelada de marca | `font-marker text-brush` |
| Roboto Mono | só código Pix | `font-mono text-code` |

Escala: `text-display-score` 47, `-screen` 33, `-hero` 32, `-stat` 26, `-card` 23, `-brand` 21, `-section` 19; `text-title-lg` 28, `text-title` 20, `text-subtitle` 16, `text-body-lg` 16, `text-body` 14, `text-body-strong`/`text-button` 14 semibold, `text-label` 12 semibold, `text-caption` 12, `text-overline` 10 ExtraBold maiúsculo.

## 4. Ícones

Material Symbols Outlined como SVG inline: `<Icon name="..." />` (`src/components/icons/Icon.tsx`). Os paths são gerados por `apps/web/scripts/gen-icons.mjs` só para os nomes usados — para um ícone novo, acrescente o nome na lista e rode `node scripts/gen-icons.mjs`. Emoji nunca é ícone de interface (só conteúdo, como prêmios).

## 5. Componentes (`src/components/ui`)

| Componente | Regra |
|---|---|
| `Button` (`primary`, `secondary`, `ghost`, `danger`, `game`) | Pílula ≥ 44 px. **Um primário por tela.** `danger` só dentro de confirmação. `buttonClass()` para `<Link>`. |
| `Chip` / `ChipGroup` | Filtros em uma linha só, com rolagem na horizontal (`.fa-rail`). Ativo com contorno e fundo dourado tingido (`bg-selected`) e `aria-pressed`; o dourado cheio fica para o CTA. |
| `TabRail` | Abas internas num trilho segmentado: a ativa é uma placa `bg-raised` com texto dourado. Rótulos de uma palavra. |
| `SectionTitle` | Título de seção em Barlow itálico 19 com traço dourado; `aside` à direita para contagem ou ação curta. |
| `StatusBadge` | Texto + fundo tingido; `dot` para "verificando", `pulse` para ênfase única. |
| `Card`, `Overline`, `ScreenTitle` | Card raio 16; `tone="hero"` (degradê e hachura `.fa-brand-surface`) só no card principal da tela; título de tela em Barlow itálico. |
| `StatGrid` / `StatCard` | Números num card só, com divisórias finas; rótulo em cima, valor em Barlow branco. `brand` só no número que pede atenção. |
| `Meter` | Barra fina de proporção (vagas, pagos, aproveitamento), sempre com o número escrito ao lado. |
| `Avatar`, `DateBlock` | Iniciais em círculo (decorativo) e folhinha com dia e mês da partida. |
| `PersonList` / `PersonRow` | Lista de pessoas num card só: posição, avatar, nome, apoio e uma ação. |
| `STATUS_TEXT` | Cor de status para texto dentro de linhas de lista, no lugar de um selo por linha. |
| `RankList` / `RankRow` | Card único com divisórias. Posição com empate ("1º, 1º, 3º"), selo "Você", líder com faixa dourada. Nome quebra linha. |
| `StickyTable` | Colunas curtas, rolagem horizontal com a 1ª coluna fixa. |
| `ConfirmDialog` | `alertdialog`, foco inicial na ação segura, Esc cancela. |
| `Sheet` | Folha inferior com véu, foco preso, fecha por Esc/véu/arrasto. |
| `ToastProvider` / `useToast` | Um toast por vez. |
| `EmptyState`, `Skeleton`, `SkeletonCard` | Estados vazio e carregando. |

## 6. Regras de ouro

- **Diária só após o jogo**: nenhuma tela mostra pagamento de diária antes de "Concluir dia".
- **3 cores fixas de time**: Laranja, Preto, Verde — cor de time é dado, nunca status. Não existe time Vermelho.
- **Um único CTA dourado por tela**; ações destrutivas atrás de menu ou confirmação.
- **Súmula de beira de campo**: alvos de 56 px, gol lançado tocando no jogador, Desfazer sempre visível, nada passa de 300 ms.
- **Um card por lista**: linhas com divisórias dentro de um card, nunca um card por item.
- **Um card em destaque por tela** (`tone="hero"`); selo só para o que foge do normal, o resto vira texto.
- **Telas estreitas (abaixo de 360 px)**: some o que é decorativo (avatar, ícone de botão em par) antes de cortar texto.
- **Sem cortes de texto**: rótulos e nomes quebram linha (sem `truncate`).
- **pt-BR**: "R$ 25,00", "Hoje · 20:00", "há 4 h", vírgula decimal.

## 7. Movimento

Tokens: `instant` 80, `fast` 120, `base` 200, `slow` 280, `exit` 160, `celebrate` 480, `ambient` 2400, `shimmer` 1400, `stagger` 40 ms; curvas `standard`, `enter`, `exit`, `emphasis` (só ≥ 200 ms). Helpers em `src/lib/motion.ts` (`transitionFor`, `cascadeDelays`, `shouldAnimateHero`). Regras: o dado muda antes da animação; saída mais rápida que entrada; `celebrate` só em Pix confirmado e Concluir dia; não animar números de ranking, timer do Pix nem listas longas; com `prefers-reduced-motion` tudo vira fade de 120 ms.
