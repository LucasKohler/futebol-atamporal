# Notas de orquestração: testes-integracao-jornadas-aplicacao
Sessão 1 | Codex | 2026-12-04 | ADE: Orca run_483e68f34e28 | branch: LucasKohler/feat/aplication-simulation-test
Estado: 17/17 tarefas aceitas. 5.1 comprovada em d5fc697: PR pulou a integração e despacho explícito executou 74 + 2 testes. Correção dos scanners publicada em 85ed72e. CI do PR #8 (47506915506) passou com zero achados nos três scanners e ci-required verde. Revisão Gemini ctx_69bdec6800e2 concluída sem achados no intervalo d5fc697..85ed72e.

## Decisões (com o porquê)
- Aplicação autorizada pelo Lucas após revisão da proposta; a linha de aprovação prévia em `tasks.md` foi atualizada.
- Delegar por padrão conforme a skill de eng-home (B, D.4 e E). Reclassificadas para [opencode]: 2.1, 2.3, 2.4, 3.2, 4.1, 4.2 e 5.1. Só 5.2 fica [codex] entre as pendentes. As tarefas aceitas 1.1–1.4 preservam o histórico anterior à mudança.
- Um worker por vez por causa da matriz compartilhada e da API. Gate 3 com diff inteiro para 2.1 e 4.1. Rejeição volta ao worker com evidência e briefing mais preciso, até 3 tentativas. Exceções para o orquestrador escrever código: 3ª falha, correção pequena (até ~10 linhas) ou sem acesso.
- A suíte integrada usa web + API reais e SQLite exclusivo; Pix/push nos simuladores. `page.route('**/api/**')` fica apenas na suíte de apresentação.
- 1.1 aceita: matriz com 132 cenários das 14 specs e 4 invariantes de domínio, mais mapa de rotas, controllers e testes de API. As linhas começam como Planejado/Apresentação; só mudam para Validado após execução real.
- 1.2 aceita: executor sobe API .NET 10 em Docker (SDK local 9), web Next e SQLite temporário, espera `/health/ready`, encerra processos/container e apaga diretório temporário. Dois smoke tests web+API passaram em duas execuções; timeout forçado retornou exit 1 e não deixou container.
- 1.3 aceita: fixtures preparam admin/jogador/partida por APIs reais. Teste `INT-FIXTURE-01` confirmou login na UI, recarga e nova sessão com dados persistidos. A primeira tentativa recebeu 403 por omitir `groupId` na consulta; corrigido sem alterar produto.
- 1.4 aceita: config e comando `test:integration` separados de `test:e2e`, README documentado; suíte inicial com 3/3 testes verdes. O timeout forçado no executor comprovou falha fechada sem API.

## Preferências e correções do Lucas
- Lucas pediu pausar após o worker da tarefa 2.2 concluir. Conferir e registrar a entrega, sem iniciar outra tarefa ou tentativa, até Lucas pedir retomada.
- Confirmou integração web + API + banco de teste com dados fictícios.
- Pediu pull da `main`; feito por fast-forward até `e90ced6` antes da aplicação.

## Tentativas rejeitadas (tarefa: motivo)
- Revisão, correções tentativa 1: prazo de 20 s do coordenador pode interromper a limpeza do filho (até 3 grupos, busca e parada Docker); segundo sinal pode desligar handler único. Playwright padrão listou apenas os 6 testes de apresentação; resumo CI passou verde e rejeitou ausente, vazio, all-skipped e falha relatada.
- 5.1 tentativa 1 (ctx_35f71564bd79): commit ceb169e mexe no config e no gitignore fora dos alvos. O resumo procura JSON na raiz, mas Playwright grava em apps/web/ci-reports/integration. Um CI saudável falharia na etapa de resumo.
- 4.1 tentativa 1: falhas de limpeza eram ignoradas; matriz atribuía cobertura de auditoria sem assert da entrada. Filtro 3/3 verde.
- 2.5 tentativa 2: worker reportou 59/59 e confirmou promoção pela Home. O cenário sem partida alterava uma partida alheia e o Hero sem dados exigia rodar antes de qualquer fechamento. Terceira tentativa inclui exclusivamente a limpeza na origem em fixtures.spec.ts e remove a suposição de zero rodadas.
- 2.5 tentativa 1: 18/18 no filtro confirmados pelo orquestrador. Na suíte total INT-HOME-01 é ignorado devido a outra spec, e o caminho de atualização da Home para promoção precisa ser verificado.
- 2.3 tentativa 1: agenda ativa e partidas remanescentes no grupo compartilhado podem alterar a próxima partida dos outros cenários. Corrigir isolamento antes do aceite.
- 2.1 tentativa 1: executor fora dos alvos e reutilização da senha anterior. Tentativa 2: 22/22, mas recuperação ativa ausente. Lucas autorizou ampliar o escopo do executor para a tentativa 3.

## Pendências e dúvidas abertas
- 5.2 aceita. Após as seis correções, canônica 74 + 2 e shards 2/2 (30) depois 1/2 (44 + 2), mesmos 76 cenários em ordem diferente, sem falhas, skips ou novos resíduos. Logs em %TEMP%/fa-final-review-a422597529e74cbc8ee4bba0f9a2bf11. Lint, typecheck, 642 testes web e build repetidos; 373 testes .NET aprovados via Docker no gate anterior, sem mudança na API.
- Gate web em 71baaef: lint, typecheck, 642 testes e build aprovados. API com SDK 10 via Docker: 226 testes de domínio e 147 da API aprovados. A matriz registra os casos de agenda comprovados em nível de API e os limites das jornadas web.
- Rodadas finais 5.2: execução canônica 74 normal + 2 recovery, sem falhas ou skips e sem novos resíduos. Shards em ordem inversa passaram 30 + 44 normal e 2 recovery, sem novos resíduos. Repetir no código posterior à revisão. Logs em %TEMP%/fa-52-final-730fb685ec3c42e1a90947b6a585feaf. Publicação do PR aguarda aval do Lucas conforme REVIEW.md.
- 5.2 em bac1296: execução canônica 74 + 2 verdes. Ordem alternativa começou pelo shard 2 (29/30, INT-PAYMENTS-02 falhou aguardando a linha da diária após troca de rodada); shard 1 passou 44 + 2. Logs em %TEMP%/fa-52-bac1296-f18fac267be24c3c88130f009dcff0e4.
- 4.1: modo sem simulador, auditoria da dispensa, lembrete, devolução, atualização de Pix e casos negativos da multa seguem com cobertura parcial ou planejada na matriz. Pagamentos simulados deixam registros no SQLite descartável.
- 3.3: liderança isolada e empate em prêmios seguem sem cenário integrado, assim como as estatísticas específicas do Hero PLAYER-HOME-01/-02. Cor sem rodada aparece com zero; a mensagem vazia aparece em Últimas rodadas.
- 3.2 acrescenta uma rodada concluída e uma mensalista. Em 3.3 medir deltas em relação ao baseline de temporada e isolar o estado vazio por período sem dados. O painel de pênaltis já aparece no empate, divergência registrada; falha de rede e animações continuam lacunas da matriz.
- Home: PLAYER-HOME-01/-02 dependem de dados de temporada e seguem planejados para rankings/histórico. -06 tem divergência de apresentação de time/placar; -08 exige controle de tempo da API para gerar atraso. A rodada concluída da Home permanece no SQLite, use baseline ao testar rankings.
- DOM-02: o documento de domínio (seção 4, item 5) prevê prioridade ao mensalista na promoção. Spec de aberturas e código promovem pela posição publicada. A matriz preserva a divergência, e a 5.2 deve reportá-la. A entrega de Web Push real e a paridade PostgreSQL seguem fora da evidência da suíte.
- `dotnet` local é 9.0.101; Docker 29.9.3 está disponível. Usar container SDK 10 para validações da API.
- 4.2 cobre PLAYER-PROFILE-UI-02 com inscrição e desativação pela API real, navegador e transporte simulados. Aviso da janela agendada REGISTRATION-OPENINGS-07 validado na API isolada, sem jornada web.

## Workers em andamento (dispatch: tarefa)
- Correções Gitleaks e Semgrep entregues em ctx_07f3eda83488. Worker validou filtros INT-ACCESS-09 e INT-MATCHDAY-01, lint e typecheck. Exceção de Gitleaks limitada à ocorrência histórica da fixture. Aceite depende do CI.
- Revisão Gemini ctx_f9b297161874 no intervalo 6bf2221..d5fc697: nenhum achado. Job integrado pulado na execução 47504757554, com o gate de scanners preservado.
- 5.1 integração manual opcional entregue em ctx_ab487db154b3. Gate local confirmou PR = skip, manual padrão = skip, manual com run_integration = execução. A etapa depende apenas de detect e o ci-required continua exigindo segurança, web e API. Primeira execução do PR #8 (47503053453): integração passou; security-scanners e ci-required falharam por um achado Gitleaks e um Semgrep. Trivy com zero achados.
- Revisão Gemini 2 (ctx_ba2fc88a4640, d4c4414..499541d): seis achados originais resolvidos. Ajuste de uma linha restringiu o filtro de apresentação a e2e/integration; validado com ancestral integration em caminhos Windows e POSIX e Playwright --list.
- Correções da revisão integradas do despacho ctx_5f947597c2f6. Worker testou INT-PAYMENTS 3/3, sinais repetidos no Windows e fluxo POSIX no WSL com Docker descartável, inclusive limpeza de 25,9 s. CI real Ubuntu e execução real do SDK 10 nativo seguem pendentes.
- Revisão Gemini 1 (ctx_2fbdd3509338, e90ced6...d4c4414): seis achados. Apresentação carrega testes de integração (reproduzido com Playwright --list), fase inteira ignorada aceita pelo resumo, corrida de rodada também na multa, ambiente herdado na API local, título abreviado perde ID e cancelamento POSIX deixa processos/banco.
- Correção de INT-PAYMENTS-02 (ctx_0029fb318e6b): worker validou 30/30 em duas execuções do shard 2 e 1/1 no filtro. Orquestrador confirmou o cenário na suíte canônica em andamento. A corrida de respostas no produto segue registrada na matriz.
- 5.1 segunda tentativa (ctx_c245a1413112, ddb1327) trouxe só o workflow, com fases e relatórios separados. O aceite depende do CI do PR; checklist segue aberto.
- 4.3 aceita no despacho ctx_f608a99ab9f5. 15/15 no filtro admin confirmados pelo orquestrador, incluindo os quatro novos cenários. Worker reportou 76/76 na suíte completa. A matriz registra o feedback ausente em Aberturas e a auditoria sem leitura pública.
- 4.2 aceita no despacho ctx_098a87c53320. 4/4 no filtro confirmados pelo orquestrador; worker reportou 72/72 na suíte completa, sem skips.
- 4.1 aceita na segunda tentativa (ctx_6b8922d30715). Worker reportou 68/68 sem skips; orquestrador confirmou 3/3 no filtro. Limpeza verifica agenda, vínculo e conjunto ativo.
- 3.3 aceita na primeira tentativa (ctx_4081fd5b8ad7). Worker retornou 65/65 na suíte completa após a escalada; orquestrador confirmou 3/3 no filtro. Rodada de rankings e estado vazio usam meses separados; totais comparam baseline e delta.
- 3.2 aceita na primeira tentativa (ctx_8f748e28f5f4). O checklist do worker não foi importado; o gate marcou 3.2 após verificar 63/63 e typecheck.
- 2.1 aceita na terceira tentativa (ctx_8b6ff6048165). 24/24 integrados, em dois bancos isolados. Correção pequena no executor preserva filtro por arquivo, revalidado com 6/6.
- 2.3 aceita na segunda tentativa (ctx_190537104b28). 31/31 confirmados. O cleanup restaura a agenda e cancela as novas partidas ativas; agenda originalmente sem local volta desativada com local fictício exigido pela API. Na 5.2, alterar a ordem mantendo isolados os cenários que alteram configurações do mesmo grupo. A matriz preserva as lacunas de materialização e aviso da agenda, redução de limite e promoção.

## Tarefas registradas no Run
- 2.2: task_e7dfc7f3ecfe; 2.5: task_4c6098a73534; 3.1: task_de0bf4dda5fe; 3.3: task_753ed1fbd8b4; 4.3: task_4083f8ea0e5c.
- Tarefas registradas após reclassificação: 2.1: task_da0f6593b585; 2.3: task_8c0a9976ea32; 2.4: task_18b891d57933; 3.2: task_0fc9da5f6c61; 4.1: task_2476bb3f6ce0; 4.2: task_d65135090ce7; 5.1: task_2dc483723a96; config: task_4504df71eacb.
- O ajuste de openspec/config.yaml é uma tarefa auxiliar do Run e não altera a contagem do OpenSpec. Se o ajuste ultrapassar o briefing, aplicar a exceção solicitada pelo Lucas e registrar como correção pequena.
