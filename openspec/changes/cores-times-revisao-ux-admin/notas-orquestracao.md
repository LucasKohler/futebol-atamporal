# Notas de orquestração: cores-times-revisao-ux-admin
Sessão 6 | agy (gemini-4-neon, medium) | 2026-12-19 | ADE: MODO ORCA | branch: LucasKohler/cores-times-revisao-ux-admin
Próxima tarefa: Onda 5 em paralelo (5.1, 5.2, 5.3, 5.4 — 4 workers simultaneos a partir de origin/dev eed2d816)

## Decisões (com o porquê)
- Run Orca: run_699cf7397ef9 | Trilha: Completa | Revisor: Codex (gpt-6.2-sol, medium) | Worker: Pi (opencode-go/deepseek-v4.1-flash, max).
- MCP eng-fluxo responde diretamente no servidor eng-fluxo. .NET 10 SDK em C:\Users\lucas\.dotnet\dotnet.exe.
- Modo autonomo ativo ate 19/12 20:09 (decisao da R2 do PR #45 registrada via fila(acao='decidir')).
- Ondas 1, 2, 3 e 4 na dev com CI verde e worktrees limpos: 2.2 (PR #35), 2.1 (PR #34), 2.3 (PR #37), 1.1+1.2 (PR #38), 3.1 (PR #43), 3.2 (PR #44), 4.1 (PR #45, eed2d816, R3 0 achados).

## Preferências e correções do Lucas
- Setup automatico de worktrees filhos falha com MSB1003; em tarefas web rodar npm --prefix <worktree>/apps/web ci se node_modules faltar.
- Sempre publicar comentario com acentos exatos 'Revisão: <agente> <dispatch> | commit <sha> | abertos: alta N, média N, baixa N' no PR antes de merge_seguro.

## Tentativas rejeitadas (tarefa: motivo)
- 4.1: R1 (3 achados: buildCorrectionSheet round=null, color em UpdateDrawRosterRequest, tupla 3 times) e R2 (2 achados: DayCheckTab !round e color?: never + strip em runtime) corrigidos; R3 0 achados.

## Pendências e dúvidas abertas
- Dar git fetch origin e lancar Onda 5 em paralelo (5.1, 5.2, 5.3, 5.4 — 4 workers simultaneos) a partir de origin/dev (eed2d816).
- Nota 5.1: DayCheckTab.tsx ja recebeu guarda/aviso para !round na 4.1; focar em GameEditor (PlayerSelect single) e CloseDayTab (PlayerSelect multi + arrays).
- Apos Onda 5 na dev: lancar Onda 6 (6.1 — E2E e build completo), arquivar change e abrir PR final de estado.

## Workers em andamento (dispatch: tarefa)
