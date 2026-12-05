# ui-design-system Specification

## Purpose

Define a identidade visual do app (tema escuro com acento dourado), seus tokens e as regras de composição que toda tela MUST seguir, conforme `references/stitch-export-2026-12/design_system_futebol_atemporal.md`.

## Requirements

### Requirement: Tokens semânticos do tema escuro
O app SHALL expor as cores apenas por tokens semânticos (`bg-page`, `surface`, `surface-subtle`, `surface-raised`, `surface-selected`, `text-*`, `border-*`, `action-*`, `success/warning/danger/info-*`, `team-*`, `podium-*`, `scrim`) com os valores do design system. Telas MUST NOT usar valores hexadecimais literais nem os aliases Material 3 antigos.

#### Scenario: Fundo e card usam os valores do design system
- **WHEN** qualquer tela autenticada é renderizada
- **THEN** o `body` tem fundo `#0A0A0B` e os cards têm fundo `#1C1C20` com borda `#3A3A41` e raio 16 px

#### Scenario: Nenhum literal de cor nas telas
- **WHEN** o teste estático varre `apps/web/src/app` e `apps/web/src/components`
- **THEN** não encontra classes com cor arbitrária (`bg-[#...]`, `text-[#...]`) nem nomes de alias Material 3 (`on-surface`, `surface-container*`, `pitch-green-container`)

### Requirement: Contraste mínimo dos pares de texto
Todo par texto/fundo definido pelos tokens SHALL ter contraste WCAG AA (4,5:1 para texto normal, 3:1 para texto ≥ 18 px ou negrito ≥ 14 px).

#### Scenario: Pares de status passam em AA
- **WHEN** o teste calcula o contraste de `success-text/success-bg`, `warning-text/warning-bg`, `danger-text/danger-bg`, `info-text/info-bg`, `text-on-brand/action-primary` e `text-muted/surface`
- **THEN** todos atingem pelo menos 4,5:1

### Requirement: Famílias tipográficas por papel
O app SHALL usar Barlow Condensed para títulos de tela, placar, números de estatística e logotipo; Inter para a interface; Permanent Marker só em pinceladas de marca; Roboto Mono só para códigos Pix. As escalas `display-*`, `title*`, `subtitle`, `body*`, `button`, `label`, `caption`, `overline` e `code` SHALL existir como utilitários.

#### Scenario: Título de tela em Barlow
- **WHEN** a tela Rankings é aberta
- **THEN** o título "RANKINGS" usa Barlow Condensed 800, 33 px, maiúsculas

#### Scenario: Código Pix em mono
- **WHEN** a folha do Pix exibe o código copia e cola
- **THEN** o código usa Roboto Mono 14/20

### Requirement: Ícones de linha, sem emoji como ícone de UI
Ícones de interface SHALL ser Material Symbols Outlined. Emoji MAY aparecer só como conteúdo (prêmios, medalhas) e MUST NOT ser o único rótulo de um controle ou de uma cor de time.

#### Scenario: Times sem emoji
- **WHEN** a lista de times da rodada é exibida
- **THEN** cada time aparece com um ponto/círculo na cor e o nome escrito, sem emoji

### Requirement: Um único CTA dourado por tela
Cada tela SHALL ter no máximo um botão primário dourado visível por vez, apontando a ação principal da etapa. Ações destrutivas MUST ficar em menu ou atrás de diálogo de confirmação.

#### Scenario: Home com um primário
- **WHEN** a Home está no estado "Inscrições abertas" e o jogador está confirmado
- **THEN** há exatamente um botão com estilo primário na tela e "Sair da lista" é um botão secundário que abre confirmação

### Requirement: Componentes base do design system
O app SHALL oferecer componentes reutilizáveis para: botão (primário pílula com `glow-primary`, secundário com contorno, fantasma, perigo só em confirmação; altura mínima 44 px), chip/filtro (ativo dourado com `glow-active`, pode quebrar linha), selo de status (raio 8, fundo tingido), card, StatCard, linha de lista/ranking (líder com faixa dourada à esquerda), tabela com primeira coluna fixa e rolagem horizontal, folha inferior e diálogo.

#### Scenario: Botão abaixo do alvo mínimo é rejeitado
- **WHEN** o teste de componentes renderiza cada variante de botão
- **THEN** todas têm altura mínima de 44 px e foco visível com anel `#FFDF5E`

#### Scenario: Tabela estreita rola mantendo a primeira coluna
- **WHEN** a tabela de cores é exibida em 320 px de largura
- **THEN** a tabela rola na horizontal e a coluna "Cor" permanece fixa

### Requirement: Textos sem corte e em pt-BR
Rótulos, subtítulos e nomes SHALL quebrar linha em vez de truncar com reticências. Valores SHALL seguir pt-BR: "R$ 25,00", "Hoje · 20:00", "há 4 h", vírgula decimal.

#### Scenario: Nome longo quebra linha
- **WHEN** um jogador tem apelido de 30 caracteres na lista da partida em 375 px
- **THEN** o nome aparece inteiro em duas linhas, sem `text-overflow: ellipsis`

### Requirement: Layout mobile first
As telas SHALL ser desenhadas para 375 px com margem lateral de 24 px, padding de card 16 px, 20 px entre cards e 32 px entre seções; em telas largas a coluna SHALL ficar centralizada sem rolagem horizontal da página.

#### Scenario: Sem rolagem horizontal
- **WHEN** qualquer rota é aberta em 320 px de largura
- **THEN** `document.documentElement.scrollWidth` não excede a largura da janela
