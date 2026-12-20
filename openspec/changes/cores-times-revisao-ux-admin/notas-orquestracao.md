# Notas de orquestração: cores-times-revisao-ux-admin
Sessão 8 | agy (gemini-4-neon, medium) | 2026-12-20 | ADE: MODO ORCA | branch: LucasKohler/cores-times-revisao-ux-admin
Próxima tarefa: 6.1 [worker] Onda 6: atualizar fixtures e E2E (mock-api, draw, matchday, rankings-history) + build completo, revisar, mergear e arquivar change

## Decisões (com o porquê)
- Run Orca: run_699cf7397ef9 | Trilha: Completa | Revisor: Codex (gpt-6.2-sol, medium) | Worker: Pi (opencode-go/deepseek-v4.1-flash, max).
- Modo autonomo ativo ate 20/12 08:53. Decisoes de R2-R5 registradas via fila(acao='decidir').
- Onda 5 100% concluida na dev verde (fbfe38be): 5.4 (PR #47), 5.1 (PR #48), 5.3 (PR #46) e 5.2 (PR #49, R6 0 achados, codex ctx_28e81e0e9e05) mergeadas e worktrees filhos limpos.

## Preferências e correções do Lucas
- Setup automatico de worktrees filhos falha com MSB1003; em tarefas web rodar npm --prefix <worktree>/apps/web ci se node_modules faltar.
- No PowerShell 5.1 gravar comentario de revisao em UTF-8 sem BOM (--body-file) para preservar acentos exatos em Revisão/média antes de merge_seguro.

## Tentativas rejeitadas (tarefa: motivo)
- 5.1: semgrep detect-non-literal-regexp corrigido; R1 (2 achados) corrigido; R2 0 achados (PR #48 mergeado).
- 5.3: R1-R4 corrigidos; R5 0 altos/medios e 1 baixa (PR #46 mergeado).
- 5.2: R1 (7), R2 (5), R3 (4), R4 (3) e R5 (2) corrigidos; R6 0 achados (PR #49 mergeado em fbfe38be).

## Pendências e dúvidas abertas
- Iniciar Onda 6 (6.1 — E2E e build completo) em worktree filho a partir de origin/dev (fbfe38be): atualizar mock-api.ts, draw.spec.ts, matchday.spec.ts e rankings-history.spec.ts; rodar lint, typecheck, test e build completos.
- Apos 6.1 mergeada na dev verde: conferir metricas(), arquivar change em openspec/changes/archive/2026-12-20-cores-times-revisao-ux-admin, abrir PR final de estado para a dev, fazer 1 retain (se Hindsight disponivel) e chamar fila(acao='avisar', pedido='terminou').

## Workers em andamento (dispatch: tarefa)
