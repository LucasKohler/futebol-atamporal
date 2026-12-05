# Notas de orquestração: fidelidade-stitch-telas
Sessão 1 | Claude (Opus 5.5) | 2026-12-05 | ADE: Orca run_c805f3df981b | branch: LucasKohler/feat/review-design
Lote 1 fechado (1.1, 1.2, 1.3, 1.4 aceitas; 3/3 de código vindas de worker, 1ª tentativa).
Próxima tarefa: 2.1 AppShell (logotipo à esquerda, modo subpage) e lib/shell.ts.

## Decisões (com o porquê)
- Workers só têm shell `npm --prefix apps/web*` e git: playwright via `npm --prefix apps/web exec -- playwright ...`.
- Simulação: `e2e/fixtures/mock-api.ts`, presets `createState({ stage: registration-open|match-day|round-closed|overdue; live: none|in-progress|check|closed; rankingPosition })`.
- Capturas (em apps/web): `STITCH_REVIEW_DIR=stitch-review E2E_BASE_URL=http://127.0.0.1:<porta> npx playwright test stitch-review --project=mobile-375` e `npm run stitch:pairs -- stitch-review`. Subir um `next dev` próprio em porta livre (a 3100 pode estar ocupada por outro worktree e servir outro código).
- Linha de base "antes": 31 pares em `antes/` desta pasta, fora do git (5,7 MB; `antes/.gitignore`). Anexar ao PR junto com os "depois".
- Lote 2 é sequencial (componentes compartilhados, design decisão 1): 2.1 → 2.2 → 2.3, sem paralelo.
- 6.4 (API, dotnet) fica com o orquestrador, como na proposta.

## Preferências e correções do Lucas
- Usar a orquestração do Orca (Run, task-create, worker-start new-child com --base-branch).

## Tentativas rejeitadas (tarefa: motivo)
- nenhuma

## Pendências e dúvidas abertas
- Na captura fullPage a barra inferior fixa aparece no meio da imagem (ex.: pares 10 e 16b). Avaliar no lote 2 (AppShell) ou no spec de capturas, escondendo elementos fixos ou capturando com a barra no fim.
- Recall no Hindsight da sessão 1 foi interrompido (sem resultado).

## Workers em andamento (dispatch: tarefa)
- nenhum (1.1 ctx_4e2ca6ff59c3, 1.2 ctx_1dbdd0fb972a, 1.3 ctx_f6629ea9de8b liberados)
