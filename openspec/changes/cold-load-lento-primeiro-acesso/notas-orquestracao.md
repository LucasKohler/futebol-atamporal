# Notas de orquestração — cold-load-lento-primeiro-acesso

- Sessão: 1 (Lote 1 fechado — 8 resultados de worker tratados) | Orquestrador: agy (`gemini-4-neon`, esforço `medium`) | ADE: Orca (MODO ORCA) | Branch: `LucasKohler/cold-load-lento-primeiro-acesso`
- Trilha: Curta | Revisor: Codex (`gpt-6.2-sol`, esforço `high`)
- Run do Orca: `run_23024eb3452e`
- MCPs ausentes na sessão: `eng-fluxo` e `hindsight` não abriram; passos mecânicos feitos à mão.

## Estado das fatias
- **Fatia 1 (API — `GET /api/home/bootstrap`)**: **PRONTO PARA MERGE NA `dev`**
  - PR: #36 (`LucasKohler/cold-load-lento-primeiro-acesso-1` -> `dev`), commit `14c95cf536b2efea20628c73b43a7a2c9b09b842`.
  - Validador: `dotnet test apps/api/FutebolAtemporal.slnx` ok (SDK 10 em `C:\Users\lucas\.dotnet\dotnet.exe`; Domain 226/226, Api 230/230). CI: verde.
  - Revisão Codex: R1 (`ctx_79cc25c6772f`), R2 (`ctx_f19f5dd308ae`, abertos: alta 0, média 0, baixa 1 — justificado). Comentário oficial no PR #36.
  - Worktree filho: `C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-1` (manter até `MERGED`).
- **Fatia 2 (Web — bootstrap pre-hydration, SWR e fontes)**: **DECISÃO RESOLVIDA — CORRIGIR `api.ts:1157` ANTES DO MERGE**
  - PR: #39 (`LucasKohler/cold-load-lento-primeiro-acesso-2` -> `dev`), commit `3b190006fca093afb0f4672a23f1b4a5ade493a9`.
  - Validador: `npm --prefix apps/web run lint && typecheck && test && build` ok (73 arquivos, 883 testes, 22/22 páginas). CI: verde.
  - Revisão Codex: R1 (`ctx_cab4e13df825`), R2 (`ctx_0c5b4ec54b5e`, abertos: alta 0, média 1 `api.ts:1157`, baixa 0; 1 justificado `api.ts:917`).
  - Portão `gate_95682e6d2ae9` **RESOLVIDO**: resposta do Lucas = "Corrigir antes de integrar" (invalidar `bootstrapGeneration` no timeout do bootstrap em `apps/web/src/lib/api.ts:1157` + teste garantindo que JSON atrasado após 15 s não hidrata o cache).
  - Worktree filho: `C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-2` (worker `pi ctx_6b16b9dd511b` ainda aberto ali).

## Próxima ação (Sessão 2 / Lote 2)
1. Aplicar a correção em `apps/web/src/lib/api.ts:1157` + teste em `api.cache.test.ts` no worktree da Fatia 2 (`pi ctx_6b16b9dd511b` ou `correção pequena`), rodar validador web completo, commitar, dar push no PR #39, aguardar CI verde e atualizar comentário de revisão.
2. Conferir se PR #36 e PR #39 já foram mergeados na `dev` (ou avisar Lucas se ainda aguardam merge sem `merge_seguro`). Quando ambos estiverem `MERGED`: marcar `[x]` em `tasks.md`, remover os 2 worktrees filhos, arquivar o change e abrir o PR final de estado + retain no Hindsight.
