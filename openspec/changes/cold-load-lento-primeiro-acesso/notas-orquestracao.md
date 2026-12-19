# Notas de orquestração — cold-load-lento-primeiro-acesso

- Sessão: 2 (Lote 2 — correção R2 concluída; aguardando merge dos PRs #36 e #39 na `dev`) | Orquestrador: agy (`gemini-4-neon`, esforço `medium`) | ADE: Orca (MODO ORCA) | Branch: `LucasKohler/cold-load-lento-primeiro-acesso`
- Trilha: Curta | Revisor: Codex (`gpt-6.2-sol`, esforço `high`)
- Run do Orca: `run_23024eb3452e`
- MCPs ausentes na sessão: `eng-fluxo` e `hindsight` não abriram; passos mecânicos feitos à mão (sem `merge_seguro`, o merge dos PRs #36 e #39 na `dev` depende do Lucas).

## Estado das fatias
- **Fatia 1 (API — `GET /api/home/bootstrap`)**: **PRONTO PARA MERGE NA `dev`**
  - PR: #36 (`LucasKohler/cold-load-lento-primeiro-acesso-1` -> `dev`), commit `14c95cf536b2efea20628c73b43a7a2c9b09b842`.
  - Validador: `dotnet test apps/api/FutebolAtemporal.slnx` ok (Domain 226/226, Api 230/230). CI: verde.
  - Revisão Codex: R1 (`ctx_79cc25c6772f`), R2 (`ctx_f19f5dd308ae`, abertos: alta 0, média 0, baixa 1 — justificado). Comentário oficial no PR #36.
  - Worktree filho: `C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-1` (manter até `MERGED`).
- **Fatia 2 (Web — bootstrap pre-hydration, SWR e fontes)**: **PRONTO PARA MERGE NA `dev`**
  - PR: #39 (`LucasKohler/cold-load-lento-primeiro-acesso-2` -> `dev`), commit `2d92cdac447d8bed8e15f983cdebcf5b92759905`.
  - Correção do portão `gate_95682e6d2ae9` aplicada por `pi ctx_5be0d3a73b27`: `withBootstrapTimeout` invalida `bootstrapGeneration` no timeout de 15 s + 2 testes em `api.cache.test.ts` (handle e `response.json()` atrasados não hidratam nem sobrescrevem cache).
  - Validador: `npm --prefix apps/web run lint && typecheck && test && build` ok (73 arquivos, 885 testes, 22/22 páginas). CI: verde.
  - Revisão Codex: R1 (`ctx_cab4e13df825`), R2 (`ctx_0c5b4ec54b5e`, 1 justificado `api.ts:917`; achado médio `api.ts:1157` corrigido em `2d92cda`).
  - Worktree filho: `C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-2` (manter até `MERGED`).

## Próxima ação (após merge dos PRs #36 e #39 na `dev`)
1. Confirmar que PR #36 e PR #39 estão `MERGED` na `dev` e que o CI da `dev` ficou verde.
2. Marcar `[x]` nas tarefas 1 e 2 em `tasks.md`, fazer `worker-release` e remover os 2 worktrees filhos (`cold-load-lento-primeiro-acesso-1` e `-2`).
3. Arquivar o change em `openspec/changes/archive/2026-12-19-cold-load-lento-primeiro-acesso`, abrir o PR final de estado para a `dev` e fazer 1 `retain` no Hindsight (quando o MCP estiver disponível).
