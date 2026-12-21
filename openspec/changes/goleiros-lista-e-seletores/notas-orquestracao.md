# Notas de orquestração: goleiros-lista-e-seletores
Sessão 1 | antigravity (gemini-4-neon, medium) | 2026-12-21 | ADE: Orca (local) | branch: LucasKohler/goleiros-lista-e-seletores
Próxima tarefa: Corrigir 7 achados R1 do PR #54 (ctx_f9889f53b2f3 em goleiros-1-1) + R2 + merge_seguro; conferir gate_c409243a60d5 do PR #53 (goleiros-2-1) e liberar Onda 2 (2.2, 2.3, 3.1)

## Decisões (com o porquê)
- Run Orca: run_700642645f6f (10 tarefas: 1.1=task_ad9712e69320, 2.1=task_74a6492d1005, 1.2=task_046d7c205e17, 2.2=task_9fb5d03f6e40, 2.3=task_514ca1d1cb26, 3.1=task_9dc13437ea81, 3.2=task_b9324824c2ff, 3.3=task_89ddfbe5e6d1, 3.4=task_023d317230e5, 4.1=task_d42e511aa290).
- Consolidado 1.1+1.2 no worktree goleiros-1-1 / PR #54 (commit fe26371, CI verde, provar_falha ok). .NET 10 SDK em C:\Users\lucas\.dotnet\dotnet.exe (PATH global tem 9.0.101).
- PR #53 (2.1, worktree goleiros-2-1, commit 8dac06b): CI verde, provar_falha ok, R1 (6 achados corrigidos), R2 (2 achados medios em Select.tsx name/required, nenhum consumidor usa). Portao gate_c409243a60d5 aberto.
- Repo sem .agents/validadores.txt (usa .agents/fabrica.yaml); validar no shell conforme rodar_validador. Setup automatico dos worktrees filhos falha em MSBUILD na raiz: rodar npm ci em apps/web para worktrees web novos.

## Preferências e correções do Lucas
- Modelos padrao: agy (gemini-4-neon, medium) orquestra, pi implementa, codex (gpt-6.2-sol, medium) revisa.

## Tentativas rejeitadas (tarefa: motivo)
- 1.1 tent 1: setters PlayerProfile -> corrigido tent 2 (3e577aa).
- 2.1 tent 1: 12 testes regressao -> corrigido tent 2 (a3daaf3); R1 6 achados -> corrigido (8dac06b).

## Pendências e dúvidas abertas
- PR #54 R1 Codex (ctx_2e3a855a8e46) trouxe 7 achados (5 medios + 2 baixos) para enviar ao worker ctx_f9889f53b2f3 em goleiros-1-1, validar com dotnet 10, push, CI e R2 no Codex: (1) MatchService.cs:264 nao expor goalkeeperRating para nao-admin; (2) RegistrationService.cs:504 validacao do sorteio deve considerar mudanca de Slot; (3) RegistrationService.cs:83 SwitchSlot de Confirmed apos horario-limite nao pode burlar multa de cancelamento; (4) GroupQueryService.cs:108 revogar CanPlayGoalkeeper deve tratar inscricoes ativas no slot Goalkeeper; (5) ThreeColorDraw.cs:131 restaurar Math.Max(0, n-3) para nao deixar time sem linha com 5 jogadores (3 gol+2 linha); (6) RegistrationService.cs:473 remove admin persistir Removed (nao Withdrawn); (7) RegistrationService.cs:377 snapshot de auditoria incluir Slot. Registrar R1 no log apos corrigir.
- Portao gate_c409243a60d5 (PR #53 / 2.1): conferir gate-list na sessao 2; se resolvido, aplicar decisao do Lucas e mergear PR #53 via merge_seguro para liberar Onda 2 (2.2 e 2.3).

## Workers em andamento (dispatch: tarefa)
