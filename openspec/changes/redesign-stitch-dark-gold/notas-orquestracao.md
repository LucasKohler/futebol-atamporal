# Notas de orquestração: redesign-stitch-dark-gold
Sessão 2 | Claude (Sonnet 5.5) | 2026-12-04 | ADE: Orca run_38a619901589 | branch: LucasKohler/feat/ui-ux-redesign
Próxima tarefa: 15.3 Revisão visual lado a lado (única pendente, 47/48 aceitas)

## Estado da 15.3
- Testes verdes: `npx playwright test` em 375 px e `reducedMotion` = 5 passaram, 1 pulado de propósito (o teste de capturas só roda no projeto `mobile-375` e com CAPTURE_DIR).
- Rolagem horizontal em 320 px: OK (teste "sem rolagem horizontal em 320 px nas telas do jogador" verde nos dois modos).
- Comparação visual app × Stitch: PENDENTE. A sessão 2 não conseguiu ver as imagens (o hook do context-mode bloqueava o Read; o PIL não existe no Python). O hook já foi removido: a próxima sessão lê os PNGs direto com Read.
- Nenhum desvio visual foi analisado nem corrigido ainda. Nada foi implementado nesta sessão.

## Capturas (14 PNGs, 375 px, fullPage)
Pasta: `C:\Users\lucas\AppData\Local\Temp\claude\8f29205c127742d7\f4d10a47-5f8e-4f9d-a75f-5787aa0e67a8\scratchpad\capturas\`
Pares `<tela>-app.png` e `<tela>-stitch.png` para: `01-login`, `03-home`, `04s-partida`, `05-rankings`, `06-perfil`, `07-pagamentos`, `20-avisos`.
Se a pasta sumir, regenere (ver "Ambiente de teste"). As capturas vão para o PR, não para o repositório.

## Ambiente de teste
- `next dev` na porta 3100 deixado rodando: PID 55828 (node, escuta em `::`). Pode ter morrido; confira com `curl http://127.0.0.1:3100/login` (esperado 200).
- Comando das capturas (em `apps/web`):
  `E2E_BASE_URL=http://127.0.0.1:3100 CAPTURE_DIR=<pasta> npx playwright test`
  Com `E2E_BASE_URL` definido o Playwright não sobe servidor próprio (`webServer: undefined`).
- Se precisar subir de novo: `npm run dev -- --port 3100` em `apps/web` e espere o primeiro `/login` responder.

## Decisões (com o porquê)
- Usar a porta 3100 e `E2E_BASE_URL`, não deixar o Playwright subir o servidor: a porta 3000 em `127.0.0.1` é ocupada pelo `wslrelay.exe` (PID 40624, encaminhamento do WSL). O `next dev` escuta em `0.0.0.0:3000`, mas curl e Playwright em `127.0.0.1:3000` batem no WSL e recebem 404. Não matar o wslrelay.
- O primeiro build do `next dev` passa de 120 s e estoura o `webServer.timeout` do `playwright.config.ts` ("Timed out waiting 120000ms from config.webServer"). Por isso o servidor sobe separado. Não alterei o config.
- Antes de encerrar qualquer processo na 3000/3100, confira o dono (`Get-CimInstance Win32_Process`): só o `node.exe` do `apps/web` é nosso.

## Preferências e correções do Lucas
- Pausa pedida nesta sessão: só passagem de plantão, sem implementar. Retomar só em sessão nova.
- Respostas em português do Brasil; relatar com franqueza o que não foi verificado.

## Tentativas rejeitadas (tarefa: motivo)
- 15.3, tentativa de olhar as capturas na sessão 2: bloqueada pelo hook de tamanho do context-mode (já removido). Sem rejeição de worker.

## Pendências e dúvidas abertas
1. 15.3: ler os 7 pares, listar desvios (cores, espaçamento, tipografia, estados), corrigir (os ajustes de UI são com Claude, tarefa `[claude]`), regerar capturas e marcar `[x]` no tasks.md.
2. Depois da 15.3 (passo F, change concluído): `npm --prefix apps/web run lint`, `run typecheck`, `run test`, `run build` e `dotnet test apps/api/FutebolAtemporal.slnx`; resumo das delegações (aceitas, refeitas, assumidas, a partir do `.agents/orquestracao.log`); revisão do diff pelo Codex (skill `tarefa`, passo 6); 1 retain no Hindsight (bank `eng-futebolatemporal`, até 2.500 caracteres); abrir o PR com as capturas anexadas. Notas vão junto no arquivamento do change.
3. O recall no Hindsight desta sessão voltou truncado pelo context-mode e não foi lido; o checkpoint no tasks.md e o log bastaram para retomar. Repetir 1 recall se precisar de contexto extra.
4. O servidor da 3100 deve ser encerrado ao fim (`taskkill /PID 55828 /F`, depois de conferir o dono).

## Workers em andamento (dispatch: tarefa)
- Nenhum. Run `run_38a619901589`: `run-use` e `check` na sessão 2 retornaram "No messages". Rode `run-use --environment local --id run_38a619901589` e `check` ao abrir a próxima sessão.
