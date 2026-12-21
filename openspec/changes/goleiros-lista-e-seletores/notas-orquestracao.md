# Notas de orquestração: goleiros-lista-e-seletores
Sessão 5 | antigravity (gemini-4-neon, medium) | 2026-12-21 | ADE: Orca (local) | branch: LucasKohler/goleiros-lista-e-seletores
Próxima tarefa: Aplicar decisao do gate_3ae42e84b628 no PR #60 (3.4), mergear na dev e lancar 4.1

## Decisões (com o porquê)
- Run Orca: run_700642645f6f (pendentes: 3.4=task_023d317230e5 aguardando gate_3ae42e84b628, 4.1=task_d42e511aa290).
- Concluidos na dev e marcados [x]: 2.1 (PR #53), 1.1+1.2 (PR #54), 2.2 (PR #56), 2.3 (PR #55), 3.1 (PR #57), 3.2 (PR #58, dev 29799d7e), 3.3 (PR #59, dev a089cc82). Todos com dev verde e worktrees filhos removidos.
- PR #60 (3.4, wt goleiros-lista-e-seletores-3-4, commit 4821dd4): R1 (6 achados -> 5 corrigidos por pi ctx_1ae9fc34b70a, 1 justificado fora de escopo API), CI verde, R2 codex ctx_b5bdb7f3a21d (2 medios + 1 baixo) -> portao DECISAO gate_3ae42e84b628 aberto.
- Worktrees filhos web: criar via orca worktree create, rodar npm --prefix <wt>/apps/web ci se faltar node_modules e copiar prototipos/specs para <wt>/.agents/tmp/ antes de worker-start.

## Preferências e correções do Lucas
- Modelos padrao: agy (gemini-4-neon, medium) orquestra, pi implementa, codex (gpt-6.2-sol, medium) revisa.

## Tentativas rejeitadas (tarefa: motivo)
- 3.4 R1: 6 achados (5 corrigidos em 4821dd4, 1 justificado); R2: 2 medios + 1 baixo -> gate_3ae42e84b628.

## Pendências e dúvidas abertas
- Portao DECISAO aberto: gate_3ae42e84b628 no PR #60 (3.4) — corrigir Sheet aninhado (Escape/foco) + placeholder generico antes de mergear na dev, ou aceitar os 3 achados residuais e mergear agora.
- Apos decisao do Lucas e merge do PR #60 na dev (+ conferir_dev, marcar [x] 3.4, remover wt 3-4), lancar 4.1 (prova visual 390x844 + zero select nativo) e arquivar o change.

## Workers em andamento (dispatch: tarefa)
