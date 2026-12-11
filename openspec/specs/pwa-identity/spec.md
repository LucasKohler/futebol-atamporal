# pwa-identity Specification

## Purpose

Dar ao app instalado a identidade visual do design system: ícones próprios, cores do sistema operacional coerentes com o fundo `#0A0A0B` e um convite de instalação que não atrapalha a home.

## Requirements

### Requirement: Ícones do app
O manifesto SHALL declarar os ícones do protótipo A: 192 e 512 (`purpose: any`), maskable 512 com a arte dentro da zona segura de 80%, o `apple-touch-icon` 180 referenciado no layout e o badge monocromático 96 usado nas notificações push.

#### Scenario: Manifesto com ícones
- **WHEN** o navegador lê `/manifest.webmanifest`
- **THEN** encontra os ícones 192, 512 e maskable 512 com os tamanhos e `purpose` corretos, e os arquivos respondem 200

#### Scenario: Badge da notificação
- **WHEN** o service worker exibe uma notificação push
- **THEN** usa `/icons/badge-96.png` como badge

### Requirement: Cores do sistema
O manifesto SHALL usar `theme_color` e `background_color` `#0A0A0B`, e o layout SHALL declarar `themeColor` `#0A0A0B` no viewport. Assim, barra de status, barra de navegação do Android e splash ficam escuras.

#### Scenario: Barra do Android escura
- **WHEN** o app instalado abre no Android
- **THEN** a barra de navegação e a barra de status usam `#0A0A0B`, não verde

### Requirement: Banner de instalação
Na home, o banner "Instale o app" SHALL ser compacto (ícone, título, uma linha de apoio, ação e fechar) e ficar acima do hero com 16 px de distância, conforme o protótipo B. Ele SHALL aparecer sem deslocar conteúdo já visível. Fechado ou com o app em modo standalone, MUST NOT aparecer.

#### Scenario: Respiro do hero
- **WHEN** o banner aparece na home em 375 px
- **THEN** há 16 px entre a borda inferior do banner e o card do jogador

#### Scenario: Standalone
- **WHEN** o app roda em modo standalone
- **THEN** o banner não é renderizado
