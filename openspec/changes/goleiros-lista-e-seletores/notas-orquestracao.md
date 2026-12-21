# Notas de orquestração: goleiros-lista-e-seletores
Sessão 5 | antigravity (gemini-4-neon, medium) | 2026-12-21 | ADE: Orca (local) | branch: LucasKohler/goleiros-lista-e-seletores
Próxima tarefa: 4.1 Prova visual obrigatoria 390x844 e zero select nativo + arquivamento do change

## Decisões (com o porquê)
- Run Orca: run_700642645f6f (pendente apenas 4.1=task_d42e511aa290).
- Concluidos na dev e marcados [x]: 2.1 (PR #53), 1.1+1.2 (PR #54), 2.2 (PR #56), 2.3 (PR #55), 3.1 (PR #57), 3.2 (PR #58, dev 29799d7e), 3.3 (PR #59, dev a089cc82), 3.4 (PR #60, dev e798c8cb). Todos com dev verde e worktrees filhos removidos.
- PR #60 (3.4): gate_3ae42e84b628 resolvido pelo Lucas -> achados R2 corrigidos (4a2e97e: pilha Escape/Tab + foco em Sheet.tsx; playerLimit/goalkeeperLimit opcionais em CreateMatchForm), revisao final codex ctx_f9daa2ea416a (1 observacao Safari justificada), mergeado na dev (e798c8cb).
- Worktrees filhos web: criar via orca worktree create, rodar npm --prefix <wt>/apps/web ci se faltar node_modules e copiar prototipos/specs para <wt>/.agents/tmp/ antes de worker-start.

## Preferências e correções do Lucas
- Modelos padrao: agy (gemini-4-neon, medium) orquestra, pi implementa, codex (gpt-6.2-sol, medium) revisa.

## Tentativas rejeitadas (tarefa: motivo)
- 3.4 R1: 6 achados (5 corrigidos em 4821dd4, 1 justificado); R2: 3 achados -> corrigidos em 4a2e97e conforme gate_3ae42e84b628.

## Pendências e dúvidas abertas
- Sessao 6: executar 4.1 (spec Playwright 390x844 com capturas lado a lado para 04s-G, 04s-H, 04a-G, 09-G e 4 telas de board-seletores + verificacao estatica de zero <select> nativo em designTokens.test.ts), PR, CI, revisao Codex com prints, merge_seguro na dev, conferir_dev, remover wt 4-1.
- Apos 4.1 na dev: arquivar o change goleiros-lista-e-seletores, abrir PR final de estado, 1 retain no Hindsight e avisar a fabrica que terminou.

## Workers em andamento (dispatch: tarefa)
