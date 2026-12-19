# Notas de orquestração — cores-times-revisao-ux-admin

- **Sessão**: 3 (fechada) · **Agente**: agy (`gemini-4-neon`, medium) · **ADE**: MODO ORCA · **Branch**: `LucasKohler/cores-times-revisao-ux-admin`
- **Run Orca**: `run_699cf7397ef9`
- **Trilha**: Completa · **Revisor**: Codex (`gpt-6.2-sol`, high) · **Worker**: Pi (`opencode-go/deepseek-v4.1-flash`, max)
- **Repositório GitHub**: `LucasKohler/futebol-atamporal` (base `dev`)

## Descobertas e ambiente
- MCP `eng-fluxo` responde via servidor `1mcp` com prefixo `eng-fluxo_1mcp_*` (ex.: `eng-fluxo_1mcp_modelos_padrao`, `eng-fluxo_1mcp_merge_seguro`, `eng-fluxo_1mcp_conferir_dev`, `eng-fluxo_1mcp_fila`). Na sessão 3 caiu com `Tool definition is unavailable` após restart do 1mcp; sessão nova reconecta.
- `.NET 10 SDK (10.0.404)` está em `C:\Users\lucas\.dotnet\dotnet.exe` (o `dotnet` padrão do PATH é 9.0.101). Passar o caminho explícito nos briefings da API e no gate 3.
- Setup automático de worktrees filhos falha com `MSB1003`; rodar `npm --prefix <worktree>/apps/web ci` quando `node_modules` não existir.
- `ThreeColorDraw.Draw` aceita `teamNames` opcional (`ThreeColorDraw.TeamNames`) na 1.2 para manter `DrawService`/`ThreeColorDrawApiTests` verdes até a 3.1.
- **PR #41** (`.agents/fabrica.yaml` + `.agents/provar-api.mjs`): mergeado na `dev` (`3fa4b472`), `dev` verde, `gate_fe07fcdbcc68` resolvido, worktree `fabrica-provas` removido.

## Estado das fatias (após Lote 3 — 0 workers rodando)
- **2.2** (`SavesCounter` + `LiveTab`): **PR #35 MERGEADO na `dev` (`507a5db0`)**, `prova ok`, CI da `dev` verde (`50525248190`), `[x]` marcado no `tasks.md`, worktree `cores-times-2-2` removido.
- **2.1** (`RowMenu` portal, `cores-times-2-1`): **PR #34** (`7520b79`), R4 ok (`alta 0, média 0, baixa 0`), 876 Vitest ok. **Pronto para `merge_seguro`**.
- **2.3** (tokens red, 4 cores, `PlayerSelect`, `cores-times-2-3`): **PR #37** (`b236589`), R3 ok (`alta 0, média 0, baixa 1`), 884 Vitest ok. **Pronto para `merge_seguro`**.
- **1.1 + 1.2** (área sensível, `cores-times-1`): **PR #38** (`b89ab2a`), `ci-required` verde, R2 ok (`alta 0, média 0, baixa 1`). Testar `merge_seguro` após #34 e #37; se ainda recusar por `*Tests.cs` (`nenhum arquivo de teste mudou`), aguardar atualização do `eng-fluxo` (não escrever `Sem prova de falha` para contornar).

## Próxima sessão (Lote 4)
1. Rodar `eng-fluxo_1mcp_conferir_dev` (confirmar `507a5db0` verde).
2. Rodar `eng-fluxo_1mcp_merge_seguro` um por vez nos PRs **#34** (`cores-times-2-1`), **#37** (`cores-times-2-3`) e **#38** (`cores-times-1`), sempre acompanhando `gh pr checks <n> --watch`, CI da `dev` e `conferir_dev`; a cada merge confirmado na `dev`, marcar `[x]` no `tasks.md`, liberar worker (`worker-release`) e remover o worktree filho.
3. Assim que **PR #38** entrar na `dev`, dar `git fetch origin` e lançar **Onda 3** (`3.1` e `3.2` em paralelo) a partir de `origin/dev`.
4. Assim que `2.3`, `3.1` e `3.2` estiverem na `dev`, lançar **Onda 4** (`4.1`), depois **Onda 5** (`5.1`–`5.4` em paralelo) e **Onda 6** (`6.1`).
