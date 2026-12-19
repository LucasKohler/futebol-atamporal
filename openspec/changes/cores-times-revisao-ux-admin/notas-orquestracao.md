# Notas de orquestração — cores-times-revisao-ux-admin

- **Sessão**: 4 (fechada) · **Agente**: agy (`gemini-4-neon`, medium) · **ADE**: MODO ORCA · **Branch**: `LucasKohler/cores-times-revisao-ux-admin`
- **Run Orca**: `run_699cf7397ef9`
- **Trilha**: Completa · **Revisor**: Codex (`gpt-6.2-sol`, medium) · **Worker**: Pi (`opencode-go/deepseek-v4.1-flash`, max)
- **Repositório GitHub**: `LucasKohler/futebol-atamporal` (base `dev`)

## Descobertas e ambiente
- MCP `eng-fluxo` responde via servidor `1mcp` com prefixo `eng-fluxo_1mcp_*` (não aparece na lista de MCPs do agy, mas funciona). Na sessão 4 caiu com `Tool definition is unavailable` (3 tentativas com 20s) após o merge do PR #34; sessão nova reconecta.
- `.NET 10 SDK (10.0.404)` está em `C:\Users\lucas\.dotnet\dotnet.exe` (o `dotnet` padrão do PATH é 9.0.101). Passar o caminho explícito nos briefings da API e no gate 3.
- Setup automático de worktrees filhos falha com `MSB1003`; rodar `npm --prefix <worktree>/apps/web ci` quando `node_modules` não existir.
- `ThreeColorDraw.Draw` aceita `teamNames` opcional (`ThreeColorDraw.TeamNames`) na 1.2 para manter `DrawService`/`ThreeColorDrawApiTests` verdes até a 3.1.
- Aviso da configuração da fábrica: o `eng-fluxo` com a correção do C# (`*Test.cs` e `*Tests.cs`) já está instalado. Se o PR #38 ainda responder `nenhum arquivo de teste mudou`, avisar com `eng-fluxo_1mcp_fila(acao="avisar")` e o erro exato.

## Estado das fatias (após Lote 4 — 0 workers rodando)
- **2.2** (`SavesCounter` + `LiveTab`): **PR #35 MERGEADO na `dev` (`507a5db0`)**, CI verde (`50525248190`), `[x]` no `tasks.md`, worktree `cores-times-2-2` removido.
- **2.1** (`RowMenu` portal): **PR #34 MERGEADO na `dev` (`15afcf5a`)**, `prova ok`, CI da `dev` verde (`50526446574`), `[x]` no `tasks.md`, worker `ctx_80430480612a` liberado e worktree `cores-times-2-1` removido. Falta apenas `conferir_dev` no início da próxima sessão.
- **2.3** (tokens red, 4 cores, `PlayerSelect`, `cores-times-2-3`): **PR #37** (`b236589`), R3 ok (`alta 0, média 0, baixa 1`), 884 Vitest ok. **Pronto para `merge_seguro`**.
- **1.1 + 1.2** (área sensível, `cores-times-1`): **PR #38** (`b89ab2a`), `ci-required` verde, R2 ok (`alta 0, média 0, baixa 1`). **Pronto para `merge_seguro`** após #37.

## Próxima sessão (Lote 5)
1. Rodar `eng-fluxo_1mcp_conferir_dev` (confirmar `15afcf5a` verde).
2. Rodar `eng-fluxo_1mcp_merge_seguro` um por vez nos PRs **#37** (`cores-times-2-3`) e **#38** (`cores-times-1`), sempre acompanhando `gh pr checks <n> --watch`, CI da `dev` e `conferir_dev`; a cada merge confirmado na `dev`, marcar `[x]` no `tasks.md`, liberar worker retido (`ctx_ce4719092d54` em `2-3`, `ctx_427d09227aba` em `1`) e remover o worktree filho.
3. Se o PR #38 ainda responder `nenhum arquivo de teste mudou`, avisar via `eng-fluxo_1mcp_fila(acao="avisar")` com o erro exato (não contornar com `Sem prova de falha`).
4. Assim que **PR #38** entrar na `dev`, dar `git fetch origin` e lançar **Onda 3** (`3.1` e `3.2` em paralelo) a partir de `origin/dev`, depois **Onda 4** (`4.1`), **Onda 5** (`5.1`–`5.4` em paralelo) e **Onda 6** (`6.1`).
