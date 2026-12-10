Orquestrador: Claude · Revisor: Gemini

## Why

Depois do deploy gratuito (Vercel + Cloud Run com min-instances 0), o uso real no celular mostrou um app que funciona, mas não parece nativo:

- Troca de tela mostra "Carregando…" solto ou spinner.
- O sino e o card de avisos piscam.
- A barra do Android fica verde.
- O banner "Instale o app" encosta no card do jogador.
- A pelada aparece como "Pelada de quinta" num grupo que joga no sábado.
- O admin navega por chips ("balões") que não existem no protótipo do Stitch.

Esta change junta tudo o que é fluidez, reatividade e acabamento visual pós-deploy numa entrega só, fiel ao projeto original do Stitch.

## What Changes

**Identidade PWA**
- Novos ícones do app (512, maskable 512, 192, apple-touch 180 e badge mono 96), conforme o protótipo A.
- `theme_color` e `background_color` do manifesto passam a `#0A0A0B`. Junto vem a meta `theme-color` no layout, e a barra de navegação do Android deixa de ficar verde.

**Banner de instalar**
- Fica compacto, com 16 px de respiro acima do hero (protótipo B).
- Não desloca o layout quando aparece.

**Nome da pelada**
- Campo "Nome da pelada" em Aberturas da lista (protótipo C). A API já aceita `Title`.
- Vazio significa "Pelada de <dia do jogo>", calculado pelo dia configurado.
- Some todo "Pelada de quinta" fixo: home, fila, login e o card da Central.

**Avisos no celular**
- O card tem 4 estados: carregando (skeleton), Desativado, Ativado e Indisponível ("Desligado no servidor"). Isso vale no Perfil e na Central de avisos (protótipo D).
- O selo fica numa linha abaixo do título.
- O card não pisca: reserva espaço desde o primeiro frame.

**Navegação do admin**
- As telas de módulo perdem os chips com todos os módulos. Ficam a trilha "Admin › <módulo>", o título e a descrição.
- A navegação entre módulos passa a ser a lista "MÓDULOS DO GRUPO" da Central, em linhas agrupadas por RODADA SEMANAL, PESSOAS, FINANCEIRO e GRUPO (protótipo E).
- Continuam os chips de abas internas que o Stitch mostra (ex.: Financeiro).

**Fluidez**
- `AppShell` persistente num layout compartilhado. O cabeçalho, o sino e a barra inferior não remontam a cada tela, e a cápsula dourada desliza.
- Skeletons com `shimmer` no lugar de "Carregando…" e do spinner do admin.
- Cache em memória por sessão, no estilo stale-while-revalidate: a tela revisitada aparece na hora e atualiza em segundo plano.
- `me()` e o grupo atual são buscados em paralelo.
- `fetch` ganha timeout e uma nova tentativa em GET.
- Aquecimento do Cloud Run via `/health` ao abrir o app.
- Espaço reservado para cards assíncronos, para acabar com os saltos de layout na home.

**Revisão de fidelidade**
- Revisão de UI/UX pelo Gemini (agy) contra o projeto original do Stitch e os protótipos desta change, prevista nas tasks.

### Fora de escopo

- `min-instances` > 0 no Cloud Run, porque tem custo.
- Cache offline no service worker.
- Ligar o push no servidor (chaves VAPID e segredos). É passo do Lucas e não depende desta change; o app só passa a mostrar o estado "Indisponível" corretamente.
- Telas novas além dos protótipos A–E.
- Mudanças de API, exceto o que já existe (`Title`, `/health`).

### Referência visual

- `openspec/changes/ux-fluidez-pos-deploy/prototipos/` (A–E, `.html` e `.png`), feitos no projeto original do Stitch `8916079698125719557` com o design system dele.
- As telas originais do mesmo projeto continuam sendo a referência das demais telas.

## Capabilities

### New Capabilities
- `app-performance`: carregamento e fluidez. Inclui shell persistente, skeletons, cache por sessão, chamadas paralelas, timeout/retry, aquecimento da API e ausência de saltos de layout.
- `pwa-identity`: ícones do app, cores do manifesto e meta `theme-color`, e o banner de instalação.

### Modified Capabilities
- `app-navigation`: a trilha do admin deixa de ter chips de módulos. Também entram os estados do card de push na Central de avisos.
- `player-profile-ui`: estados do card "Avisos no celular" sem flash.
- `registration-openings`: campo "Nome da pelada" e nome padrão pelo dia do jogo.
- `auth-experience`: o subtítulo do login usa o nome da pelada em vez de "Pelada de quinta".
- `admin-hub-ui`: "MÓDULOS DO GRUPO" em linhas agrupadas como única navegação entre módulos, e o card da partida com o nome da pelada.
- `ui-motion`: skeleton como estado padrão de carregamento, cobrindo também o admin.

## Impact

**Web (`apps/web`)**
- Arquivos:
  - `src/app/manifest.ts` e `src/app/layout.tsx`;
  - `public/icons/*`;
  - `components/pwa/InstallAppBanner.tsx` e `components/AppShell.tsx`;
  - `components/notifications/*` (`PushToggle`, `NotificationBell`);
  - `components/admin/AdminShell.tsx` e `AdminModuleNav`/`AdminTabs`;
  - `lib/api.ts`, `lib/useSession` e `lib/notifications.ts`.
- Páginas: `page.tsx`, `perfil`, `avisos`, `partida`, `rankings`, `login`, `admin/*` (com `aberturas`, `fila` e a Central).
- Haverá um layout compartilhado novo e componentes de skeleton.
- Testes:
  - os de páginas que esperam "Pelada de quinta" ou "Carregando…";
  - novos testes de cache, timeout, estados de push e nome padrão.

**API (`apps/api`)**
- Sem mudança de contrato.
- Se faltar, só um teste cobrindo que `Title` vazio vira `null`, já que a regra existe em `RegistrationScheduleService`.

**Produção**
- Mudam os ícones e a cor do manifesto. Quem já instalou o app pode precisar reinstalar para ver o ícone novo.
- Não há mudança de infraestrutura nem de custo.
