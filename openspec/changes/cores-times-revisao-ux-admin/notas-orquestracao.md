# Notas de orquestração — cores-times-revisao-ux-admin

- **Sessão**: 3 (fechada) · **Agente**: agy (`gemini-4-neon`, medium) · **ADE**: MODO ORCA · **Branch**: `LucasKohler/cores-times-revisao-ux-admin`
- **Run Orca**: `run_699cf7397ef9`
- **Trilha**: Completa · **Revisor**: Codex (`gpt-6.2-sol`, high) · **Worker**: Pi (`opencode-go/deepseek-v4.1-flash`, max)
- **Repositório GitHub**: `LucasKohler/futebol-atamporal` (base `dev`)

## Descobertas e ambiente
- MCP `eng-fluxo` responde normalmente via servidor `1mcp` com prefixo `eng-fluxo_1mcp_*` (ex.: `eng-fluxo_1mcp_modelos_padrao`, `eng-fluxo_1mcp_merge_seguro`, `eng-fluxo_1mcp_fila`).
- `.NET 10 SDK (10.0.404)` está em `C:\Users\lucas\.dotnet\dotnet.exe` (o `dotnet` padrão do PATH é 9.0.101). Passar o caminho explícito nos briefings da API e no gate 3.
- Setup automático de worktrees filhos falha com `MSB1003`; rodar `npm --prefix <worktree>/apps/web ci` quando `node_modules` não existir.
- `ThreeColorDraw.Draw` aceita `teamNames` opcional (`ThreeColorDraw.TeamNames`) na 1.2 para manter `DrawService`/`ThreeColorDrawApiTests` verdes até a 3.1.
- **Bloqueio de CI**: `eng-fluxo_1mcp_merge_seguro` recusou os 4 PRs com `CI do PR: ci-required ausente` porque `.github/workflows/ci-zero-token.yml` tem `on.pull_request.branches: [main]` (não inclui `dev`). Mudança em CI exige PR próprio com merge do Lucas; fábrica avisada via `eng-fluxo_1mcp_fila`.

## Estado das fatias (após Lote 3 — 0 workers rodando, todos os 4 PRs limpos e revisados)
- **1.1 + 1.2** (área sensível, `cores-times-1`): **PR #38** (`b89ab2a`), 480/480 .NET 10 ok, R2 ok (`alta 0, média 0, baixa 1`). Bloqueado só por `ci-required ausente`.
- **2.2** (`SavesCounter` + `LiveTab`, `cores-times-2-2`): **PR #35** (`5d4aa2b`), 863 Vitest ok, R1 ok (`alta 0, média 0, baixa 3`). Bloqueado só por `ci-required ausente`.
- **2.1** (`RowMenu` portal, `cores-times-2-1`): **PR #34** (`7520b79`), R4 ok (`codex ctx_f6aad8b97fc5`: `alta 0, média 0, baixa 0`), 876 Vitest ok. Bloqueado só por `ci-required ausente`.
- **2.3** (tokens red, 4 cores, `PlayerSelect`, `cores-times-2-3`): **PR #37** (`b236589`), R3 ok (`codex ctx_1e63f05116db`: `alta 0, média 0, baixa 1`), 884 Vitest ok. Bloqueado só por `ci-required ausente`.

## Próxima sessão (Lote 4)
1. Assim que o ajuste do `.github/workflows/ci-zero-token.yml` (incluindo `dev`) entrar na `dev`, chamar `eng-fluxo_1mcp_merge_seguro` para os PRs #38, #35, #34 e #37 (um de cada vez; se devolver `aguarde` após atualizar com `dev`, acompanhar `gh pr checks --watch` e chamar de novo), rodar `eng-fluxo_1mcp_conferir_dev`, marcar `[x]` no `tasks.md`, fazer `worker-release` e remover os 4 worktrees filhos.
2. Com `origin/dev` atualizado após PR #38, lançar **Onda 3** (`3.1` e `3.2` em paralelo).
3. Depois **Onda 4** (`4.1`), **Onda 5** (`5.1`–`5.4` em paralelo) e **Onda 6** (`6.1`).
