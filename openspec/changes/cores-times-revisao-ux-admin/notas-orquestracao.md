# Notas de orquestração: cores-times-revisao-ux-admin
Sessão 5 | agy (gemini-4-neon, medium) | 2026-12-19 | ADE: MODO ORCA | branch: LucasKohler/cores-times-revisao-ux-admin
Próxima tarefa: 4.1 (Onda 4 — contrato HTTP da Web em api.ts e live.ts)

## Decisões (com o porquê)
- Run Orca: run_699cf7397ef9 | Trilha: Completa | Revisor: Codex (gpt-6.2-sol, medium) | Worker: Pi (opencode-go/deepseek-v4.1-flash, max).
- MCP eng-fluxo responde diretamente no servidor eng-fluxo (usar direto em vez de 1mcp). .NET 10 SDK em C:\Users\lucas\.dotnet\dotnet.exe.
- Modo autonomo ativo ate 19/12 20:09 (decisoes de PR #43 R2 e PR #44 R2 registradas via fila(acao='decidir')).
- Todas as fatias das Ondas 1, 2 e 3 na dev com CI verde e worktrees limpos: 2.2 (PR #35, 507a5db0), 2.1 (PR #34, 15afcf5a), 2.3 (PR #37, 7ff76651), 1.1+1.2 (PR #38, 9e684023), 3.1 (PR #43, 553d3422, R3 ok), 3.2 (PR #44, 4a75b868, R4 ok, migracao forward-only AllowMultiplePlayerAwards).

## Preferências e correções do Lucas
- Setup automatico de worktrees filhos falha com MSB1003; em tarefas web rodar npm --prefix <worktree>/apps/web ci se node_modules faltar.
- Sempre publicar comentario 'Revisao: <agente> <dispatch> | commit <sha> | abertos: alta N, media N, baixa N' no PR antes de chamar merge_seguro.

## Tentativas rejeitadas (tarefa: motivo)
- 3.1: 1a tentativa falhou em 2 helpers legados; R1 (6 achados) e R2 (5 achados) corrigidos; R3 sem achados.
- 3.2: 1a tentativa usou DROP INDEX em runtime; substituido por migracao AllowMultiplePlayerAwards; R1/R2/R3 corrigidos; R4 sem achados.

## Pendências e dúvidas abertas
- Dar git fetch origin e lancar Onda 4 (4.1: api.ts, live.ts, live.test.ts) a partir de origin/dev (4a75b868).
- Apos merge da 4.1 na dev: lancar Onda 5 em paralelo (5.1, 5.2, 5.3, 5.4 — 4 workers simultaneos).
- Apos Onda 5 na dev: lancar Onda 6 (6.1 — E2E e build completo), arquivar change e abrir PR final de estado.

## Workers em andamento (dispatch: tarefa)
