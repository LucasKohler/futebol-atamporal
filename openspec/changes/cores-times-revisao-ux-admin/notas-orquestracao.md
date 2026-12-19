# Notas de orquestração: cores-times-revisao-ux-admin
Sessão 7 | agy (gemini-4-neon, medium) | 2026-12-19 | ADE: MODO ORCA | branch: LucasKohler/cores-times-revisao-ux-admin
Próxima tarefa: Retomar Onda 5: conferir_dev PR #47 (5.4), revisar/mergear PR #46 (5.3), #48 (5.1) e #49 (5.2)

## Decisões (com o porquê)
- Run Orca: run_699cf7397ef9 | Trilha: Completa | Revisor: Codex (gpt-6.2-sol, medium) | Worker: Pi (opencode-go/deepseek-v4.1-flash, max).
- Pausado por AVISO DA FABRICA (modo-jogo do Lucas em 19/12 18:33). Nao despachar nada ate retomada.
- PR #47 (5.4) mergeado na dev (dbc35d42) apos triagem R1 (0 abertos); falta conferir_dev, marcar [x] 5.4 e remover worktree cores-times-5-4.
- PR #48 (5.1, 1784df5), PR #49 (5.2, 91668e0) abertos aguardando CI e revisao Codex; PR #46 (5.3) com correcao R1 no worker pi ctx_ef435fa9ec8a.

## Preferências e correções do Lucas
- Setup automatico de worktrees filhos falha com MSB1003; em tarefas web rodar npm --prefix <worktree>/apps/web ci se node_modules faltar.
- No PowerShell 5.1 gravar comentario de revisao em UTF-8 sem BOM (--body-file) para preservar acentos exatos em Revisão/média antes de merge_seguro.

## Tentativas rejeitadas (tarefa: motivo)
- 5.1: semgrep detect-non-literal-regexp em DayCheckTab.test.tsx:150 corrigido (1784df5).
- 5.3: R1 Codex apontou 1 media (draw de outra partida) e 1 baixa (contagem busca com confirmados ocultos); devolvido a ctx_ef435fa9ec8a.

## Pendências e dúvidas abertas
- Ao retomar: rodar conferir_dev (PR #47 -> marcar [x] 5.4 e limpar cores-times-5-4), conferir CI/revisao Codex dos PRs #48 (5.1) e #49 (5.2) e receber correcao R1 do PR #46 (5.3).
- Apos Onda 5 na dev: lancar Onda 6 (6.1 — E2E e build completo), arquivar change e abrir PR final de estado.

## Workers em andamento (dispatch: tarefa)
- pi ctx_ef435fa9ec8a: correcao R1 PR #46 (5.3, cores-times-5-3)
