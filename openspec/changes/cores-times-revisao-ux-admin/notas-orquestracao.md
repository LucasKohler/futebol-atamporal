# Notas de orquestração: cores-times-revisao-ux-admin
Sessão 7 | agy (gemini-4-neon, medium) | 2026-12-20 | ADE: MODO ORCA | branch: LucasKohler/cores-times-revisao-ux-admin
Próxima tarefa: Corrigir 4 achados R3 do PR #49 (5.2, cores-times-5-2), rodar R4, mergear e iniciar Onda 6 (6.1)

## Decisões (com o porquê)
- Run Orca: run_699cf7397ef9 | Trilha: Completa | Revisor: Codex (gpt-6.2-sol, medium) | Worker: Pi (opencode-go/deepseek-v4.1-flash, max).
- Modo autonomo ativo ate 20/12 08:53. Decisoes de R2/R3 registradas via fila(acao='decidir').
- Onda 5 quase concluida na dev verde (20f5e5c7): 5.4 (PR #47, dbc35d42), 5.1 (PR #48, 7dc163cc), 5.3 (PR #46, 20f5e5c7) mergeadas e worktrees limpos.
- PR #49 (5.2, worktree cores-times-5-2, commit 8588170) passou R1 (7) e R2 (5); R3 (ctx_0b8398043b82) apontou 4 medios com decisao registrada para corrigir antes de R4 e merge.

## Preferências e correções do Lucas
- Setup automatico de worktrees filhos falha com MSB1003; em tarefas web rodar npm --prefix <worktree>/apps/web ci se node_modules faltar.
- No PowerShell 5.1 gravar comentario de revisao em UTF-8 sem BOM (--body-file) para preservar acentos exatos em Revisão/média antes de merge_seguro.

## Tentativas rejeitadas (tarefa: motivo)
- 5.1: semgrep detect-non-literal-regexp corrigido; R1 (2 achados) corrigido; R2 0 achados (PR #48 mergeado).
- 5.3: R1-R4 corrigidos; R5 0 altos/medios e 1 baixa (PR #46 mergeado).
- 5.2: R1 (7) e R2 (5) corrigidos; R3 deixou 4 medios (linhas 106, 335, 504, 613 de sorteio/page.tsx).

## Pendências e dúvidas abertas
- PR #49 (5.2, cores-times-5-2): lançar worker Pi para corrigir os 4 achados medios da R3 em sorteio/page.tsx: (1) L106: separar erro de rede/500 no getDraw (drawError com retry) de ausencia de sorteio (404/null) para nao exibir Sortear times sobre sorteio existente; (2) L335: sincronizar rascunho manual com detail.confirmed mesmo se getDraw falhar no reload apos erro; (3) L504: fechar editor manual (ou vincular rascunho ao matchId) quando a partida mudar em reload; (4) L613: fechar/bloquear RedoDialog quando drawLoading=true ou ao trocar de partida. Depois CI -> Codex R4 -> merge_seguro -> conferir_dev -> [x] 5.2 -> limpar cores-times-5-2.
- Apos 5.2 na dev verde: lançar Onda 6 (6.1 — E2E e build completo a partir de origin/dev), revisar, mergear, arquivar change, abrir PR final de estado, 1 retain no Hindsight e avisar a fabrica.

## Workers em andamento (dispatch: tarefa)
