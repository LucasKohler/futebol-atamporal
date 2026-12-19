# Notas de orquestração — cores-times-revisao-ux-admin

- **Sessão**: 1 (fechada) · **Agente**: agy (`gemini-4-neon`, medium) · **ADE**: MODO ORCA · **Branch**: `LucasKohler/cores-times-revisao-ux-admin`
- **Run Orca**: `run_699cf7397ef9`
- **Trilha**: Completa · **Revisor**: Codex (`gpt-6.2-sol`, high) · **Worker**: Pi (`opencode-go/deepseek-v4.1-flash`, max)
- **Repositório GitHub**: `LucasKohler/futebol-atamporal` (base `dev`)

## Descobertas e ambiente
- MCPs `eng-fluxo` e `hindsight` não abriram na sessão 1; passos mecânicos feitos à mão (sem `merge_seguro`: não rodar `gh pr merge`, avisar Lucas ou usar `merge_seguro` se o MCP abrir na sessão 2).
- `.NET 10 SDK (10.0.404)` está em `C:\Users\lucas\.dotnet\dotnet.exe` (o `dotnet` padrão do PATH é 9.0.101). Passar o caminho explícito nos briefings da API e no gate 3.
- Setup automático de worktrees filhos falha com `MSB1003`; rodar `npm --prefix <worktree>/apps/web ci` quando `node_modules` não existir.
- `ThreeColorDraw.Draw` aceita `teamNames` opcional (`ThreeColorDraw.TeamNames`) na 1.2 para manter `DrawService`/`ThreeColorDrawApiTests` verdes até a 3.1.

## Estado das fatias (Lote 1 — 5 tarefas aceitas, 4 PRs abertos)
- **1.1 + 1.2** (área sensível, `cores-times-1`): PR #38 (`2b10846`), 477/477 testes .NET 10 passando. Falta: CI + revisão cruzada R1 (Codex, apontando arquivos de área sensível) + merge na `dev`.
- **2.1** (`RowMenu` portal, `cores-times-2-1`): PR #34 (`b3abbe9`), 874 Vitest ok. Revisão R1 (4 achados corrigidos) e R2 (`codex ctx_4dfc3e3fae07`: 0 alta, 1 média, 0 baixa). **Portão aberto `gate_741a5a6e7f0e`** aguardando decisão do Lucas.
- **2.2** (`SavesCounter` + `LiveTab`, `cores-times-2-2`): PR #35 (`5d4aa2b`), CI verde, revisão R1 (`codex ctx_18e382c449e6`: 0 alta, 0 média, 3 baixas) comentada no PR. **Pronto para merge na `dev`**.
- **2.3** (tokens red, 4 cores, `PlayerSelect`, `cores-times-2-3`): PR #37 (`be3e66e`), 874 Vitest ok. Falta: CI + revisão cruzada R1 (Codex) + merge na `dev`.
- `[x]` no `tasks.md` só entra após cada PR ser mergeado na `dev` (passo P.6).

## Próxima sessão (Lote 2)
1. Conferir `gate-list` (`gate_741a5a6e7f0e` no PR #34) e se PRs #35, #37, #38 já foram mergeados na `dev` (ou rodar `merge_seguro` se o MCP `eng-fluxo` abrir).
2. Rodar revisão cruzada R1 (Codex `gpt-6.2-sol`, high) nos PRs #37 (`2.3`) e #38 (`1.1+1.2`) após CI verde.
3. Assim que PR #38 (`1.1+1.2`) entrar na `dev`, lançar Onda 3 (`3.1` e `3.2` em paralelo) a partir de `origin/dev`.
4. Assim que `2.3`, `3.1` e `3.2` entrarem na `dev`, lançar Onda 4 (`4.1`).
