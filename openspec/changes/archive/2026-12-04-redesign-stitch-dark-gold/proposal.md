Orquestrador: Claude · Revisor: Codex

# Proposal

## Why

O app foi construído sobre a primeira exportação do Stitch ("PitchPerfect Elite": tema claro, verde/azul, Material 3, time Vermelho). O redesenho feito no Google Stitch em 03/12/2026 redefine a identidade do grupo (amarelo, preto e cinza, com cara de transmissão esportiva à noite), reorganiza a jornada semanal em 6 etapas e especifica movimento e microinterações para cada momento crítico (súmula na beira do campo, Pix, sorteio). Hoje o app diverge dessa referência em tema, tipografia, cores de time, hierarquia de ações, telas de configuração da lista e estados de feedback. Esta proposta alinha produto e referência de uma vez, para que as próximas features nasçam no padrão novo.

Referência visual: `references/stitch-export-2026-12/` (31 telas em `*/code.html`, mais `design_system_futebol_atemporal.md`, `jornada_do_usu_rio_futebol_atemporal.md` e `anima_es_movimento_revis_o.md`).

## What Changes

**Fundação visual e de movimento**
- **BREAKING (visual)**: tema escuro único. Tokens novos (`ink-*`, `gold-*`, semânticos `bg-page #0A0A0B`, `surface #1C1C20`, `action-primary #FFC20E` etc.), elevações com brilho dourado e `scrim` a 64%. Remove os aliases Material 3 e a paleta clara/verde/azul.
- Tipografia: Barlow Condensed (títulos, placar, números), Inter (interface), Permanent Marker (só marca), Roboto Mono (código Pix). Ícones: Material Symbols Outlined em toda a UI; emoji deixa de ser ícone de interface.
- Regras de ouro aplicadas a todas as telas: um único CTA dourado por tela, destrutivas atrás de confirmação, sem reticências em rótulos/nomes, cores de time nunca indicam status, alvos de 56 px na súmula.
- Motion: tokens `ambient` (2400 ms), `shimmer` (1400 ms) e `stagger` (40 ms) somados aos existentes; os 5 momentos de assinatura (luz do estádio no Hero, placar eletrônico, revelação das 3 camisas, cápsula dourada na navegação, celebração de Pix/Concluir dia); matriz de estados (skeleton, vazio, erro com tremor, offline); versão reduzida para `prefers-reduced-motion`; teto de 300 ms na súmula.

**Navegação e telas (jogador)**
- Cabeçalho novo (avatar com anel dourado, logotipo "FUTEBOL ATEMPORAL", sino com contador) e barra inferior de 4 itens com cápsula dourada deslizante, também para o admin.
- Central de avisos (`20`) como tela própria com "Marcar lidas" e ativação de push.
- Login, cadastro, configuração inicial e recuperação de acesso do admin (`01`, `02`, `24`, `24b`) no novo visual, com validação inline de senha.
- Home com Hero do jogador (estatísticas do mês) e 4 estados: inscrição aberta, dia de jogo, rodada fechada com diária pendente, diária atrasada (`03-P1..P4`).
- Partida do jogador (`04s`), Rankings em 4 abas (Artilharia, Cores e rodadas, Prêmios, Histórico) com filtros Mês/Ano, pódio e empates (`05`, `05b`, `21`–`23`), Perfil (`06`), Pagamentos e folha do Pix com estados verificando/confirmado/expirado (`07`, `07d`).

**Telas do admin**
- Central do admin com stepper de 4 etapas e módulos (`08`), Partida admin com lista/fila (`04a`), **Aberturas da lista** (nova) e **Reordenar fila** (nova), Sorteio 3 cores (`15`), Súmula ao vivo (`16b`), Checagem do dia (`17`), Fim e melhores (`18b`), Elenco & notas (`09`), Mensalidades, Diárias e Transações Pix (`10`–`12`), Notificações (`14`).

**Back-end**
- **BREAKING (dados)**: o time "Vermelho" passa a ser "Laranja" no domínio; migração converte sorteios, rodadas e estatísticas históricas.
- Agenda de aberturas recorrente por grupo (dia da semana + horário), "Abrir agora", limite de jogadores e toggle de promoção automática da fila.
- Multa por cancelamento após o horário-limite do dia do jogo, lançada como cobrança pagável por Pix.
- Endpoint de simulação de expiração de Pix, só em ambiente de teste (par do `simulate-approve`).

## Capabilities

### New Capabilities
- `ui-design-system`: tokens de cor, tipografia, ícones, elevação, componentes base e regras de ouro do tema escuro dourado.
- `ui-motion`: tokens de movimento, regras invioláveis, momentos de assinatura, estados do sistema e modo de menos movimento.
- `app-navigation`: cabeçalho, barra inferior, navegação do admin e central de avisos.
- `auth-experience`: telas de login, cadastro, configuração inicial e recuperação de acesso do admin.
- `player-home`: Hero do jogador e os estados da Home por etapa da semana.
- `match-registration-ui`: telas de lista e fila do jogador e do admin, inscrição de exceção e reordenação da fila.
- `registration-openings`: agenda recorrente de abertura da lista, abertura imediata, limite de vagas e promoção automática.
- `cancellation-fine`: multa por cancelamento após o horário-limite e sua cobrança.
- `team-colors`: as três cores de time (Laranja, Preto, Verde) no domínio, na migração de dados e na apresentação.
- `matchday-admin-ui`: sorteio, súmula ao vivo, checagem do dia e fechamento com melhores.
- `rankings-ui`: abas, filtros, pódio, empates e histórico.
- `player-profile-ui`: perfil, instalação do app, push e estatísticas pessoais.
- `payments-pix-ui`: pagamentos do jogador, folha do Pix e seus estados, financeiro do admin e simulação de expiração.
- `admin-hub-ui`: central do admin, elenco & notas e notificações do admin.

### Modified Capabilities
<!-- Nenhuma: o repositório ainda não tem specs em openspec/specs/. -->

## Fora de escopo

- Tema claro ou alternância de tema (o produto passa a ser só escuro).
- Layout desktop dedicado: o alvo é mobile 375 px; telas largas só centralizam a coluna.
- Vibração como confirmação única (é opcional, sempre com par visual).
- Mudar a duração da sessão: continua 28 dias (o texto da tela é ajustado para isso).
- Novos provedores de pagamento ou mudança no valor padrão das diárias/mensalidades.
- Pull-to-refresh nativo além do indicador descrito em `ui-motion`.
- Telas do Stitch não exportadas nesta revisão (ex.: `13`, `16`, `18`, `19`).

## Impact

- **Front-end (`apps/web`)**: `globals.css`, `tailwind.config.ts`, `layout.tsx` (fontes), todos os `app/**/page.tsx`, `components/**` (AppShell, AdminShell, Sheet, TabRail, live/*, pix/*, admin/*, notifications/*), `lib/teams.ts`, `lib/motion.ts`, `lib/homeStage.ts`. Testes Vitest e o E2E `jornada-principal.spec.ts` precisam de novos seletores/textos.
- **Back-end (`apps/api`)**: `ThreeColorDraw` e consumidores de cor; nova entidade/configuração de agenda de aberturas no grupo; política de multa e lançamento de cobrança; `MatchService`/`RegistrationService` (promoção condicional, abertura imediata, materialização da próxima partida); `PixPaymentService` (simulate-expire); migrações EF Core (SQLite e PostgreSQL).
- **API pública**: novos endpoints de agenda de aberturas, configuração de multa e `simulate-expire`; payloads de sorteio/rodada passam a usar "Laranja".
- **Docs**: `docs/DESIGN.md` substituído pelo design system novo; `docs/DOMAIN_RULES.md` (cores, multa, aberturas), `docs/API.md`, `docs/PRD.md`.
- **Dependências**: fontes via `next/font/google` (Barlow Condensed, Permanent Marker, Roboto Mono) e Material Symbols Outlined auto-hospedado ou via `next/font`; nenhuma lib de animação nova.
