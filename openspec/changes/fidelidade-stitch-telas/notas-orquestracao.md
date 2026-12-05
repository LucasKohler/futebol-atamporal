# Notas de orquestração: fidelidade-stitch-telas
Sessão 1 | Claude (Opus 5.5) | 2026-12-05 | ADE: Orca run_c805f3df981b | branch: LucasKohler/feat/review-design
Lotes 1 a 6 aceitos (todas as tarefas de código). Em 7.1 (verificação final).
Próxima tarefa: conferir 7.1a (ctx_964f8847e09f: 15 falhas da suíte de integração); depois fechar 7.1 e revisão cruzada.

## Estado da 7.1
- ok: 31 capturas + 31 pares (stitch-review), jornada-principal, sem rolagem horizontal em 320 px (20 rotas × 4 estados), web (lint/typecheck/707 testes/build), API (dotnet test em Docker, sem mudança de API após 7927797).
- falhou: `npm run test:integration` 59 ok / 15 falhas → tarefa 7.1a. Regressões confirmadas: selo "Expirado"/"Cancelado" sumiu da folha Pix (4.4); `feeDueText` sem data e trocando 00:00 por 23:59 (4.1). Demais: testes desatualizados pelo redesign.

## Decisões (com o porquê)
- Workers só têm shell `npm --prefix apps/web*` e git: playwright via `npm --prefix apps/web exec -- playwright ...`; integração via `npm --prefix apps/web run test:integration` (API em Docker).
- Simulação: `e2e/fixtures/mock-api.ts`, presets `createState({ stage, live, rankingPosition, authenticated })`.
- Capturas (em apps/web): `STITCH_REVIEW_DIR=stitch-review E2E_BASE_URL=http://127.0.0.1:<porta> npx playwright test stitch-review --project=mobile-375` e `npm run stitch:pairs -- stitch-review`, com `next dev` próprio em porta livre.
- Linha de base "antes": 31 pares em `antes/` (fora do git). "Depois" em apps/web/stitch-review/pairs (fora do git). Anexar ao PR.
- 6.4: coluna nova WaitlistedAt (decisão do Lucas, design 7 atualizado); migração RegistrationWaitlistedAt em SQLite e Postgres.
- 5.2: celular do Elenco em formato compacto "11 99999-1012" (spec); correção minha (8d0af50) porque o briefing da 3.2 tinha lido o spec errado.

## Preferências e correções do Lucas
- Usar a orquestração do Orca (Run, task-create, worker-start new-child com --base-branch).
- Seguir todos os lotes nesta conversa, sem parar na virada, até a revisão cruzada.

## Tentativas rejeitadas (tarefa: motivo)
- nenhuma rejeição (2.2: script `worker:done` no package.json descartado no aceite).

## Pendências para a revisão cruzada (divergências aceitas)
- 6.2: "Desfazer" da Súmula remove o último gol da partida (antes: o último do lado), como no Stitch 16b.
- 4.1: P2 sem cards "Seu time/Partida #3" (MatchDetail não traz sorteio/placar).
- 4.3: filtros Mês/Ano em Cores e Prêmios (spec exige); 05b fora de ordem pela simulação.
- 4.4: card Avisos do Perfil usa o PushToggle; 07d mantém aviso de modo de teste.
- 5.2: chips de módulos acima do segmentado financeiro; extras em Notificações.
- 2.3: contador à direita (Stitch invertido); seção "Anteriores" extra.
- 6.3: dias abreviados no Select.
- Recall no Hindsight da sessão 1 foi interrompido (sem resultado).

## Workers em andamento (dispatch: tarefa)
- ctx_964f8847e09f: 7.1a (task_e5341a45b71a), fst-7-1a-integracao
- Briefings em %TEMP%/fst (common.md + tNN.md)
