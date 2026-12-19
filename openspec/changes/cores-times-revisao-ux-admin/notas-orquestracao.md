# Notas de orquestração — cores-times-revisao-ux-admin

- **Sessão**: 3 (fechada) · **Agente**: agy (`gemini-4-neon`, medium) · **ADE**: MODO ORCA · **Branch**: `LucasKohler/cores-times-revisao-ux-admin`
- **Run Orca**: `run_699cf7397ef9`
- **Trilha**: Completa · **Revisor**: Codex (`gpt-6.2-sol`, high) · **Worker**: Pi (`opencode-go/deepseek-v4.1-flash`, max)
- **Repositório GitHub**: `LucasKohler/futebol-atamporal` (base `dev`)

## Descobertas e ambiente
- MCPs `eng-fluxo` e `hindsight` não abriram nas sessões 1–3; passos mecânicos feitos via CLI (sem `merge_seguro`: nenhum `gh pr merge` foi rodado).
- `.NET 10 SDK (10.0.404)` está em `C:\Users\lucas\.dotnet\dotnet.exe` (o `dotnet` padrão do PATH é 9.0.101). Passar o caminho explícito nos briefings da API e no gate 3.
- Setup automático de worktrees filhos falha com `MSB1003`; rodar `npm --prefix <worktree>/apps/web ci` quando `node_modules` não existir.
- `ThreeColorDraw.Draw` aceita `teamNames` opcional (`ThreeColorDraw.TeamNames`) na 1.2 para manter `DrawService`/`ThreeColorDrawApiTests` verdes até a 3.1.

## Estado das fatias (após Lote 3 — 0 workers rodando)
- **1.1 + 1.2** (área sensível, `cores-times-1`): **PR #38** (`b89ab2a`), 480/480 .NET 10 ok, R2 ok. **Pronto para merge na `dev`**.
- **2.2** (`SavesCounter` + `LiveTab`, `cores-times-2-2`): **PR #35** (`5d4aa2b`), 863 Vitest ok, R1 ok. **Pronto para merge na `dev`**.
- **2.1** (`RowMenu` portal, `cores-times-2-1`): **PR #34** (`df3a575`), correção aprovada (`gate_741a5a6e7f0e`: maior lado + `maxHeight` + `overflow-y-auto`) aplicada por `pi ctx_dae9a5aafd78`, 875 Vitest ok, CI verde. **Pronto para merge na `dev`**.
- **2.3** (tokens red, 4 cores, `PlayerSelect`, `cores-times-2-3`): **PR #37** (`b236589`), correções aprovadas (`gate_9a4ef694dbd0`: `Tab` restrito ao `PlayerSelect` + altura efetiva no flip) aplicadas por `pi ctx_59a56152bc69`, 884 Vitest ok, CI verde. **Pronto para merge na `dev`**.
- `[x]` no `tasks.md` só entra após cada PR ser mergeado na `dev` (passo P.6), junto com `worker-release` e remoção do worktree filho.

## Bloqueio atual e próxima sessão (Lote 4)
- **Bloqueio**: todas as 4 fatias das Ondas 1–2 (PRs #34, #35, #37, #38) estão prontas para merge na `dev`, e nenhuma tarefa pendente pode iniciar antes de o **PR #38** entrar na `dev` (`3.1` e `3.2` dependem de `1.2`; `4.1` depende de `2.3`, `3.1`, `3.2`).
- Assim que os PRs #34, #35, #37 e #38 forem mergeados na `dev` (pelo Lucas ou via `merge_seguro`):
  1. Marcar `[x]` em `1.1`, `1.2`, `2.1`, `2.2`, `2.3` no `tasks.md`, fazer `worker-release` e remover os 4 worktrees filhos (`cores-times-1`, `cores-times-2-1`, `cores-times-2-2`, `cores-times-2-3`).
  2. Dar `git fetch origin` e lançar **Onda 3** (`3.1` e `3.2` em paralelo) a partir de `origin/dev`.
  3. Assim que `3.1` e `3.2` entrarem na `dev`, lançar **Onda 4** (`4.1`), depois **Onda 5** (`5.1`–`5.4` em paralelo) e **Onda 6** (`6.1`).
