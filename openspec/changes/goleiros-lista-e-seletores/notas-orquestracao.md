# Notas de orquestração: goleiros-lista-e-seletores
Sessão 3 | antigravity (gemini-4-neon, medium) | 2026-12-21 | ADE: Orca (local) | branch: LucasKohler/goleiros-lista-e-seletores
Próxima tarefa: Lancar 3.2 (task_b9324824c2ff) e 3.3 (task_89ddfbe5e6d1) em paralelo a partir de origin/dev

## Decisões (com o porquê)
- Run Orca: run_700642645f6f (10 tarefas: 1.1=task_ad9712e69320, 2.1=task_74a6492d1005, 1.2=task_046d7c205e17, 2.2=task_9fb5d03f6e40, 2.3=task_514ca1d1cb26, 3.1=task_9dc13437ea81, 3.2=task_b9324824c2ff, 3.3=task_89ddfbe5e6d1, 3.4=task_023d317230e5, 4.1=task_d42e511aa290).
- Concluidos na dev e marcados [x]: 2.1 (PR #53, 0504ffa2), 1.1+1.2 (PR #54, 86bbcc7b), 2.2 (PR #56, 5e03b2b3), 2.3 (PR #55, d1b3ce82) e 3.1 (PR #57, 488323b4). Todos com dev verde e worktrees filhos removidos.
- Setup automatico dos worktrees filhos falha em MSBUILD na raiz: para worktrees web novos (3.2, 3.3, 3.4, 4.1), rodar npm --prefix <wt>/apps/web ci se node_modules faltar. .NET 10 SDK em C:\Users\lucas\.dotnet\dotnet.exe.
- Worktrees filhos nascem de origin/dev e nao contem openspec/changes/goleiros-lista-e-seletores (prototipos/specs/design.md): copiar os HTMLs/specs necessarios para .agents/tmp/ do worktree filho ou passar o essencial no briefing ao iniciar 3.2, 3.3, 3.4 e 4.1.

## Preferências e correções do Lucas
- Modelos padrao: agy (gemini-4-neon, medium) orquestra, pi implementa, codex (gpt-6.2-sol, medium) revisa.

## Tentativas rejeitadas (tarefa: motivo)
- 1.1 tent 1: setters PlayerProfile -> corrigido (3e577aa). 2.1 tent 1: 12 testes -> corrigido (a3daaf3); R1 6 -> (8dac06b); R2 2 -> (b6baa21). 1.2 R1 7 -> (1a2fc58+4102c56); R2 5 -> (a1ffcb2).
- 2.2 R1: 3 baixa (aceitas, PR #56 mergeado). 2.3 R1: 1 media + 3 baixa -> corrigido (dfdb775); R2: 1 baixa (PR #55 mergeado). 3.1 R1: 2 media + 2 baixa -> corrigido (8cb9f1c); R2: 0 achados (PR #57 mergeado).

## Pendências e dúvidas abertas
- Sessao 4: rodar git fetch, lancar 3.2 (task_b9324824c2ff) e 3.3 (task_89ddfbe5e6d1) em paralelo a partir de origin/dev (ambas liberadas apos 3.1 na dev).
- Apos 3.3 na dev, lancar 3.4 (task_023d317230e5); apos 3.2 e 3.4 na dev, lancar 4.1 (task_d42e511aa290) e arquivar o change.

## Workers em andamento (dispatch: tarefa)
