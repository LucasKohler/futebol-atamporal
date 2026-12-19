# Notas de orquestração — cold-load-lento-primeiro-acesso

- Sessão: 3 (fechada por perda de conexão `1mcp` após 3m de espera de CI) | Orquestrador: agy (`gemini-4-neon`, esforço `medium`) | ADE: Orca (MODO ORCA) | Branch: `LucasKohler/cold-load-lento-primeiro-acesso`
- Trilha: Curta | Revisor: Codex (`gpt-6.2-sol`, esforço `medium`)
- Run do Orca: `run_23024eb3452e`
- MCP `eng-fluxo`: usar servidor `1mcp` com prefixo `eng-fluxo_1mcp_*`. Funciona logo ao abrir a sessão, mas perde a conexão (`Tool definition is unavailable` nas 3 tentativas) após ~3 min de espera de CI. Se cair de novo após espera de CI, abrir sessão nova imediatamente após o CI ficar verde.

## Estado das fatias
- **Desbloqueios já na `dev` / `main`:**
  - PR #40 (`ci-zero-token.yml` rodando na `dev`) e PR #41 (`provas:` da API em `.agents/fabrica.yaml`) já estão na `dev` do `FutebolAtemporal`.
  - PR #17 do `eng-fluxo` já está na `main` e instalado; worktree `C:/Users/lucas/orca/workspaces/eng-fluxo/fix-testes-csharp` pode ser removido após conferência.
- **Fatia 1 (API — `GET /api/home/bootstrap`)**: **CI VERDE COM `dev` ATUALIZADA — CHAMAR `merge_seguro` IMEDIATAMENTE**
  - PR: #36 (`LucasKohler/cold-load-lento-primeiro-acesso-1` -> `dev`).
  - `merge_seguro` atualizou a branch com `dev` e o CI (`runs/50527071671`) passou 100% (`ci-required pass`, `dotnet-backend pass`, `web-frontend pass`, `security-scanners pass`, `Vercel pass`).
  - Worktree filho: `C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-1`.
- **Fatia 2 (Web — bootstrap pre-hydration, SWR e fontes)**: **PRONTO PARA `merge_seguro` (após PR #36)**
  - PR: #39 (`LucasKohler/cold-load-lento-primeiro-acesso-2` -> `dev`), commit `2d92cdac447d8bed8e15f983cdebcf5b92759905`.
  - Validador web ok (73 arquivos, 885 testes, build 22/22); revisão Codex R3 (`ctx_32ad1a728e43`, 0 achados; `abertos: alta 0, média 0, baixa 0`).
  - Worktree filho: `C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-2`.

## Próxima ação (Sessão 4)
1. **Imediatamente** (antes de qualquer comando longo): chamar `eng-fluxo_1mcp_merge_seguro(pr=36, change="cold-load-lento-primeiro-acesso", repo="C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-1")`.
2. Após `mergeado`: aguardar CI da `dev` (`gh run list --branch dev --limit 1`, depois `gh run watch <id>`) e rodar `eng-fluxo_1mcp_conferir_dev`.
3. Rodar `eng-fluxo_1mcp_merge_seguro(pr=39, change="cold-load-lento-primeiro-acesso", repo="C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-2")`, aguardar CI da branch/dev e rodar `eng-fluxo_1mcp_conferir_dev`.
4. Com PR #36 e PR #39 `MERGED` e `dev` verde: marcar `[x]` em `tasks.md`, `worker-release`, remover worktrees filhos, arquivar change em `openspec/changes/archive/2026-12-19-cold-load-lento-primeiro-acesso`, abrir PR final de estado para `dev` e avisar a fábrica via `eng-fluxo_1mcp_fila(acao="avisar")`.
