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
- **Bloqueio atual no `merge_seguro`** (fábrica avisada via `eng-fluxo_1mcp_fila`):
  1. `.agents/fabrica.yaml` na `dev` só tem `checagens: [ci-required]` e não tem a seção `provas:`: PR #35 (com `ci-required` verde) falhou com `sem comando em provas de .agents/fabrica.yaml (lido na base) para: apps/web/src/components/admin/live/LiveTab.test.tsx`.
  2. PR #38 (com `ci-required` verde) foi recusado com `código mudou sem teste` porque `provar_falha` não reconhece arquivos C# `*Tests.cs` (altera 3 arquivos em `apps/api/tests/`).

## Estado das fatias (após Lote 3 — 0 workers rodando, todos os 4 PRs limpos e revisados)
- **1.1 + 1.2** (área sensível, `cores-times-1`): **PR #38**, `ci-required` verde, R2 ok (`alta 0, média 0, baixa 1`). Bloqueado em `provar_falha` (`*Tests.cs`).
- **2.2** (`SavesCounter` + `LiveTab`, `cores-times-2-2`): **PR #35**, `ci-required` verde, R1 ok (`alta 0, média 0, baixa 3`). Bloqueado em `provas` ausente em `.agents/fabrica.yaml`.
- **2.1** (`RowMenu` portal, `cores-times-2-1`): **PR #34** (`7520b79`), R4 ok (`alta 0, média 0, baixa 0`), 876 Vitest ok. Aguardando `provas` em `.agents/fabrica.yaml` para `merge_seguro`.
- **2.3** (tokens red, 4 cores, `PlayerSelect`, `cores-times-2-3`): **PR #37** (`b236589`), R3 ok (`alta 0, média 0, baixa 1`), 884 Vitest ok. Aguardando `provas` em `.agents/fabrica.yaml` para `merge_seguro`.

## Próxima sessão (Lote 4)
1. Assim que `.agents/fabrica.yaml` na `dev` tiver `provas:` configurado (e o suporte a `*Tests.cs` no `eng-fluxo`), rodar `eng-fluxo_1mcp_merge_seguro` + `eng-fluxo_1mcp_conferir_dev` nos PRs #38, #35, #34 e #37, marcar `[x]` no `tasks.md`, fazer `worker-release` e remover os 4 worktrees filhos.
2. Com `origin/dev` atualizado após PR #38, lançar **Onda 3** (`3.1` e `3.2` em paralelo), depois **Onda 4** (`4.1`), **Onda 5** (`5.1`–`5.4`) e **Onda 6** (`6.1`).
