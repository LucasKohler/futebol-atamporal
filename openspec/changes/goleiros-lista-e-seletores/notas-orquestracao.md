# Notas de orquestração: goleiros-lista-e-seletores
Sessão 4 | antigravity (gemini-4-neon, medium) | 2026-12-21 | ADE: Orca (local) | branch: LucasKohler/goleiros-lista-e-seletores
Próxima tarefa: Corrigir achados R2 de PR #58 (3.2) e PR #59 (3.3) conforme decisao do Lucas, mergear ambos na dev e lancar 3.4

## Decisões (com o porquê)
- Run Orca: run_700642645f6f (pendentes: 3.2=task_b9324824c2ff, 3.3=task_89ddfbe5e6d1, 3.4=task_023d317230e5, 4.1=task_d42e511aa290).
- Concluidos na dev e marcados [x]: 2.1 (PR #53), 1.1+1.2 (PR #54), 2.2 (PR #56), 2.3 (PR #55), 3.1 (PR #57). Todos com dev verde e worktrees filhos removidos.
- PR #58 (3.2, wt goleiros-lista-e-seletores-3-2, commit bd99163): gate_8d24f00e2591 RESOLVIDO — Lucas decidiu: Corrigir os 2 achados da R2 (PlayerEditor.tsx:83 nao sobrescrever role com resposta atrasada; PlayerEditor.tsx:65 nao enviar primaryRole=Line quando jogador ja e inapto/Line sem mudanca) e mergear na dev.
- PR #59 (3.3, wt goleiros-lista-e-seletores-3-3, commit ce4a5eb): gate_ff0f2ab8adf9 RESOLVIDO — Lucas decidiu: Corrigir o 1 achado medio da R2 (partida/page.tsx:329 isSwitchTargetFull checar tambem waitlist > 0 nos dois sentidos + atualizar teste partida.test.tsx:988) e mergear na dev.
- Worktrees filhos web: criar via orca worktree create, rodar npm --prefix <wt>/apps/web ci se faltar node_modules e copiar prototipos/specs para <wt>/.agents/tmp/ antes de worker-start.

## Preferências e correções do Lucas
- Modelos padrao: agy (gemini-4-neon, medium) orquestra, pi implementa, codex (gpt-6.2-sol, medium) revisa.

## Tentativas rejeitadas (tarefa: motivo)
- 3.2 R1: 3 medios -> corrigidos (bd99163); R2: 1 medio + 1 baixo -> corrigir conforme gate_8d24f00e2591. 3.3 R1: 2 altos + 1 baixo -> corrigidos (ce4a5eb); R2: 1 medio -> corrigir conforme gate_ff0f2ab8adf9.

## Pendências e dúvidas abertas
- Sessao 5: corrigir os 2 achados R2 no wt 3-2 (PR #58) e o 1 achado R2 no wt 3-3 (PR #59) em paralelo via workers (ou correcao pequena), validar, provar_falha, CI verde, comentar revisao final, merge_seguro na dev, conferir_dev, marcar [x] 3.2 e 3.3 e remover worktrees 3-2 e 3-3.
- Apos 3.3 na dev, lancar 3.4 (task_023d317230e5); apos 3.2 e 3.4 na dev, lancar 4.1 (task_d42e511aa290) e arquivar o change.

## Workers em andamento (dispatch: tarefa)
