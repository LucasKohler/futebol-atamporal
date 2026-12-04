# Tasks

Validador web: `cd apps/web && npm run lint && npm run typecheck && npm test && npm run build`. Validador API: `dotnet test apps/api/FutebolAtemporal.slnx`. REF visual: `references/stitch-export-2026-12/<tela>/code.html`.

## 1. Fundação: tokens, fontes e ícones

- [x] 1.1 [claude] Escrever testes estáticos em `apps/web/src/lib/designTokens.test.ts`: valores dos tokens semânticos, contraste AA dos pares de status/primário/muted, ausência de `bg-[#`/`text-[#` e de aliases Material 3 em `src/app` e `src/components` (com lista de exceções temporária que encolhe a cada grupo). Verificar: testes rodam e falham só pelos itens ainda não migrados.
- [x] 1.2 [opencode] Trocar os valores de `globals.css` pelos primitivos e semânticos do design system (`ink-*`, `gold-*`, `orange-*`, `surface-raised`, `podium-*`, `glow-*`, elevações, `scrim`), e adicionar `surface-raised`, `podium-*`, `team-orange*` ao `tailwind.config.ts`. REF: `design_system_futebol_atemporal.md` (front-matter). TESTES: 1.1 (parte de valores e contraste). ALVOS: `src/app/globals.css`, `tailwind.config.ts`. VALIDADOR: web.
- [x] 1.3 [claude] Carregar Barlow Condensed, Inter, Permanent Marker, Roboto Mono e Material Symbols Outlined via `next/font` em `layout.tsx`; criar a escala tipográfica (`display-*`, `title*`, `subtitle`, `body*`, `button`, `label`, `caption`, `overline`, `code`) no Tailwind. Verificar: build sem requisições a CDN em runtime e teste de snapshot do `<html>` com as variáveis de fonte.
- [x] 1.4 [claude] Criar `<Icon name>` (Material Symbols com `aria-hidden` e largura reservada) e substituir `NavIcon`/`AdminIcon`. Verificar: teste de componente e `grep` sem `NavIcon|AdminIcon` em `src`.
- [x] 1.5 [claude] Criar componentes base do design system em `src/components/ui/` (Button, Chip, StatusBadge, Card, StatCard, RankRow, StickyTable, Sheet, Dialog, Toast, EmptyState, Skeleton) com testes de alvo ≥ 44 px, foco visível e variantes. Verificar: testes Vitest dos componentes passam.
- [x] 1.6 [claude] Substituir `docs/DESIGN.md` pelo design system novo (tokens, tipografia, componentes, regras de ouro) e atualizar `docs/STITCH_EXPORT_AUDIT.md` apontando para `references/stitch-export-2026-12/`. Verificar: links do doc resolvem para arquivos existentes.

## 2. Motion

- [x] 2.1 [claude] Escrever testes de `lib/motion.ts`: teto de 300 ms na súmula, `staggerDelayMs` com 40 ms, `emphasis` só ≥ 200 ms, seleção da versão reduzida. Verificar: testes falham antes da implementação.
- [x] 2.2 [opencode] Adicionar tokens `ambient`, `shimmer`, `stagger` e os keyframes/classes da referência (`score-digit-up/down`, `team-flash-*`, `cascade-item`, `celebrate-pop/ring`, `field-shake`, `stadium-light`, `shimmer`, `verify-dot`, `menu-in`, `toast-in/out`, `row-move`) com o bloco `prefers-reduced-motion` trocando tudo por fade de 120 ms. REF: `anima_es_movimento_revis_o.md` §5. TESTES: 2.1. ALVOS: `globals.css`, `tailwind.config.ts`, `lib/motion.ts`. VALIDADOR: web.
- [x] 2.3 [claude] Implementar `useReducedMotion`, feedback de toque/hover global, Toast único por tela, faixa offline e Skeleton/EmptyState animados. Verificar: testes de componente com `matchMedia` mockado (reduzido e normal) e E2E disparando `offline`.

## 3. Navegação e shell

- [x] 3.1 [claude] Reescrever `AppShell` com cabeçalho (avatar com anel, logotipo, sino com contador e rótulo acessível) e barra inferior com cápsula deslizante e `safe-area`; `AdminShell` vira trilha "Admin › módulo" + abas dentro do mesmo shell; remover `AdminDrawer` (o `AdminConfirmButton` que ele exporta sai na 15.1, quando as telas que o usam já tiverem migrado para `ConfirmDialog`). Verificar: testes de `aria-current` por rota (incluindo `/admin/sorteio` → Partida) e E2E de navegação.
- [x] 3.2 [claude] Criar a rota `/avisos` (Central de avisos) com agrupamento por período, tempo relativo, "Marcar lidas", navegação ao destino e card de push. Verificar: testes de agrupamento/tempo relativo e E2E marcando todos como lidos.

## 4. Autenticação

- [x] 4.1 [opencode] Refazer `/login` e `/cadastro` no visual novo com validação inline, checklist de senha em tempo real e texto de sessão de 28 dias. REF: `01_login_refinada`, `02_cadastro_refinada`. TESTES: escrever antes em `login.test.tsx`/`cadastro.test.tsx` os cenários de `auth-experience` (envio vazio, erro da API, checklist, botão bloqueado). ALVOS: `src/app/login/page.tsx`, `src/app/cadastro/page.tsx`, `PasswordField.tsx`. VALIDADOR: web.
- [x] 4.2 [opencode] Refazer `/configuracao-inicial` com abas "Primeiro acesso" e "Esqueci a senha" preservando o celular entre abas. REF: `24_config_inicial_admin_refinada`, `24b_esqueci_a_senha_refinada`. TESTES: escrever antes os cenários de troca de aba e código inválido. ALVOS: `src/app/configuracao-inicial/page.tsx`. VALIDADOR: web.

## 5. Cores de time (API + web)

- [x] 5.1 [codex] Escrever testes de domínio e de migração: sorteio novo gera Laranja/Preto/Verde; banco semeado com "Vermelho" em `MatchTeams` migra para "Laranja" sem tocar nomes sem cor; leitura de "Vermelho" sai "Laranja". Verificar: testes falham antes da implementação.
- [x] 5.2 [codex] Implementar `ThreeColorDraw.Colors = ["Laranja","Preto","Verde"]`, normalização na leitura (`ColorOf`) e migração EF Core (SQLite e PostgreSQL). Verificar: testes de 5.1 passam e `dotnet test` verde.
- [x] 5.3 [claude] (era [opencode]; assumida: lib compartilhada por várias telas) Atualizar `lib/teams.ts` para Laranja/Preto/Verde sem emoji (marcador com contorno no Preto, neutro para legado) e todos os usos de `team-red`. REF: spec `team-colors`. TESTES: `teams.test.ts` com os cenários de apresentação. ALVOS: `src/lib/teams.ts`, componentes que usam `teamStyle`. VALIDADOR: web.
- [x] 5.4 [claude] Atualizar `docs/DOMAIN_RULES.md` e `docs/API.md` (cores). Verificar: `grep -ri vermelho docs apps/web/src` só retorna a nota de compatibilidade.

## 6. Home do jogador

- [x] 6.1 [claude] Escrever testes de `homePlan()` para P1–P4, prioridade dos cards, saudação por horário/dia de jogo e estatísticas do Hero (linha e goleiro, mês sem dados). Verificar: testes falham antes da implementação.
- [x] 6.2 [claude] Implementar Hero (com luz do estádio e entrada só na 1ª abertura da sessão), cards por etapa, diálogo de saída com prévia de multa e feedback de inscrição/promoção. REF: `03_p1..p4`. Verificar: testes de 6.1 e E2E da jornada principal atualizados passam.

## 7. Lista e fila

- [x] 7.1 [opencode] Refazer a Partida do jogador (`04s`): card da pelada, "Atualizar lista", confirmados, fila, times da rodada e tabela ao vivo com coluna fixa. REF: `04s_partida_do_jogador_refinada`. TESTES: escrever antes os cenários de `match-registration-ui` (elenco congelado, fila vazia, atualizar). ALVOS: `src/app/partida/page.tsx`, `components/live/*`. VALIDADOR: web.
- [x] 7.2 [opencode] (era [claude]; reskin com lógica existente) Refazer a Partida do admin (`04a`) com contadores, busca, menu "⋯" com confirmação, "+ Inscrever exceção" com rebaixamento quando cheia. Verificar: testes de componente dos cenários e E2E de inscrição de exceção.
- [x] 7.3 [claude] Criar a tela "Reordenar fila" (setas, salvar ordem com versão esperada, conflito, convidado na fila, animação `row-move`). REF: `nova_reordenar_fila_e_ajustes`. Verificar: testes de reordenação/conflito e E2E salvando nova ordem.

## 8. Aberturas da lista (API + web)

- [x] 8.1 [codex] Escrever contrato (`RegistrationScheduleSettings` em `GroupSettings`, `RegistrationSchedulePolicy`, DTOs e `IRegistrationScheduleService`; rotas `GET/PUT api/groups/{id}/registration-schedule` e `POST api/matches/{id}/open-now`; limite por partida segue no `PUT api/matches/{id}` existente) e testes: validação da agenda, próxima ocorrência no fuso, materialização idempotente e concorrente, agenda inativa, aviso único por janela, abrir agora, promoção automática ativa/inativa. Verificar: testes compilam e falham.
- [x] 8.2 [codex] Implementar `RegistrationScheduleService` (agenda no `GroupSettings`), colunas `ScheduleLocalDate`/`MonthlyOpenNotifiedAt`/`CasualOpenNotifiedAt` em `Match` com índice único (grupo + data local), migração, materialização (em `matches/upcoming` e via `BackgroundService` com `PeriodicTimer`, o que cobre a rodada concluída) e aviso por janela. Verificar: testes de 8.1 passam.
- [x] 8.3 [codex] (era [opencode]; assumida: o shell do worker não roda o validador da API) Implementar a promoção condicional (`AutoPromoteWaitlist`) em `RegistrationService.LeaveAsync`/`AdminRemoveAsync` conforme os testes de 8.1. REF: contrato de 8.1. TESTES: `RegistrationScheduleApiTests.Leaving_confirmed_player_promotes_queue_only_when_auto_promotion_is_on`. ALVOS: `RegistrationService.cs`. VALIDADOR: API.
- [x] 8.4 [claude] Criar a tela "Aberturas da lista" (abertura automática, mensalistas e avulsos, próxima abertura, Abrir agora com confirmação, vagas −/+, multa, promoção automática, "Salvar configuração"). REF: `nova_configurar_aberturas_da_lista`. Verificar: testes de componente e E2E salvando e reabrindo a agenda.
- [x] 8.5 [claude] Documentar agenda, materialização e limitação do Cloud Run em `docs/DOMAIN_RULES.md`, `docs/API.md` e `docs/ARCHITECTURE.md`. Verificar: rotas documentadas batem com o controller.

## 9. Multa por cancelamento (API + web)

- [x] 9.1 [codex] Escrever contrato (configuração da multa no grupo, `leaveFine` no detalhe da partida, `POST api/payments/multas/{id}/pix`, dispensa pelo admin) e testes de `CancellationFinePolicy` (antes/depois do limite, outro dia, fila, remoção pelo admin, partida cancelada, inativa, mensalista) e do fluxo Pix. Verificar: testes falham antes da implementação.
- [x] 9.2 [codex] Implementar entidade `CancellationFine`, migração, lançamento na saída, prévia no detalhe da partida, Pix e dispensa auditada. Verificar: testes de 9.1 passam.
- [x] 9.3 [claude] Exibir multas em Pagamentos do jogador, no diálogo de saída e no financeiro do admin (rótulo "Multa", dispensar com motivo). Verificar: testes de componente e E2E saindo após o limite em ambiente de teste.
- [x] 9.4 [claude] Documentar a regra da multa em `docs/DOMAIN_RULES.md` e `docs/PRD.md`. Verificar: doc cita limite, valor, exceções e dispensa.

## 10. Dia de jogo do admin

- [x] 10.1 [opencode] (era [claude]; reskin com lógica existente) Refazer Sorteio 3 cores (`15`): equilíbrio, troca por dois toques, cancelar, refazer, copiar lista, semente e revelação em cascata. Verificar: testes de troca/recalculo de médias e da cascata (atrasos 0/40/80 ms).
- [x] 10.2 [claude] Refazer Súmula ao vivo (`16b`): placar eletrônico, alvos de 56 px, flash na cor do time, gol contra, desfazer com toast, rollback em falha, painel de pênaltis e defesas. Verificar: testes de `AnimatedScore`/`LiveTab` (teto 300 ms, rollback) e E2E lançando e desfazendo gol.
- [x] 10.3 [opencode] Refazer Checagem do dia (`17`) no visual novo. REF: `17_checagem_do_dia_refinada`. TESTES: escrever antes o cenário de edição recalculando a tabela. ALVOS: `components/admin/live/DayCheckTab.tsx`, `GameEditor.tsx`. VALIDADOR: web.
- [x] 10.4 [claude] Refazer Fim e melhores (`18b`) com presença, prêmios com "Sem prêmio", resumo de diárias, diálogo "Concluir a pelada?" e celebração. Verificar: testes do resumo (avulsos x mensalistas) e E2E concluindo o dia.

## 11. Rankings

- [x] 11.1 [codex] Adicionar `all=true` ao endpoint de temporada (todo o histórico: rodadas, jogadores e gols; os totais saem dos dados). O ranking de prêmios do mês sai dos contadores `bestPlayer`/`bestGoalkeeper` que o endpoint já devolve. Verificar: teste de API do histórico geral.
- [x] 11.2 [claude] Escrever testes da posição com empate ("1º, 1º, 3º"), frase de liderança e estado na URL. Verificar: testes falham antes da implementação.
- [x] 11.3 [opencode] Implementar as 4 abas, chips Mês/Ano, pódio com cascata só na 1ª exibição, "Você", Cores e rodadas, Prêmios, Histórico com coluna fixa e rodapé de regras. REF: `05`, `05b`, `21`, `22`, `23`. TESTES: 11.2. ALVOS: `src/app/rankings/page.tsx`, `src/lib/season.ts`. VALIDADOR: web.

## 12. Perfil

- [x] 12.1 [opencode] Refazer o Perfil (`06`): identidade, atalhos, instalação por plataforma (oculto em standalone), push com estados, estatísticas, histórico e "Sair da conta". REF: `06_perfil_refinada`. TESTES: escrever antes os cenários de `player-profile-ui`. ALVOS: `src/app/perfil/page.tsx`, `PushToggle.tsx`, `InstallAppBanner.tsx`. VALIDADOR: web.

## 13. Pagamentos e Pix

- [x] 13.1 [codex] Implementar `POST api/payments/pix/{id}/simulate-expire` com a mesma guarda do `simulate-approve` e testes (modo simulado expira; fora dele 404). Verificar: `dotnet test` verde.
- [x] 13.2 [claude] Refazer Meus pagamentos (`07`) e a folha do Pix (`07d`) com estados verificando/confirmado/expirado, foco preso e retorno, timer só mudando de cor e "Simular expiração" em modo teste. Verificar: testes de `PixCheckout` para cada estado e E2E pagando e expirando em modo simulado.
- [x] 13.3 [opencode] Refazer o financeiro do admin (`10`, `11`, `12`): competência, cobrar pendentes, diárias com devolução e multas, transações e valores do grupo. REF: `10_mensalidades_admin_refinada`, `11_di_rias_da_rodada_refinada`, `12_transa_es_pix_refinada`. TESTES: escrever antes os cenários de `payments-pix-ui` (admin). ALVOS: `src/app/admin/mensalistas/page.tsx`, `components/admin/pix/PixAdmin.tsx`. VALIDADOR: web.

## 14. Central do admin, Elenco e Notificações

- [x] 14.1 [opencode] (era [claude]; reskin com lógica existente) Refazer a Central do admin (`08`) com stepper, primário por etapa, indicadores, modo simulador e módulos. Verificar: testes de `deriveRoundStep` para o primário por etapa.
- [x] 14.2 [opencode] Refazer Elenco & notas (`09`) com busca, chips com contagem e linhas. REF: `09_elenco_e_notas_refinada`. TESTES: escrever antes filtro de goleiros e busca vazia. ALVOS: `src/app/admin/elenco/page.tsx`, `PlayerEditor.tsx`, `lib/adminFilters.ts`. VALIDADOR: web.
- [x] 14.3 [opencode] Refazer Notificações do admin (`14`) com alcance, lembretes, comunicado com contadores e histórico. REF: `14_notifica_es_admin_refinada`. TESTES: escrever antes limite de 120/500 e pré-visualização. ALVOS: `src/app/admin/notificacoes/page.tsx`. VALIDADOR: web.

## 15. Integração

- [x] 15.1 [claude] Zerar a lista de exceções do teste de tokens (1.1) e remover aliases Material 3 do `tailwind.config.ts`. Verificar: teste de tokens passa sem exceções.
- [x] 15.2 [claude] Atualizar `e2e/jornada-principal.spec.ts` para as 6 etapas da jornada (acesso, lista e fila, dia de jogo, fechamento, pagamento, pós-jogo) e rodar em 375 px e com `reducedMotion: 'reduce'`. Verificar: `npx playwright test` verde nos dois modos.
- [ ] 15.3 [claude] Revisão visual lado a lado de cada rota com a tela de referência em 375 px e checagem de rolagem horizontal em 320 px. Verificar: capturas anexadas ao PR e nenhum `scrollWidth` maior que a janela.

## Checkpoint (04/12/2026, pausado a pedido)
- Concluídas 47 de 48 tarefas. Pendente: 15.3 (revisão visual lado a lado). As capturas em 375 px já são geradas por `CAPTURE_DIR=<pasta> npx playwright test` (teste "capturas das telas do jogador e das referências"); falta comparar com o Stitch, ajustar desvios e anexar ao PR.
- Depois da 15.3: revisão do diff pelo Codex (Revisor), retain no Hindsight e abertura do PR.

## Workflow follow-up
- Revisão de diff pelo Codex (Revisor) antes do merge.
- Arquivar a mudança com `openspec archive redesign-stitch-dark-gold` após o merge e fazer o retain no Hindsight.
