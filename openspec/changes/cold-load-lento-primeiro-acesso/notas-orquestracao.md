# Notas de orquestração — cold-load-lento-primeiro-acesso

- Sessão: 2 (Lote 2 — `eng-fluxo` ativo via servidor MCP `1mcp`, prefixo `eng-fluxo_1mcp_*`) | Orquestrador: agy (`gemini-4-neon`, esforço `medium`) | ADE: Orca (MODO ORCA) | Branch: `LucasKohler/cold-load-lento-primeiro-acesso`
- Trilha: Curta | Revisor: Codex (`gpt-6.2-sol`, esforço `high`)
- Run do Orca: `run_23024eb3452e`
- MCP `eng-fluxo`: ativo via `1mcp` (`eng-fluxo_1mcp_*`, confirmado com `modelos_padrao`). `hindsight`: indisponível nesta sessão.

## Estado das fatias
- **Fatia 1 (API — `GET /api/home/bootstrap`)**: **BLOQUEADO APENAS NO CI (`ci-required ausente`)**
  - PR: #36 (`LucasKohler/cold-load-lento-primeiro-acesso-1` -> `dev`), commit `14c95cf536b2efea20628c73b43a7a2c9b09b842`.
  - Validador: `dotnet test apps/api/FutebolAtemporal.slnx` ok (Domain 226/226, Api 230/230). Revisão Codex: R1 (`ctx_79cc25c6772f`), R2 (`ctx_f19f5dd308ae`, abertos: alta 0, média 0, baixa 1 — justificado).
  - `merge_seguro`: `recusado: PR 36, 1 motivo(s) - CI do PR: ci-required ausente`.
  - Worktree filho: `C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-1` (manter até `MERGED`).
- **Fatia 2 (Web — bootstrap pre-hydration, SWR e fontes)**: **BLOQUEADO APENAS NO CI (`ci-required ausente`)**
  - PR: #39 (`LucasKohler/cold-load-lento-primeiro-acesso-2` -> `dev`), commit `2d92cdac447d8bed8e15f983cdebcf5b92759905`.
  - Validador: `npm --prefix apps/web run lint && typecheck && test && build` ok (73 arquivos, 885 testes, build 22/22).
  - Revisão Codex: R1 (`ctx_cab4e13df825`), R2 (`ctx_0c5b4ec54b5e`, 1 justificado `api.ts:917`), R3 (`ctx_32ad1a728e43`, 0 achados em `3b19000..2d92cda`). Comentário oficial publicado no PR #39 (`abertos: alta 0, média 0, baixa 0`).
  - `merge_seguro`: `recusado: PR 39, 1 motivo(s) - CI do PR: ci-required ausente`.
  - Worktree filho: `C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-2` (manter até `MERGED`).

## Bloqueio reportado à fábrica (`eng-fluxo_1mcp_fila`)
- `.agents/fabrica.yaml` exige `ci-required`, mas `.github/workflows/ci-zero-token.yml` só dispara em `pull_request` para `branches: [main]` (não inclui `dev`, nem `push` em `dev`). Mudança em CI exige PR próprio com merge do Lucas. Fábrica avisada via `eng-fluxo_1mcp_fila(acao="avisar")`.

## Próxima ação
1. Assim que o CI `ci-required` estiver ativo para PRs na `dev`, executar `eng-fluxo_1mcp_merge_seguro` no PR #36 (depois aguardar CI da `dev` + `eng-fluxo_1mcp_conferir_dev`) e no PR #39.
2. Com ambos `MERGED` e `dev` verde: marcar `[x]` em `tasks.md`, fazer `worker-release` e remover os 2 worktrees filhos (`-1` e `-2`), arquivar o change em `openspec/changes/archive/2026-12-19-cold-load-lento-primeiro-acesso`, abrir o PR final de estado e avisar a fábrica.
