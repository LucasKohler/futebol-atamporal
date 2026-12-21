# Notas de orquestração: goleiros-lista-e-seletores
Sessão 6 | antigravity (gemini-4-neon, medium) | 2026-12-21 | ADE: Orca (local) | branch: LucasKohler/goleiros-lista-e-seletores
Próxima tarefa: 4.1 Resolver portao gate_3d6f46a58546 -> merge_seguro PR #61 -> arquivamento do change

## Decisões (com o porquê)
- Run Orca: run_700642645f6f (pendente apenas 4.1=task_39b3add4b042, PR #61).
- Concluidos na dev e marcados [x]: 2.1 (PR #53), 1.1+1.2 (PR #54), 2.2 (PR #56), 2.3 (PR #55), 3.1 (PR #57), 3.2 (PR #58, dev 29799d7e), 3.3 (PR #59, dev a089cc82), 3.4 (PR #60, dev e798c8cb). Todos com dev verde e worktrees filhos removidos.
- PR #61 (4.1, commit 97be6b5): R1 (codex ctx_96c1dccf7c8a) 9 achados -> 8 corrigidos no Pi (97be6b5), 1 baixo justificado. R2 (codex ctx_b1179a318f0e, 36583b1..97be6b5) restaram 1 medio + 2 baixos -> portao DECISAO gate_3d6f46a58546 aberto.
- Worktrees filhos web: criar via orca worktree create, rodar npm --prefix <wt>/apps/web ci se faltar node_modules e copiar prototipos/specs para <wt>/.agents/tmp/ antes de worker-start.

## Preferências e correções do Lucas
- Modelos padrao: agy (gemini-4-neon, medium) orquestra, pi implementa, codex (gpt-6.2-sol, medium) revisa.

## Tentativas rejeitadas (tarefa: motivo)
- 4.1 R1: 9 achados (8 corrigidos em 97be6b5, 1 baixo justificado); R2: 3 achados (1 medio + 2 baixos) -> portao gate_3d6f46a58546.

## Pendências e dúvidas abertas
- Portao DECISAO gate_3d6f46a58546 aberto no PR #61 (4.1): decidir se corrige fallback de prototipos + validacao lazy (achados 1 e 2 da R2) antes do merge ou aceita os 3 residuais e mergeia agora.
- Apos 4.1 na dev: remover wt 4-1, arquivar o change goleiros-lista-e-seletores, abrir PR final de estado, 1 retain no Hindsight e avisar a fabrica que terminou.

## Workers em andamento (dispatch: tarefa)
