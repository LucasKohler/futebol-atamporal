# Notas de orquestração: goleiros-lista-e-seletores
Sessão 2 | antigravity (gemini-4-neon, medium) | 2026-12-21 | ADE: Orca (local) | branch: LucasKohler/goleiros-lista-e-seletores
Próxima tarefa: Aplicar decisoes dos portoes gate_bed5be647356 (PR #54) e gate_c409243a60d5 (PR #53), mergear na dev e lancar Onda 2 (2.2, 2.3 e 3.1)

## Decisões (com o porquê)
- Run Orca: run_700642645f6f (10 tarefas: 1.1=task_ad9712e69320, 2.1=task_74a6492d1005, 1.2=task_046d7c205e17, 2.2=task_9fb5d03f6e40, 2.3=task_514ca1d1cb26, 3.1=task_9dc13437ea81, 3.2=task_b9324824c2ff, 3.3=task_89ddfbe5e6d1, 3.4=task_023d317230e5, 4.1=task_d42e511aa290).
- Consolidado 1.1+1.2 no worktree goleiros-1-1 / PR #54 (commit 4102c56, CI verde apos R1 7 achados corrigidos + fix determinismo WaitlistWindowsApiTests). R2 Codex (ctx_81e2d811067a) deixou 5 achados medios -> portao gate_bed5be647356 aberto. .NET 10 SDK em C:\Users\lucas\.dotnet\dotnet.exe.
- PR #53 (2.1, worktree goleiros-2-1, commit 8dac06b): CI verde, provar_falha ok, R1 (6 achados corrigidos), R2 (2 achados medios em Select.tsx name/required, nenhum consumidor usa). Portao gate_c409243a60d5 aberto e pendente.
- Repo sem .agents/validadores.txt (usa .agents/fabrica.yaml); validar no shell conforme rodar_validador. Setup automatico dos worktrees filhos falha em MSBUILD na raiz: rodar npm ci em apps/web para worktrees web novos.

## Preferências e correções do Lucas
- Modelos padrao: agy (gemini-4-neon, medium) orquestra, pi implementa, codex (gpt-6.2-sol, medium) revisa.

## Tentativas rejeitadas (tarefa: motivo)
- 1.1 tent 1: setters PlayerProfile -> corrigido tent 2 (3e577aa).
- 2.1 tent 1: 12 testes regressao -> corrigido tent 2 (a3daaf3); R1 6 achados -> corrigido (8dac06b).

## Pendências e dúvidas abertas
- Portao gate_bed5be647356 (PR #54 / 1.1+1.2 apps/api): aguardando decisao do Lucas sobre 5 achados medios da R2 (3 praticos + 2 baixissimo risco) para mergear na dev e liberar 3.1.
- Portao gate_c409243a60d5 (PR #53 / 2.1 Select.tsx): aguardando decisao do Lucas sobre 2 achados medios da R2 para mergear na dev e liberar 2.2 e 2.3.

## Workers em andamento (dispatch: tarefa)
