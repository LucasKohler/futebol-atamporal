# Notas de orquestração — cold-load-lento-primeiro-acesso

- Sessão: 2 (Lote 2 fechado — reconexão MCP via nova sessão) | Orquestrador: agy (`gemini-4-neon`, esforço `medium`) | ADE: Orca (MODO ORCA) | Branch: `LucasKohler/cold-load-lento-primeiro-acesso`
- Trilha: Curta | Revisor: Codex (`gpt-6.2-sol`, esforço `high`)
- Run do Orca: `run_23024eb3452e`
- MCP `eng-fluxo`: usar servidor `1mcp` com prefixo `eng-fluxo_1mcp_*`. Nesta Sessão 2, após restart do servidor, o `1mcp` retornou `Tool definition is unavailable` por 3 tentativas; nova sessão aberta para reconectar na versão atualizada (PR #17 do `eng-fluxo` já está na `main` e instalado).

## Estado das fatias
- **Desbloqueios já na `dev` / `main`:**
  - PR #40 (`ci-zero-token.yml` rodando na `dev`) e PR #41 (`provas:` da API em `.agents/fabrica.yaml`) já estão na `dev` do `FutebolAtemporal`.
  - PR #17 do `eng-fluxo` (reconhecimento de `*Test.cs` e `*Tests.cs`) já está na `main` e instalado; worktree `C:/Users/lucas/orca/workspaces/eng-fluxo/fix-testes-csharp` pode ser removido após conferência.
- **Fatia 1 (API — `GET /api/home/bootstrap`)**: **PRONTO PARA `merge_seguro`**
  - PR: #36 (`LucasKohler/cold-load-lento-primeiro-acesso-1` -> `dev`).
  - Validador `dotnet test` ok; revisão Codex R2 ok (`abertos: alta 0, média 0, baixa 1 — justificado`); CI `ci-required` verde.
  - Worktree filho: `C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-1`.
- **Fatia 2 (Web — bootstrap pre-hydration, SWR e fontes)**: **PRONTO PARA `merge_seguro` (após PR #36)**
  - PR: #39 (`LucasKohler/cold-load-lento-primeiro-acesso-2` -> `dev`), commit `2d92cdac447d8bed8e15f983cdebcf5b92759905`.
  - Validador web ok (73 arquivos, 885 testes, build 22/22); revisão Codex R3 (`ctx_32ad1a728e43`, 0 achados; `abertos: alta 0, média 0, baixa 0`).
  - Worktree filho: `C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-2`.

## Próxima ação (Sessão 3)
1. Rodar `eng-fluxo_1mcp_merge_seguro(pr=36, change="cold-load-lento-primeiro-acesso", repo="C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-1")`. Se responder `aguarde`, esperar CI (`gh pr checks 36 --watch`) ou outro merge e repetir. Após `mergeado`, aguardar CI da `dev` e rodar `eng-fluxo_1mcp_conferir_dev`.
2. Rodar `eng-fluxo_1mcp_merge_seguro(pr=39, change="cold-load-lento-primeiro-acesso", repo="C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-2")`, aguardar CI da `dev` e rodar `eng-fluxo_1mcp_conferir_dev`.
3. Com PR #36 e PR #39 `MERGED` e `dev` verde: marcar `[x]` nas tarefas 1 e 2 em `tasks.md`, fazer `worker-release` e remover os worktrees filhos (`cold-load-lento-primeiro-acesso-1`, `cold-load-lento-primeiro-acesso-2` e `C:/Users/lucas/orca/workspaces/eng-fluxo/fix-testes-csharp`), arquivar o change em `openspec/changes/archive/2026-12-19-cold-load-lento-primeiro-acesso`, abrir o PR final de estado para a `dev` e avisar a fábrica via `eng-fluxo_1mcp_fila(acao="avisar")`.
