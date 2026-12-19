# Notas de orquestração — cores-times-revisao-ux-admin

- **Sessão**: 2 (fechada) · **Agente**: agy (`gemini-4-neon`, medium) · **ADE**: MODO ORCA · **Branch**: `LucasKohler/cores-times-revisao-ux-admin`
- **Run Orca**: `run_699cf7397ef9`
- **Trilha**: Completa · **Revisor**: Codex (`gpt-6.2-sol`, high) · **Worker**: Pi (`opencode-go/deepseek-v4.1-flash`, max)
- **Repositório GitHub**: `LucasKohler/futebol-atamporal` (base `dev`)

## Descobertas e ambiente
- MCPs `eng-fluxo` e `hindsight` não abriram nas sessões 1 e 2; passos mecânicos feitos via CLI (sem `merge_seguro`: nenhum `gh pr merge` foi rodado).
- `.NET 10 SDK (10.0.404)` está em `C:\Users\lucas\.dotnet\dotnet.exe` (o `dotnet` padrão do PATH é 9.0.101). Passar o caminho explícito nos briefings da API e no gate 3.
- Setup automático de worktrees filhos falha com `MSB1003`; rodar `npm --prefix <worktree>/apps/web ci` quando `node_modules` não existir.
- `ThreeColorDraw.Draw` aceita `teamNames` opcional (`ThreeColorDraw.TeamNames`) na 1.2 para manter `DrawService`/`ThreeColorDrawApiTests` verdes até a 3.1.

## Estado das fatias (após Lote 2 — 0 workers rodando)
- **1.1 + 1.2** (área sensível, `cores-times-1`): **PR #38** (`b89ab2a`), 480/480 testes .NET 10 ok. Revisão R1 (5 achados corrigidos por `pi ctx_34d3d1444132`) e R2 (`codex ctx_ba239b3ea56f`: 0 alta, 0 média, 1 baixa) comentada no PR. **Pronto para merge na `dev`**.
- **2.2** (`SavesCounter` + `LiveTab`, `cores-times-2-2`): **PR #35** (`5d4aa2b`), 863 Vitest ok. Revisão R1 (`codex ctx_18e382c449e6`: 0 alta, 0 média, 3 baixas) comentada no PR. **Pronto para merge na `dev`**.
- **2.1** (`RowMenu` portal, `cores-times-2-1`): **PR #34** (`b3abbe9`), 874 Vitest ok. Revisão R2 (`codex ctx_4dfc3e3fae07`: 0 alta, 1 média, 0 baixa). **Decisão do Lucas (`gate_741a5a6e7f0e` resolvido)**: corrigir o `RowMenu` (escolher lado com maior espaço + `max-height` com `overflow-y-auto` em viewport muito baixa) antes de integrar.
- **2.3** (tokens red, 4 cores, `PlayerSelect`, `cores-times-2-3`): **PR #37** (`6ac4b37`), 882 Vitest ok. Revisão R1 (5 achados corrigidos por `pi ctx_ce4719092d54`) e R2 (`codex ctx_75e97abcf315`: 0 alta, 1 média, 3 baixas). **Decisão do Lucas (`gate_9a4ef694dbd0` resolvido)**: corrigir o `PlayerSelect` (listener de `Tab` só atuar se o foco estiver no gatilho/painel + usar altura efetiva no flip para cima) antes de integrar.
- `[x]` no `tasks.md` só entra após cada PR ser mergeado na `dev` (passo P.6), junto com `worker-release` e remoção do worktree filho.

## Próxima sessão (Lote 3)
1. Lançar em paralelo as correções aprovadas pelo Lucas no PR #34 (`2.1` RowMenu em `cores-times-2-1`) e no PR #37 (`2.3` PlayerSelect em `cores-times-2-3`), validar no Gate 3, fazer push e comentar a revisão final nos dois PRs.
2. Conferir se PR #38 (`1.1+1.2`) e PR #35 (`2.2`) já foram mergeados na `dev` (ou usar `merge_seguro` se o MCP `eng-fluxo` abrir); marcar `[x]` no `tasks.md` e limpar os worktrees filhos mergeados.
3. Assim que PR #38 entrar na `dev`, dar `git fetch` e lançar **Onda 3** (`3.1` e `3.2` em paralelo) a partir de `origin/dev`.
4. Assim que `2.3`, `3.1` e `3.2` entrarem na `dev`, lançar **Onda 4** (`4.1`).
