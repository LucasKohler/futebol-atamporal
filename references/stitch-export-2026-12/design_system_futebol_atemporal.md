---
name: Futebol Atemporal
description: App da pelada de quinta — lista, sorteio em três cores, súmula ao vivo, rankings e Pix. Mobile first, tema escuro com dourado.
source: "Figma 'Futebol Atemporal — Design das telas' (variáveis e estilos lidos em 03/12/2026)"
theme: dark
colors:
  # Primitivos
  ink-1000: "#050506"
  ink-950: "#0A0A0B"
  ink-900: "#121214"
  ink-850: "#1C1C20"
  ink-800: "#27272C"
  ink-700: "#3A3A41"
  ink-600: "#6E6E78"
  gray-500: "#8A8A94"
  gray-400: "#A1A1AA"
  gray-300: "#C8C8D0"
  gray-200: "#D4D4D8"
  gray-50: "#F5F5F4"
  white: "#FFFFFF"
  black: "#0A0A0A"
  gold-300: "#FFDF5E"
  gold-500: "#FFC20E"
  gold-600: "#F0A800"
  gold-700: "#C98500"
  gold-950: "#2B2105"
  orange-400: "#FFA94D"
  orange-500: "#F08C1A"
  orange-600: "#FF6A13"
  orange-950: "#2E1B07"
  silver-300: "#C9CDD2"
  green-400: "#4ADE80"
  green-500: "#22C55E"
  green-950: "#0D2617"
  red-400: "#F87171"
  red-500: "#DC2626"
  red-950: "#2D1113"
  # Semânticos (as telas usam só estes)
  bg-page: "#0A0A0B"            # ink-950
  surface: "#1C1C20"            # ink-850 — cards
  surface-subtle: "#121214"     # ink-900 — blocos de apoio, StatCards
  surface-raised: "#27272C"     # ink-800 — elementos sobre cards
  surface-selected: "#2B2105"   # gold-950 — item/aba selecionada
  text-primary: "#F5F5F4"       # gray-50
  text-secondary: "#C8C8D0"     # gray-300
  text-muted: "#A1A1AA"         # gray-400
  text-placeholder: "#8A8A94"   # gray-500
  text-on-brand: "#050506"      # ink-1000 — texto sobre dourado
  text-on-color: "#FFFFFF"
  text-brand: "#FFC20E"         # gold-500
  border-subtle: "#3A3A41"      # ink-700
  border-control: "#6E6E78"     # ink-600
  focus-ring: "#FFDF5E"         # gold-300
  action-primary: "#FFC20E"     # gold-500
  action-primary-pressed: "#F0A800"
  action-danger: "#DC2626"
  brand-highlight: "#FFDF5E"
  brand-deep: "#C98500"
  glow-brand: "#FFC20E61"
  success-text: "#4ADE80"
  success-bg: "#0D2617"
  warning-text: "#FFA94D"
  warning-bg: "#2E1B07"
  danger-text: "#F87171"
  danger-bg: "#2D1113"
  info-text: "#D4D4D8"
  info-bg: "#27272C"
  scrim: "#000000A3"
  team-orange: "#FF6A13"
  team-orange-text: "#FFA94D"
  team-black: "#0A0A0A"
  team-green: "#22C55E"
  team-green-text: "#4ADE80"
  podium-gold: "#FFC20E"
  podium-silver: "#C9CDD2"
  podium-bronze: "#F08C1A"
  # Aliases padrão
  primary: "#FFC20E"
  on-primary: "#050506"
typography:
  display-score:   { fontFamily: "Barlow Condensed", fontWeight: 800, fontSize: 47px, lineHeight: 47px }
  display-screen:  { fontFamily: "Barlow Condensed", fontWeight: 800, fontSize: 33px, lineHeight: 34px, letterSpacing: 0.5px }
  display-card:    { fontFamily: "Barlow Condensed", fontWeight: 700, fontSize: 23px, lineHeight: 26px, letterSpacing: 1px }
  display-hero:    { fontFamily: "Barlow Condensed", fontWeight: 800, fontSize: 32px, lineHeight: 32px, letterSpacing: 0.5px }
  display-brand:   { fontFamily: "Barlow Condensed", fontWeight: 800, fontSize: 21px, lineHeight: 24px, letterSpacing: 2px }
  display-stat:    { fontFamily: "Barlow Condensed", fontWeight: 800, fontSize: 26px, lineHeight: 28px }
  brush:           { fontFamily: "Permanent Marker", fontWeight: 400, fontSize: 42px, lineHeight: 44px, letterSpacing: 1px }
  title-lg:        { fontFamily: "Inter", fontWeight: 600, fontSize: 28px, lineHeight: 36px, letterSpacing: -0.28px }
  title:           { fontFamily: "Inter", fontWeight: 600, fontSize: 20px, lineHeight: 28px }
  subtitle:        { fontFamily: "Inter", fontWeight: 600, fontSize: 16px, lineHeight: 24px }
  body-lg:         { fontFamily: "Inter", fontWeight: 400, fontSize: 16px, lineHeight: 24px }
  body:            { fontFamily: "Inter", fontWeight: 400, fontSize: 14px, lineHeight: 20px }
  body-strong:     { fontFamily: "Inter", fontWeight: 600, fontSize: 14px, lineHeight: 20px }
  button:          { fontFamily: "Inter", fontWeight: 600, fontSize: 14px, lineHeight: 20px }
  label:           { fontFamily: "Inter", fontWeight: 600, fontSize: 12px, lineHeight: 16px, letterSpacing: 0.6px }
  caption:         { fontFamily: "Inter", fontWeight: 400, fontSize: 12px, lineHeight: 16px, letterSpacing: 0.6px }
  overline:        { fontFamily: "Inter", fontWeight: 800, fontSize: 10px, lineHeight: 12px, letterSpacing: 0.5px }
  code:            { fontFamily: "Roboto Mono", fontWeight: 400, fontSize: 14px, lineHeight: 20px }
spacing: { space-1: 4px, space-2: 8px, space-3: 12px, space-4: 16px, space-5: 20px, space-6: 24px, space-8: 32px }
rounded: { sm: 8px, md: 12px, lg: 16px, full: 999px }
sizing: { touch-min: 44px, touch-game: 56px, icon-md: 20px, screen-width: 375px }
elevation:
  "0": "inset 0 1px 0 #FFFFFF0A"
  "1": "0 12px 28px -8px #00000080, inset 0 1px 0 #FFFFFF0D"
  "2": "0 18px 40px -10px #00000099, 0 0 40px -6px #FFC20E1A"
  "3": "0 24px 56px -12px #000000B2, inset 0 1px 0 #FFFFFF0F"
  sheet: "0 -16px 40px -6px #000000B2, inset 0 1px 0 #FFFFFF12"
  bar: "backdrop-blur 24px, 0 -10px 30px #0000008C"
  bar-top: "backdrop-blur 20px, 0 8px 24px #00000080"
  glow-primary: "0 8px 22px -6px #FFC20E61, inset 0 1px 0 #FFFFFF73, inset 0 -2px 0 #0000002E"
  glow-active: "0 6px 18px -2px #FFC20E73, inset 0 1px 0 #FFFFFF66"
  glow-brand-ring: "0 16px 30px -6px #000000B2, 0 0 24px #FFC20E59"
motion:
  instant: { duration: 80ms, timingFunction: "cubic-bezier(0.2, 0, 0, 1)" }
  fast: { duration: 120ms, timingFunction: "cubic-bezier(0.2, 0, 0, 1)" }
  base: { duration: 200ms, timingFunction: "cubic-bezier(0.2, 0, 0, 1)" }
  slow: { duration: 280ms, timingFunction: "cubic-bezier(0.2, 0, 0, 1)" }
  exit: { duration: 160ms, timingFunction: "cubic-bezier(0.3, 0, 1, 1)" }
  celebrate: { duration: 480ms, timingFunction: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
---

# Design System: Futebol Atemporal

## 1. Tema visual e atmosfera

Um app de pelada com cara de transmissão esportiva à noite: fundo quase preto, cards grafite e **um único acento dourado** que marca o que importa. A energia vem da tipografia condensada em itálico (como camisa de time e placar de estádio), não de muitas cores. A densidade é média: cards bem separados, uma ação principal por tela, tudo legível na beira do campo, com uma mão e sol na tela.

Identidade do grupo: **amarelo, preto e cinza**. O dourado é a marca; preto e grafite são o palco; cinzas são o texto de apoio.

## 2. Cores e papéis

- **Fundo da tela** `bg-page` #0A0A0B — preto profundo, nunca preto puro em cards.
- **Cards** `surface` #1C1C20 com borda fina `border-subtle` #3A3A41 e raio 16 px. Blocos internos usam `surface-subtle` #121214 ou `surface-raised` #27272C.
- **Texto** `text-primary` #F5F5F4 (off-white), `text-secondary` #C8C8D0, `text-muted` #A1A1AA para datas e rótulos.
- **Ação principal** `action-primary` #FFC20E (dourado) com texto `text-on-brand` #050506 e o brilho `glow-primary`. Pressionado: #F0A800. Só um botão dourado por tela.
- **Destaque de marca em texto** `text-brand` #FFC20E — palavras-chave de títulos ("FUTEBOL **ATEMPORAL**", "ARTILHEIRO DE **NOVEMBRO**").
- **Status** sempre em selo de texto + fundo escuro tingido: sucesso #4ADE80 sobre #0D2617 (Pago, Confirmado), atenção #FFA94D sobre #2E1B07 (Pendente), erro #F87171 sobre #2D1113 (Atrasada, Expirado), info #D4D4D8 sobre #27272C.
- **Times** — as cores são dados, nunca decoração nem status. Os três times são **Laranja** #FF6A13, **Preto** #0A0A0A (desenhado como círculo com contorno claro, porque o fundo é escuro) e **Verde** #22C55E. Não existe time Vermelho.
- **Pódio** ouro #FFC20E, prata #C9CDD2, bronze #F08C1A.
- **Véu** atrás de folhas e diálogos: `scrim` preto a 64%.

## 3. Tipografia

- **Barlow Condensed** (ExtraBold/Bold, às vezes itálico) para tudo que é "esportivo": logotipo, título da tela em maiúsculas ("RANKINGS", 33 px), nome do jogador no hero ("LUCAS 7", 32 px itálico), placar (47 px), números de estatística (26 px) e títulos de card (23 px).
- **Inter** para toda a interface: corpo 14/20, subtítulo 16/24 semibold, botões 14 semibold, selos 12 semibold com espaçamento 0,6, sobretítulos 10 px ExtraBold em maiúsculas ("GOLS NO MÊS", "INSCRIÇÕES ABERTAS").
- **Permanent Marker** só como pincelada de marca, nunca em texto de interface.
- **Roboto Mono** só para códigos (Pix copia e cola).

## 4. Componentes

- **Cabeçalho**: avatar redondo com anel dourado (`glow-brand-ring`), logotipo "FUTEBOL ATEMPORAL" em Barlow itálico (segunda palavra dourada) e sino de notificações com contador vermelho.
- **Hero do jogador** (Home): card com borda dourada em degradê, iniciais num círculo dourado, saudação em sobretítulo dourado ("BOM DIA,"), nome em Barlow itálico grande, selo "Jogador · Linha", número da camisa gigante como marca d'água à direita e três estatísticas em linha separadas por divisórias (número dourado em Barlow + rótulo overline).
- **Card de próxima ação**: sobretítulo de estado, selo de contexto ("Lista cheia · 2 na fila"), título em Barlow, linha de data/local em `text-muted`, frase de status e **um** botão dourado em pílula de largura cheia.
- **Botões**: pílula (`radius-full`), altura mínima 44 px. Primário dourado com brilho; secundário com contorno `border-control` e texto claro; fantasma só texto. Perigo só dentro de confirmação.
- **Chips/filtros**: pílulas menores com contorno; o ativo fica dourado com texto escuro (`glow-active`). Podem quebrar em duas linhas.
- **Selos de status**: raio 8, texto `label`, fundo tingido escuro.
- **Listas e rankings**: linhas em cards escuros; o líder ganha faixa dourada à esquerda e fundo com degradê dourado suave; troféu/medalha como ícone, números alinhados à direita em dourado.
- **Tabelas**: colunas curtas (V, VP, E, D, Gols); cor do time como ponto antes do nome; se não couber, rola na horizontal com a primeira coluna fixa.
- **Súmula ao vivo**: placar em Barlow 47, alvos de toque de 56 px por jogador (o gol é lançado tocando em quem marcou), botão de desfazer visível.
- **Folha do Pix**: sobe do rodapé com `elevation-sheet` e `scrim`, QR + código em Roboto Mono + botão copiar.
- **Navegação inferior**: 4 itens (Início, Partida, Rankings, Perfil), ícone de linha + rótulo overline; o ativo é um ícone dentro de uma pílula dourada e rótulo dourado. Barra com desfoque de fundo (`elevation-bar`).

## 5. Layout

- Mobile first em 375 px; margem lateral de 24 px (`space-6`), padding de card 16 px, 20 px entre cards, 32 px entre seções.
- Grade de 4 px. Raios: 8 selos, 12 campos e cards de número, 16 cards e folhas, pílula para botões, chips e abas.
- Sombra só indica camada: no máximo um elemento com `elevation-2`/glow por tela, que é o que puxa o olho.
- Ícones de linha em toda a interface; emoji só em conteúdo (prêmios, medalhas).
- Textos em português do Brasil: "R$ 25,00", "Hoje · 20:00", "há 4 h", vírgula decimal.

## 6. Notas para gerar telas no Stitch

Use nos prompts: *"tema escuro esportivo, fundo #0A0A0B, cards grafite #1C1C20 com borda #3A3A41 e raio 16, acento único dourado #FFC20E, títulos em Barlow Condensed ExtraBold itálico em maiúsculas, interface em Inter, botões em pílula dourados com brilho suave, selos de status escuros tingidos, navegação inferior com item ativo em pílula dourada"*.

Evite: degradês azul/roxo, fundo branco, várias cores de destaque na mesma tela, time vermelho, mais de um botão dourado por tela, emoji como ícone de título, cards com borda colorida só à esquerda (exceto o líder do ranking).

Movimento (para o código, o Stitch gera estático): toques em 80 ms, trocas em 200 ms com `cubic-bezier(0.2, 0, 0, 1)`; nada na súmula passa de 300 ms; comemoração (gol, Pix confirmado) em 480 ms; respeitar `prefers-reduced-motion`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
