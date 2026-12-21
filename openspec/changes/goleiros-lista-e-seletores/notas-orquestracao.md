# Notas de orquestração: goleiros-lista-e-seletores
Sessão 2 | antigravity (gemini-4-neon, medium) | 2026-12-21 | ADE: Orca (local) | branch: LucasKohler/goleiros-lista-e-seletores
Próxima tarefa: Revisao Codex R1 dos PRs #55 (2.3) e #56 (2.2) + lancar 3.1 (task_9dc13437ea81) em paralelo a partir de origin/dev

## Decisões (com o porquê)
- Run Orca: run_700642645f6f (10 tarefas: 1.1=task_ad9712e69320, 2.1=task_74a6492d1005, 1.2=task_046d7c205e17, 2.2=task_9fb5d03f6e40, 2.3=task_514ca1d1cb26, 3.1=task_9dc13437ea81, 3.2=task_b9324824c2ff, 3.3=task_89ddfbe5e6d1, 3.4=task_023d317230e5, 4.1=task_d42e511aa290).
- Concluidos na dev e marcados [x]: 2.1 (PR #53, 0504ffa2, dev verde, goleiros-2-1 removido) e 1.1+1.2 (PR #54, 86bbcc7b, dev verde, goleiros-1-1 removido).
- PR #55 (2.3, worktree goleiros-2-3, commit d592339, provar_falha ok): CI verde, aguardando revisao cruzada Codex R1 e merge_seguro.
- PR #56 (2.2, worktree goleiros-2-2, commit 2915cbf, provar_falha ok): CI verde, aguardando revisao cruzada Codex R1 e merge_seguro.
- Setup automatico dos worktrees filhos falha em MSBUILD na raiz: para worktrees web novos (ex.: 3.1, 3.2, 3.3, 3.4), rodar npm ci em apps/web se setup falhar. .NET 10 SDK em C:\Users\lucas\.dotnet\dotnet.exe.

## Preferências e correções do Lucas
- Modelos padrao: agy (gemini-4-neon, medium) orquestra, pi implementa, codex (gpt-6.2-sol, medium) revisa.

## Tentativas rejeitadas (tarefa: motivo)
- 1.1 tent 1: setters PlayerProfile -> corrigido tent 2 (3e577aa).
- 2.1 tent 1: 12 testes regressao -> corrigido tent 2 (a3daaf3); R1 6 achados -> corrigido (8dac06b); R2 2 achados -> corrigido (b6baa21).
- 1.2 R1 7 achados -> corrigido (1a2fc58 + 4102c56); R2 5 achados -> corrigido (a1ffcb2).

## Pendências e dúvidas abertas
- Disparar em paralelo na Sessao 3: revisao Codex R1 no PR #55 (goleiros-2-3), revisao Codex R1 no PR #56 (goleiros-2-2) e worker pi para 3.1 (task_9dc13437ea81) a partir de origin/dev (git fetch antes).
- Apos merge de 3.1 na dev, lancar 3.2 e 3.3 em paralelo; depois 3.4 e 4.1.

## Workers em andamento (dispatch: tarefa)
