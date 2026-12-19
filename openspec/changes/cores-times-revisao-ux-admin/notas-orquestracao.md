# Notas de orquestração — cores-times-revisao-ux-admin

- **Sessão**: 3 (fechada) · **Agente**: agy (`gemini-4-neon`, medium) · **ADE**: MODO ORCA · **Branch**: `LucasKohler/cores-times-revisao-ux-admin`
- **Run Orca**: `run_699cf7397ef9`
- **Trilha**: Completa · **Revisor**: Codex (`gpt-6.2-sol`, high) · **Worker**: Pi (`opencode-go/deepseek-v4.1-flash`, max)
- **Repositório GitHub**: `LucasKohler/futebol-atamporal` (base `dev`)

## Descobertas e ambiente
- MCP `eng-fluxo` responde normalmente via servidor `1mcp` com prefixo `eng-fluxo_1mcp_*`.
- `.NET 10 SDK (10.0.404)` está em `C:\Users\lucas\.dotnet\dotnet.exe` (o `dotnet` padrão do PATH é 9.0.101).
- Setup automático de worktrees filhos falha com `MSB1003`; rodar `npm --prefix <worktree>/apps/web ci` quando `node_modules` não existir.
- `ThreeColorDraw.Draw` aceita `teamNames` opcional (`ThreeColorDraw.TeamNames`) na 1.2 para manter `DrawService`/`ThreeColorDrawApiTests` verdes até a 3.1.
- **PR #41** (`fabrica-provas`, `ed93f5d`, `ci-required` verde): PR separado autorizado pelo Lucas para declarar `provas:` da Web (`npx vitest run {arquivos}`) e da API (`node ../../.agents/provar-api.mjs {arquivos}`) em `.agents/fabrica.yaml`, mantendo `ci-required` e a exigência de provas. Aguardando merge do Lucas na `dev` (limpar worktree `fabrica-provas` após merge).
- Nota para `eng-fluxo`: `prova.py` ainda precisa reconhecer `*Tests.cs` em `_EXECUTAVEIS` (e `error CS` / `Failed!`) para o PR #38 passar no `provar_falha`.

## Estado das fatias (após Lote 3 — 0 workers rodando, todos os 4 PRs limpos e revisados)
- **1.1 + 1.2** (área sensível, `cores-times-1`): **PR #38**, `ci-required` verde, R2 ok (`alta 0, média 0, baixa 1`). Aguarda PR #41 + suporte a `*Tests.cs` no `eng-fluxo`.
- **2.2** (`SavesCounter` + `LiveTab`, `cores-times-2-2`): **PR #35**, `ci-required` verde, R1 ok (`alta 0, média 0, baixa 3`). Aguarda merge do PR #41 na `dev`.
- **2.1** (`RowMenu` portal, `cores-times-2-1`): **PR #34** (`7520b79`), R4 ok (`alta 0, média 0, baixa 0`), 876 Vitest ok. Aguarda merge do PR #41 na `dev`.
- **2.3** (tokens red, 4 cores, `PlayerSelect`, `cores-times-2-3`): **PR #37** (`b236589`), R3 ok (`alta 0, média 0, baixa 1`), 884 Vitest ok. Aguarda merge do PR #41 na `dev`.

## Próxima sessão (Lote 4)
1. Assim que o Lucas mergear o **PR #41** na `dev`, limpar o worktree `fabrica-provas` e chamar `eng-fluxo_1mcp_merge_seguro` + `eng-fluxo_1mcp_conferir_dev` nos PRs #35, #34, #37 e #38 (assim que `*Tests.cs` for suportado no `eng-fluxo`), marcar `[x]` no `tasks.md`, fazer `worker-release` e remover os 4 worktrees filhos.
2. Com `origin/dev` atualizado após PR #38, lançar **Onda 3** (`3.1` e `3.2` em paralelo), depois **Onda 4** (`4.1`), **Onda 5** (`5.1`–`5.4`) e **Onda 6** (`6.1`).
