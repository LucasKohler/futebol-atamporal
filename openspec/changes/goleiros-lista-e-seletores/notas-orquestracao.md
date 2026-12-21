# Notas de orquestração: goleiros-lista-e-seletores
Sessão 4 | antigravity (gemini-4-neon, medium) | 2026-12-21 | ADE: Orca (local) | branch: LucasKohler/goleiros-lista-e-seletores
Próxima tarefa: Aplicar decisoes do Lucas nos portoes gate_8d24f00e2591 (PR #58) e gate_ff0f2ab8adf9 (PR #59), mergear 3.2 e 3.3 na dev e lancar 3.4

## Decisões (com o porquê)
- Run Orca: run_700642645f6f (pendentes: 3.2=task_b9324824c2ff, 3.3=task_89ddfbe5e6d1, 3.4=task_023d317230e5, 4.1=task_d42e511aa290).
- Concluidos na dev e marcados [x]: 2.1 (PR #53), 1.1+1.2 (PR #54), 2.2 (PR #56), 2.3 (PR #55), 3.1 (PR #57). Todos com dev verde e worktrees filhos removidos.
- PR #58 (3.2 Elenco e Notas, wt goleiros-lista-e-seletores-3-2, commit bd99163): CI verde, R1 (ctx_f0d3769e42c8, 3 medios corrigidos incl. adminFilters.ts), R2 (ctx_0f3f74a0714e, 1 medio + 1 baixo) -> portao gate_8d24f00e2591 pendente.
- PR #59 (3.3 Partida jogador, wt goleiros-lista-e-seletores-3-3, commit ce4a5eb): CI verde, R1 (ctx_04c398651d85, 2 altos + 1 baixo corrigidos), R2 (ctx_f892ad60b5e2, 1 medio em isSwitchTargetFull sem checar waitlist > 0) -> portao gate_ff0f2ab8adf9 pendente.
- Worktrees filhos web: criar via orca worktree create, rodar npm --prefix <wt>/apps/web ci se faltar node_modules e copiar prototipos/specs para <wt>/.agents/tmp/ antes de worker-start.

## Preferências e correções do Lucas
- Modelos padrao: agy (gemini-4-neon, medium) orquestra, pi implementa, codex (gpt-6.2-sol, medium) revisa.

## Tentativas rejeitadas (tarefa: motivo)
- 3.2 R1: 3 medios -> corrigidos (bd99163); R2: 1 medio + 1 baixo -> gate_8d24f00e2591. 3.3 R1: 2 altos + 1 baixo -> corrigidos (ce4a5eb); R2: 1 medio -> gate_ff0f2ab8adf9.

## Pendências e dúvidas abertas
- Portao DECISAO gate_8d24f00e2591 (PR #58 / 3.2): aceitar 1 medio + 1 baixo residuais ou remover setRole do save (~3 linhas) antes de mergear na dev.
- Portao DECISAO gate_ff0f2ab8adf9 (PR #59 / 3.3): corrigir isSwitchTargetFull (checar waitlist > 0, ~4 linhas) ou aceitar 1 medio residual e mergear na dev.
- Apos resolver os 2 portoes e mergear PR #58 e PR #59 na dev (e remover worktrees 3-2 e 3-3), lancar 3.4 (task_023d317230e5) e depois 4.1 (task_d42e511aa290) e arquivar o change.

## Workers em andamento (dispatch: tarefa)
