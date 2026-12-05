# Notas de orquestração: fidelidade-stitch-telas
Sessão 1 | Claude (Opus 5.5) | 2026-12-05 | ADE: Orca run_c805f3df981b | branch: LucasKohler/feat/review-design
Lote 1 fechado (1.1, 1.2, 1.3, 1.4 aceitas; 3/3 de código vindas de worker, 1ª tentativa).
Próxima tarefa: conferir 2.1, 2.2, 3.1 (em andamento); depois 2.3 (dep. 2.1) e 3.2 (dep. 3.1). 6.4 feita (7927797).

## Decisões (com o porquê)
- Workers só têm shell `npm --prefix apps/web*` e git: playwright via `npm --prefix apps/web exec -- playwright ...`.
- Simulação: `e2e/fixtures/mock-api.ts`, presets `createState({ stage: registration-open|match-day|round-closed|overdue; live: none|in-progress|check|closed; rankingPosition })`.
- Capturas (em apps/web): `STITCH_REVIEW_DIR=stitch-review E2E_BASE_URL=http://127.0.0.1:<porta> npx playwright test stitch-review --project=mobile-375` e `npm run stitch:pairs -- stitch-review`. Subir um `next dev` próprio em porta livre (a 3100 pode estar ocupada por outro worktree e servir outro código).
- Linha de base "antes": 31 pares em `antes/` desta pasta, fora do git (5,7 MB; `antes/.gitignore`). Anexar ao PR junto com os "depois".
- Lotes 2 e 3 em paralelo por arquivo: 2.1 (AppShell/shell.ts), 2.2 (AdminShell/AdminTabs), 3.1 (components/ui) juntos; 2.3 após 2.1; 3.2 após 3.1 (mesmos arquivos de ui).
- 6.4: coluna nova WaitlistedAt (decisão do Lucas, design 7 atualizado); migração RegistrationWaitlistedAt nas duas pastas; EnteredAt no fim do record.
- 6.4 (API, dotnet) fica com o orquestrador, como na proposta.

## Preferências e correções do Lucas
- Usar a orquestração do Orca (Run, task-create, worker-start new-child com --base-branch).
- Seguir todos os lotes nesta conversa, sem parar na virada, até a revisão cruzada.

## Tentativas rejeitadas (tarefa: motivo)
- nenhuma

## Pendências e dúvidas abertas
- Na captura fullPage a barra inferior fixa aparece no meio da imagem (ex.: pares 10 e 16b). Avaliar no lote 2 (AppShell) ou no spec de capturas, escondendo elementos fixos ou capturando com a barra no fim.
- Recall no Hindsight da sessão 1 foi interrompido (sem resultado).

## Workers em andamento (dispatch: tarefa)
- ctx_15fea03f4aeb: 2.1 (task_3d8d0f49f960), fst-2-1-appshell (inclui ajuste da barra fixa nas capturas)
- ctx_65c0560233c6: 2.2 (task_6dc02ad23132), fst-2-2-adminshell
- ctx_0a7ecfec82bc: 3.1 (task_c54a543d92d1), fst-3-1-ui-base
- Briefings em %TEMP%/fst (common.md + tNN.md)
