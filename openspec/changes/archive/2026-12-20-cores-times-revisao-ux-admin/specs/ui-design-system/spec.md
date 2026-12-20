# Spec Delta: ui-design-system

## MODIFIED Requirements

### Requirement: Tokens semânticos do tema escuro
O app SHALL expor as cores apenas por tokens semânticos (`bg-page`, `surface`, `surface-subtle`, `surface-raised`, `surface-selected`, `text-*`, `border-*`, `action-*`, `success/warning/danger/info-*`, `team-*` incluindo `team-red`, `team-red-text`, `team-green`, `team-green-text`, `team-orange`, `team-orange-text` e `team-black`, `podium-*`, `scrim`) com os valores do design system. Telas MUST NOT usar valores hexadecimais literais nem os aliases Material 3 antigos.

#### Scenario: Fundo e card usam os valores do design system
- **WHEN** qualquer tela autenticada é renderizada
- **THEN** o `body` tem fundo `#0A0A0B` e os cards têm fundo `#1C1C20` com borda `#3A3A41` e raio 16 px

#### Scenario: Nenhum literal de cor nas telas
- **WHEN** o teste estático varre `apps/web/src/app` e `apps/web/src/components`
- **THEN** não encontra classes com cor arbitrária (`bg-[#...]`, `text-[#...]`) nem nomes de alias Material 3 (`on-surface`, `surface-container*`, `pitch-green-container`)

#### Scenario: Tokens do time Vermelho com contraste AA
- **WHEN** elementos do time Vermelho usam `bg-team-red` e `text-team-red-text` sobre `surface`
- **THEN** o texto atende contraste WCAG AA e os tokens estão registrados em `globals.css` e `tailwind.config.ts`

## ADDED Requirements

### Requirement: Menu de linha em portal sem corte por overflow
O componente `RowMenu` ("⋯") SHALL renderizar seu popover em um portal no `document.body` com posicionamento fixo relativo ao botão acionador e camada de empilhamento acima de cards e listas (`z-index` elevado), invertendo a abertura para cima automaticamente quando não houver espaço suficiente abaixo na viewport.

#### Scenario: Menu da última linha em lista com overflow-hidden
- **WHEN** o admin abre o menu "⋯" do último mensalista na lista de Admin > Mensalistas (container com `overflow-hidden`)
- **THEN** todas as opções do menu (ex.: "Gerar Pix" e ação de cancelar abaixo) ficam totalmente visíveis e clicáveis, sem corte pelo container

#### Scenario: Fechamento acessível do menu em portal
- **WHEN** o menu "⋯" está aberto e o usuário pressiona Escape ou clica fora do menu
- **THEN** o menu fecha e, ao pressionar Escape, o foco retorna ao botão acionador

### Requirement: Seletor de jogador estilizado (single e multi)
O Design System SHALL oferecer o componente reutilizável `PlayerSelect` (modos `single` e `multi`) estilizado no tema escuro, exibindo para cada opção o avatar do jogador (foto ou iniciais), o nome, a bolinha da cor do time (com rótulo `sr-only`, sem texto redundante como "(Verde)"), subtítulo opcional de estatísticas e estado de seleção claro, operável por toque e teclado.

#### Scenario: Seleção única (Autor do gol)
- **WHEN** o componente `PlayerSelect` é usado em modo `single` e o usuário escolhe um jogador
- **THEN** o valor selecionado exibe avatar, nome e bolinha da cor do time no gatilho e o painel fecha automaticamente

#### Scenario: Seleção múltipla (Melhores da partida e Melhores goleiros)
- **WHEN** o componente `PlayerSelect` é usado em modo `multi` e o usuário marca dois jogadores
- **THEN** ambos ficam destacados com estado selecionado claro no painel e exibidos no resumo/chips do controle, permitindo desmarcar qualquer um deles ou deixar vazio ("Sem prêmio")
