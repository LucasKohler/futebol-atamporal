# Notas de orquestração — cold-load-lento-primeiro-acesso

- Sessão: 4 (fechada por perda de conexão `1mcp` após espera de CI da `dev` do PR #39) | Orquestrador: agy (`gemini-4-neon`, esforço `medium`) | ADE: Orca (MODO ORCA) | Branch: `LucasKohler/cold-load-lento-primeiro-acesso`
- Trilha: Curta | Revisor: Codex (`gpt-6.2-sol`, esforço `medium`)
- Run do Orca: `run_23024eb3452e`
- MCP `eng-fluxo`: usar servidor `1mcp` com prefixo `eng-fluxo_1mcp_*`. Na abertura pode exigir até 3 tentativas de 20s; após espera de CI (>2 min) pode desconectar permanentemente.

## Estado das fatias
- **Fatia 1 (API — `GET /api/home/bootstrap`)**: **CONCLUÍDA E NA `dev`**
  - PR #36 `MERGED` em `7c178a3b` via `merge_seguro` (revisão Codex `ctx_f19f5dd308ae`, 1 baixa em aberto).
  - CI da `dev` (`50527920928`) verde; `conferir_dev` ok (`dev verde em 7c178a3b`).
  - `[x]` marcado em `tasks.md`; dispatch `ctx_54333e893558` liberado e worktree filho `cold-load-lento-primeiro-acesso-1` removido.
- **Fatia 2 (Web — bootstrap pre-hydration, SWR e fontes)**: **MERGEADA NA `dev` — FALTA `conferir_dev` E ENCERRAMENTO**
  - PR #39 `MERGED` em `0992d255` via `merge_seguro` (revisão Codex `ctx_32ad1a728e43`, 0 achados em aberto).
  - CI da `dev` (`50528725438`) verde (2m14s: `ci-required`, `dotnet-backend`, `web-frontend`, `security-scanners`, `detect` todos `pass`).
  - Worktree filho pendente de remoção (após `conferir_dev`): `C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-2` (dispatch retido `ctx_5be0d3a73b27`).

## Próxima ação (Sessão 5 — encerramento)
1. **Imediatamente**: chamar `eng-fluxo_1mcp_conferir_dev(repo="C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso")` e `eng-fluxo_1mcp_metricas(dias_orca=7)`.
2. Com `conferir_dev` ok: marcar `[x]` na tarefa 2 em `tasks.md`, confirmar PR #39 `MERGED`, rodar `orca orchestration worker-release --environment local --dispatch ctx_5be0d3a73b27` e `orca worktree rm --worktree path:C:/Users/lucas/orca/workspaces/FutebolAtemporal/cold-load-lento-primeiro-acesso-2 --force --delete-branch`.
3. Conferir `orca worktree list --json` sem worktrees filhos de `cold-load-lento-primeiro-acesso`.
4. Arquivar change movendo `openspec/changes/cold-load-lento-primeiro-acesso` para `openspec/changes/archive/2026-12-19-cold-load-lento-primeiro-acesso`, commitar estado, fazer push e abrir PR final de estado para `dev` (não mergear na `main`).
5. Fazer 1 `retain` no Hindsight (bank `eng-futebolatemporal`, até 2.500 caracteres) e avisar a fábrica via `eng-fluxo_1mcp_fila(acao="avisar", ...)`.
