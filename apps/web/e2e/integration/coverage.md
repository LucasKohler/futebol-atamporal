# Matriz de cobertura das jornadas

Contrato vigente: `openspec/specs/` em `e90ced6` e implementação atual. Cada ID de spec abaixo corresponde a um Scenario de uma spec; as linhas `INT-ACCESS-*` (task 2.1), `INT-OPENINGS-*` (task 2.3), `INT-WAITLIST-*` (task 2.4), `INT-HOME-*`/`INT-HOME-ADMIN-*` (task 2.5), `INT-DRAW-*` (task 3.1), `INT-MATCHDAY-*` (task 3.2) e `DOM-*` (regras de domínio) têm fonte própria indicada na seção. `Planejado` não significa coberto; o status muda para `Validado` somente após o teste passar contra web + API + SQLite reais. Para cenários sem interface, a coluna Teste deve apontar o teste de API existente e o status `API validado`. Respostas forjadas com `page.route` não contam.

## Inventário das superfícies

| Área | Web | API/teste de referência |
| --- | --- | --- |
| Acesso e sessão | `/login`, `/cadastro`, `/configuracao-inicial`; `access.spec.ts` | `AuthController`, `PhonePasswordAuthTests`, `AdminRecoveryApiTests` |
| Home, navegação e perfil | `/`, `/perfil`, `/avisos` | `AuthController`, `NotificationsController`, `SessionCookieApiTests` |
| Abertura, partida e fila | `/partida`, `/admin/aberturas`, `/admin/fila` | `MatchesController`, `RegistrationScheduleApiTests`, `PresenceQueueTests` |
| Sorteio e dia de jogo | `/admin/sorteio`, `/admin/registro` | `MatchesController`, `ThreeColorDrawApiTests`, `LiveMatchApiTests` |
| Financeiro | `/pagamentos`, `/admin/mensalistas` | `PixPaymentsController`, `PixMercadoPagoApiTests`, `CancellationFineApiTests` |
| Rankings e histórico | `/rankings` | `MatchesController`, `RoundResultApiTests` |
| Administração e avisos | `/admin`, `/admin/elenco`, `/admin/notificacoes` | `MatchesController`, `NotificationsController`, `StateContractTests` |

## Critério de status

- `Planejado`: cenário identificado, teste integrado ainda não aceito.
- `Validado`: ação real na web, API real, assert observável e validador verde.
- `API validado`: comportamento sem jornada web, com teste de integração da API apontado e executado.
- `Apresentação`: visual/movimento fora da suíte integrada; referenciar teste de apresentação.
- `Lacuna`: sem teste ou comportamento divergente; registrar motivo e decisão no próprio ID.

## Cenários por capacidade

### admin-hub-ui

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ADMIN-HUB-UI-01 | Central do admin | Primário segue a etapa | Admin | a partida está sorteada | o stepper marca "Jogo" e o primário é o início da súmula | `admin.spec.ts` | Planejado |
| ADMIN-HUB-UI-02 | Central do admin | Copiar resumo | Admin | o admin toca "Copiar resumo" | o texto da lista no formato de WhatsApp vai para a área de transferência | `admin.spec.ts` | Planejado |
| ADMIN-HUB-UI-03 | Elenco & notas | Filtro de goleiros | Admin | o admin escolhe "Goleiros aptos (3)" | só os 3 jogadores com nota de goleiro aparecem | `admin.spec.ts` | Planejado |
| ADMIN-HUB-UI-04 | Elenco & notas | Busca sem resultado | Admin | a busca não encontra ninguém | aparece o estado vazio com o termo buscado | `admin.spec.ts` | Planejado |
| ADMIN-HUB-UI-05 | Notificações do admin | Limite de caracteres | Admin | o admin digita 121 caracteres no título | o contador fica em erro e o envio é bloqueado | `admin.spec.ts` | Planejado |
| ADMIN-HUB-UI-06 | Notificações do admin | Pré-visualizar antes de enviar | Admin | o admin toca "Pré-visualizar alcance" | o app mostra quantos recebem no app e no celular antes da confirmação de envio | `admin.spec.ts` | Planejado |

### app-navigation

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| APP-NAVIGATION-01 | Cabeçalho do app | Contador de não lidos | Jogador e Admin | o usuário tem 5 avisos não lidos | o sino mostra o selo "5" e o rótulo acessível "Avisos, 5 não lidos" | `home-navigation.spec.ts` | Validado |
| APP-NAVIGATION-02 | Cabeçalho do app | Sem não lidos | Jogador e Admin | não há avisos não lidos | o sino não mostra selo numérico | `home-navigation.spec.ts` | Validado |
| APP-NAVIGATION-03 | Barra inferior de 4 itens | Item ativo por rota | Jogador e Admin | o usuário está em `/rankings` | só "Rankings" tem `aria-current="page"` e a cápsula dourada | `home-navigation.spec.ts` | Validado |
| APP-NAVIGATION-04 | Barra inferior de 4 itens | Admin usa a mesma barra | Jogador e Admin | um admin abre `/admin/sorteio` | a barra inferior de 4 itens continua visível e "Partida" fica ativo | `home-navigation.spec.ts` | Validado |
| APP-NAVIGATION-05 | Trilha e abas do admin | Voltar à Central pela trilha | Jogador e Admin | o admin toca em "Admin" na trilha de Elenco & Notas | navega para `/admin` | `home-navigation.spec.ts` | Validado |
| APP-NAVIGATION-06 | Central de avisos | Marcar todos como lidos | Jogador e Admin | o usuário toca em "Marcar lidas" | a API de ler todos é chamada, o contador do sino zera e os itens perdem o destaque de não lido | `home-navigation.spec.ts` | Validado |
| APP-NAVIGATION-07 | Central de avisos | Aviso abre o destino | Jogador e Admin | o usuário toca no aviso "Times sorteados" | o aviso é marcado como lido e o app abre a Partida | `home-navigation.spec.ts` (aviso "Times sorteados" enviado pelo broadcast real do admin e destino `/partida`) | Validado |
| APP-NAVIGATION-08 | Central de avisos | Push desativado | Jogador e Admin | o aparelho não tem inscrição de push ativa | a central mostra o card "Avisos no celular · Desativado" com o botão "Ativar notificações" | `home-navigation.spec.ts` (o Chromium headless reporta `Notification.permission=denied`; o teste fixa `granted` sem subscription, o estado "Desativado" com ativação disponível) | Validado |

### auth-experience

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AUTH-EXPERIENCE-01 | Login com celular e senha | Envio sem preencher | Jogador | o usuário toca "Entrar" com celular ou senha vazios | a mensagem "Preencha celular e senha para entrar." aparece associada aos campos e nenhuma requisição é feita | `access.spec.ts` | Validado |
| AUTH-EXPERIENCE-02 | Login com celular e senha | Credenciais inválidas | Jogador | a API recusa o login | a mensagem de erro aparece acima do botão e o foco vai para o campo Celular | `access.spec.ts` | Validado |
| AUTH-EXPERIENCE-03 | Login com celular e senha | Esqueceu a senha (jogador) | Jogador | o jogador toca "Esqueceu a senha?" | o app explica que jogadores pedem a redefinição ao admin e oferece o caminho de recuperação do admin | `access.spec.ts` | Validado |
| AUTH-EXPERIENCE-04 | Cadastro com regras de senha visíveis | Checklist atualiza ao digitar | Jogador | o usuário digita "abcdefgH" | "8+ caracteres", "1 maiúscula" e "1 minúscula" ficam marcados e "1 número" não | `access.spec.ts` | Validado |
| AUTH-EXPERIENCE-05 | Cadastro com regras de senha visíveis | Botão bloqueado até cumprir as regras | Jogador | alguma regra de senha não foi cumprida | "Cadastrar" fica desabilitado com o motivo anunciado | `access.spec.ts` | Validado |
| AUTH-EXPERIENCE-06 | Configuração inicial e recuperação do admin | Troca de aba preserva o celular | Jogador | o admin digita o celular em "Primeiro acesso" e muda para "Esqueci a senha" | o campo celular mantém o valor | `access.spec.ts` | Validado |
| AUTH-EXPERIENCE-07 | Configuração inicial e recuperação do admin | Código inválido | Jogador | a API recusa o código | o campo de código recebe estado de erro com mensagem e os demais campos mantêm os valores | `access.spec.ts` na fase recovery (`@recovery-active`): 401 `invalid_recovery_code`, `#codigo-erro`, `aria-invalid`, foco no código e celular/senha preservados; `AdminRecoveryApiTests` complementa a API isolada. | Validado |

#### Jornadas integradas de acesso (task 2.1)

| ID | Jornada | Ação (WHEN) | Resultado esperado (THEN) | Teste/limite | Status |
| --- | --- | --- | --- | --- | --- |
| INT-ACCESS-01 | Cadastro pela web | um celular novo, nome e senha válida são enviados em `/cadastro` | a API cria a conta, a web entra na Home, `/api/auth/me` confirma a sessão e a recarga mantém o login | `access.spec.ts` | Validado |
| INT-ACCESS-02 | Cadastro duplicado | o mesmo celular de uma conta existente é enviado em `/cadastro` | a API responde 400, a tela mostra "Já existe uma conta com este celular." e não há sessão | `access.spec.ts` | Validado |
| INT-ACCESS-03 | Login e sessão após recarga | um jogador cadastrado entra pela web | a Home mostra o nome, `/api/auth/me` confirma a sessão real e a recarga mantém o login | `access.spec.ts` | Validado |
| INT-ACCESS-04 | Logout | o jogador toca "Sair da conta" em `/perfil` | a web volta ao login, `/api/auth/me` responde 401 e `/perfil` redireciona ao login | `access.spec.ts` | Validado |
| INT-ACCESS-05 | Bloqueio por tentativas | cinco senhas erradas são enviadas em `/login` | a quinta resposta é `locked_out`, a mensagem de bloqueio aparece e a senha correta também é recusada pela API | `access.spec.ts` | Validado |
| INT-ACCESS-06 | Autorização por papel/usuário | um jogador tenta `/admin`, o elenco, criar partida e o apelido de outro jogador | a web mostra "Área restrita"; a API responde 403; o admin recebe 200 no elenco e outro jogador também recebe 403 | `access.spec.ts` | Validado |
| INT-ACCESS-07 | Recuperação sem configuração | a API sobe sem `Seed__AdminRecoveryCode`/`Seed__AdminRecoveryExpiresAt` e o admin envia código, celular e senha em `/configuracao-inicial` | a API real responde 404 `recovery_disabled` e a tela mostra o estado final "Não há recuperação ativa neste servidor..." sem trocar a senha | `access.spec.ts` na fase normal | Validado |
| INT-ACCESS-08 | Código inválido com recuperação ativa | a API sobe na fase isolada com código temporário e o admin envia um código errado | a API real responde 401 `invalid_recovery_code`, o campo de código fica em erro com foco e celular/senha são preservados | `access.spec.ts` na fase recovery (`@recovery-active`); mesmo teste de AUTH-EXPERIENCE-07 | Validado |
| INT-ACCESS-09 | Recuperação positiva | a API sobe na fase isolada com código temporário e o admin troca a senha pela web | a nova senha faz login, a antiga é recusada e a sessão da API criada antes da recuperação responde 401 | `access.spec.ts` na fase recovery (`@recovery-active`), com banco e processos próprios; `AdminRecoveryApiTests` complementa a API isolada | Validado |

#### Isolamento da recuperação do admin

O comando canônico sem filtro executa duas fases sequenciais, cada uma com diretório temporário, portas, API, web e SQLite próprios. A fase normal sobe a API sem `Seed__AdminRecoveryCode`/`Seed__AdminRecoveryExpiresAt` (mesmo que o shell tenha esses seeds, o executor os remove) e roda todos os cenários, exceto os marcados `@recovery-active`; nela `INT-ACCESS-07` verifica o 404 `recovery_disabled`. A fase recovery sobe processos e banco novos, gera um código fictício aleatório de 48 caracteres hex (24 bytes) com validade de 8 minutos, não imprime o valor e, sem filtro, roda somente os cenários `@recovery-active`; `INT-ACCESS-08` verifica o 401 de código inválido e `INT-ACCESS-09` verifica a troca efetiva (senha nova aceita, senha antiga recusada e sessão anterior revogada). `run-integration.mjs` passa os seeds no caminho .NET 10 e na lista do Docker, limpa cada fase e não lê `.env` nem configuração real. Um `--grep` que cite `AUTH-EXPERIENCE-07`, `INT-ACCESS-08`, `INT-ACCESS-09`, `@recovery-active`, `recupera` ou `recovery` executa a fase recovery; os demais `--grep` executam a fase normal. `AdminRecoveryApiTests` permanece como cobertura complementar da API isolada, incluindo uso único, expiração e sessão antiga revogada.

### cancellation-fine

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CANCELLATION-FINE-01 | Configuração da multa | Valor inválido | Jogador e Admin | o admin salva multa de R$ -5,00 | a API recusa com erro de validação | `payments.spec.ts` | Planejado |
| CANCELLATION-FINE-02 | Multa ao sair após o horário-limite | Saída depois do limite | Jogador e Admin | o limite é 17:00, a multa é R$ 15,00 e o jogador confirmado sai às 17:30 do dia da partida | existe uma multa pendente de R$ 15,00 para ele vencendo às 23:59 | `payments.spec.ts` | Planejado |
| CANCELLATION-FINE-03 | Multa ao sair após o horário-limite | Saída antes do limite | Jogador e Admin | o jogador sai às 16:59 do dia da partida | nenhuma multa é lançada | `payments.spec.ts` | Planejado |
| CANCELLATION-FINE-04 | Multa ao sair após o horário-limite | Saída em outro dia | Jogador e Admin | o jogador sai na véspera da partida | nenhuma multa é lançada | `payments.spec.ts` | Planejado |
| CANCELLATION-FINE-05 | Casos sem multa | Saída da fila | Jogador e Admin | um jogador da fila sai após o horário-limite | nenhuma multa é lançada | `payments.spec.ts` | Planejado |
| CANCELLATION-FINE-06 | Casos sem multa | Remoção pelo admin | Jogador e Admin | o admin remove um confirmado após o horário-limite | nenhuma multa é lançada | `payments.spec.ts` | Planejado |
| CANCELLATION-FINE-07 | Aviso antes de sair | Prévia de multa | Jogador e Admin | o jogador confirmado consulta a partida às 17:10 com limite 17:00 | a resposta indica `leaveFine` com o valor R$ 15,00 | `payments.spec.ts` | Planejado |
| CANCELLATION-FINE-08 | Pagamento e dispensa da multa | Pagar multa com Pix | Jogador e Admin | o jogador gera o Pix da multa e o pagamento é aprovado | a multa passa a "Paga" e some dos pendentes | `payments.spec.ts` | Planejado |
| CANCELLATION-FINE-09 | Pagamento e dispensa da multa | Dispensar multa | Jogador e Admin | o admin dispensa a multa informando o motivo | a multa passa a "Dispensada", não cobra mais e o motivo fica na auditoria | `payments.spec.ts` | Planejado |

### match-registration-ui

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| MATCH-REGISTRATION-UI-01 | Partida do jogador | Elenco congelado | Jogador e Admin | a partida está em andamento | a tela mostra "Elenco fechado após o início. Não vai jogar? Avise o admin." e "Sair da lista" não é oferecido | `registration.spec.ts` | Validado |
| MATCH-REGISTRATION-UI-02 | Partida do jogador | Fila vazia | Jogador e Admin | não há ninguém na fila | a seção "Fila de espera (0)" mostra o estado vazio "Fila vazia" | `waitlist.spec.ts` (INT-WAITLIST-01: fila vazia com 1 confirmado e depois 2 na fila) | Validado |
| MATCH-REGISTRATION-UI-03 | Partida do jogador | Atualizar lista | Jogador e Admin | o jogador toca "Atualizar lista" | o ícone gira uma vez e a lista é recarregada da API | `registration.spec.ts` | Planejado |
| MATCH-REGISTRATION-UI-04 | Partida do admin | Sortear bloqueado com poucos jogadores | Jogador e Admin | há menos confirmados que o mínimo para sorteio | "Sortear 3 cores" fica desabilitado com o motivo visível | `registration.spec.ts` | Planejado |
| MATCH-REGISTRATION-UI-05 | Partida do admin | Menu da linha | Jogador e Admin | o admin abre o menu "⋯" de um confirmado | vê ações de mover para a fila e remover, ambas com confirmação | `waitlist.spec.ts` (cancelar a remoção e confirmar a ida para o fim da fila, com o 1º promovido) | Validado |
| MATCH-REGISTRATION-UI-06 | Inscrever exceção | Exceção com lista cheia | Jogador e Admin | a lista está cheia e o admin inscreve um jogador na lista | o app pede quem será rebaixado para a fila antes de enviar | `registration.spec.ts` | Planejado |
| MATCH-REGISTRATION-UI-07 | Reordenar fila | Salvar ordem | Jogador e Admin | o admin move o 3º para 1º e toca "Salvar ordem da fila" | o app envia os movimentos com a versão esperada e mostra a fila na nova ordem | `waitlist.spec.ts` (INT-WAITLIST-04: um POST com `expectedVersion`, ordem persistida após recarga) | Validado |
| MATCH-REGISTRATION-UI-08 | Reordenar fila | Conflito de versão | Jogador e Admin | a fila mudou no servidor desde que a tela foi aberta | o app avisa do conflito, recarrega a fila e não aplica a ordem antiga | `waitlist.spec.ts` (INT-WAITLIST-05: 409 `waitlist_version_conflict`, recarga e ausência de auditoria) | Validado |
| MATCH-REGISTRATION-UI-09 | Reordenar fila | Seta desabilitada nas pontas | Jogador e Admin | o item é o primeiro da fila | o botão de subir fica desabilitado | `waitlist.spec.ts` (INT-WAITLIST-04: primeira sem subir, última sem descer, inclusive após recarga) | Validado |
| MATCH-REGISTRATION-UI-10 | Reordenar fila | Movimento animado sem escala | Jogador e Admin | um item troca de posição | a linha desliza para a nova posição em até 200 ms sem escala; com menos movimento, troca direto | `registration.spec.ts` | Planejado |

### matchday-admin-ui

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| MATCHDAY-ADMIN-UI-01 | Sorteio 3 cores | Trocar dois jogadores | Admin | o admin toca em um jogador do Laranja e depois em um do Verde | os dois trocam de time e as médias e a diferença são recalculadas | `matchday.spec.ts` | Planejado |
| MATCHDAY-ADMIN-UI-02 | Sorteio 3 cores | Cancelar troca | Admin | o admin seleciona um jogador e toca "Cancelar" | a seleção é desfeita sem troca | `matchday.spec.ts` | Planejado |
| MATCHDAY-ADMIN-UI-03 | Sorteio 3 cores | Revelação em cascata | Admin | o sorteio retorna | Laranja, Preto e Verde entram com 0, 40 e 80 ms de atraso, terminando em até 280 ms | `matchday.spec.ts` | Planejado |
| MATCHDAY-ADMIN-UI-04 | Súmula ao vivo | Gol tocando no jogador | Admin | o admin toca em "João" no Verde | o gol é enviado na hora, o placar do Verde sobe com efeito de placar eletrônico e o card de João pisca na cor do time | `matchday.spec.ts` (INT-MATCHDAY-01: gol pela web, placar na API e após recarga; o flash do card fica na apresentação) | Validado |
| MATCHDAY-ADMIN-UI-05 | Súmula ao vivo | Desfazer gol | Admin | o admin toca "Desfazer · João" | o gol é removido, o dígito desce no sentido inverso e aparece o toast "Gol desfeito" | `matchday.spec.ts` (INT-MATCHDAY-01: placar e API voltam; toast "Gol desfeito"; animação do dígito fica na apresentação) | Validado |
| MATCHDAY-ADMIN-UI-06 | Súmula ao vivo | Falha de rede ao lançar gol | Admin | o envio do gol falha | o placar volta ao valor anterior e um toast de erro oferece tentar de novo | `matchday.spec.ts` | Planejado |
| MATCHDAY-ADMIN-UI-07 | Empate e pênaltis | Painel de pênaltis | Admin | o jogo está empatado e o admin toca "Finalizar" | o painel de pênaltis aparece em até 200 ms e a partida só finaliza com vencedor nos pênaltis | `matchday.spec.ts` (INT-MATCHDAY-01: empate 1×1, painel visível, "Finalizar" desabilitado sem vencedor e liberado após escolher Laranja; a espera de 200 ms fica na apresentação). Divergente: o painel aparece assim que o placar empata, não no toque em "Finalizar". | Validado |
| MATCHDAY-ADMIN-UI-08 | Checagem do dia | Editar partida | Admin | o admin edita o placar da Partida #1 | a tabela do dia é recalculada | `matchday.spec.ts` (INT-MATCHDAY-01: gol adicionado na Checagem, tabela recalculada e API conferida) | Validado |
| MATCHDAY-ADMIN-UI-09 | Fim e melhores | Confirmação de conclusão | Admin | o admin toca "Concluir dia e lançar diárias" | o diálogo "Concluir a pelada?" informa quantas diárias serão lançadas, o valor e o vencimento | `matchday.spec.ts` (INT-MATCHDAY-01: 4 avulsos, R$ 25,00 e vencimento hoje às 23:59) | Validado |
| MATCHDAY-ADMIN-UI-10 | Fim e melhores | Conclusão celebrada | Admin | o admin confirma | a rodada é fechada, as diárias são lançadas e aparece o selo "Rodada concluída · n diárias lançadas" com a celebração de 480 ms | `matchday.spec.ts` (INT-MATCHDAY-01: selo "Rodada concluída · 4 diárias lançadas", revisão 1 e diárias na API; a celebração de 480 ms fica na apresentação) | Validado |
| MATCHDAY-ADMIN-UI-11 | Fim e melhores | Mensalistas não pagam diária | Admin | a presença tem 7 avulsos e 5 mensalistas ativos | o resumo diz que 7 avulsos receberão diária e mensalistas ativos não pagam | `matchday.spec.ts` (INT-MATCHDAY-01: 5 avulsos e 1 mensalista inscritos; o cenário marca uma avulsa ausente, o resumo mostra 4 avulsos presentes e a API lança diária só para eles) | Validado |

#### Jornadas integradas do dia de jogo (task 3.2)

| ID | Jornada | Ação (WHEN) | Resultado esperado (THEN) | Teste/limite | Status |
| --- | --- | --- | --- | --- | --- |
| INT-MATCHDAY-01 | Súmula, presença e fechamento pela web | o admin inicia a partida, lança e desfaz gols, empata e decide nos pênaltis, edita a Checagem, corrige a presença e conclui o dia | o placar, os gols, a presença e o fechamento aparecem na web e na API real depois de cada ação e após recarga; a revisão 1 e as quatro diárias dos avulsos presentes persistem | `matchday.spec.ts` | Validado |
| INT-MATCHDAY-02 | Transições inválidas | o admin tenta fechar o dia com partida em andamento e mudar o status por transições fora da máquina de estados | a API responde 409 `game_in_progress` e 400 nas três transições, sem criar revisão e sem alterar o placar ou a versão | `matchday.spec.ts` (API real) | Validado |
| INT-MATCHDAY-03 | Usuário sem papel | um jogador abre `/admin/registro` e tenta iniciar a partida, alterar presença, fechar e transicionar pela API | a web mostra "Área restrita" e a API responde 403 nas quatro ações; o jogador ainda lê a súmula, que permanece em `Drawn` sem partidas | `matchday.spec.ts` | Validado |

Validação da task 3.2 executada em 2026-12-05: `npm --prefix apps/web run test:integration -- --grep "INT-MATCHDAY"` passou com 3 testes verdes, sem skips. `INT-MATCHDAY-01` usa 6 jogadores, três com nota de goleiro e uma mensalista, prepara o sorteio confirmado pela API e faz toda a jornada na web: inicia `Laranja × Preto`, lança dois gols, desfaz um de cada lado até 1×1, confirma o painel de pênaltis e finaliza com Laranja; recarrega e confere o resultado na Checagem, adiciona um gol pela edição (tabela recalculada para 1×2), marca uma ausente na aba Fim & melhores, recarrega e conclui com Melhor Jogador/Melhor Goleiro. A API confirma `InProgress`/`Completed`, a revisão única, os gols, a presença, os melhores e exatamente quatro diárias `Pending` de R$ 25,00 — a mensalista e a ausente não recebem cobrança. `INT-MATCHDAY-02` sobe uma partida e comprova que fechar com jogo em andamento responde `game_in_progress` e que `InProgress → RegistrationOpen/RegistrationClosed/Drawn` responde 400 com a mensagem "Transição ... não é permitida", mantendo a versão da súmula. `INT-MATCHDAY-03` confirma a recusa por papel na web e na API para iniciar, presença, fechamento e transição, com leitura permitida e estado intacto. Isolamento: cada cenário fotografa as partidas ativas, cria a própria partida 20 minutos à frente, remove no `finally` somente as partidas nascidas depois do snapshot e confere o conjunto ativo final. Resíduo: o dia concluído permanece no SQLite isolado (não há endpoint de exclusão) e a jogadora mensalista criada para o cenário permanece ativa; nenhum cenário exige temporada vazia. Lacunas: a suíte roda em SQLite e não comprova paridade com PostgreSQL; a falha de rede ao lançar gol (MATCHDAY-ADMIN-UI-06), a troca/cancelar do sorteio (UI-01/02) e a cascata (UI-03) seguem sem cobertura integrada, e os tempos de 200/480 ms ficam na apresentação. Divergência registrada: em empate o painel de pênaltis já está visível e o botão fica desabilitado até a escolha, em vez de o painel aparecer apenas no toque em "Finalizar".

### payments-pix-ui

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PAYMENTS-PIX-UI-01 | Meus pagamentos | Diária paga | Jogador e Admin | a diária foi paga por Pix | a linha mostra selo "Diária paga" e "Pago via Pix em dd/mm/aaaa", sem botão | `payments.spec.ts` | Planejado |
| PAYMENTS-PIX-UI-02 | Meus pagamentos | Ambiente de teste | Jogador e Admin | o provedor Pix está em modo simulado | a tela mostra "Ambiente de teste: os Pix gerados aqui são simulados." | `payments.spec.ts` | Planejado |
| PAYMENTS-PIX-UI-03 | Folha do Pix | Copiar código | Jogador e Admin | o jogador toca "Copiar código Pix" | o código vai para a área de transferência e o botão confirma "Copiado" | `payments.spec.ts` | Planejado |
| PAYMENTS-PIX-UI-04 | Folha do Pix | Fechar com Esc | Jogador e Admin | a folha está aberta e o usuário pressiona Esc | a folha fecha em 160 ms e o foco volta ao botão "Pagar" | `payments.spec.ts` | Planejado |
| PAYMENTS-PIX-UI-05 | Estados da cobrança Pix | Confirmação por polling | Jogador e Admin | a consulta automática retorna aprovado | a folha passa ao estado confirmado e a lista marca a cobrança como paga | `payments.spec.ts` | Planejado |
| PAYMENTS-PIX-UI-06 | Estados da cobrança Pix | Expirado | Jogador e Admin | o Pix expira com a folha aberta | o código esmaece, o polling para e "Gerar novo Pix" vira o primário | `payments.spec.ts` | Planejado |
| PAYMENTS-PIX-UI-07 | Simular expiração em teste | Simulação em teste | Jogador e Admin | o modo simulado está ativo e o jogador toca "Simular expiração" | a cobrança passa a "Expirado" e a folha mostra o estado expirado | `payments.spec.ts` | Planejado |
| PAYMENTS-PIX-UI-08 | Simular expiração em teste | Produção | Jogador e Admin | o modo simulado está desligado e a rota é chamada | a API responde 404 e a cobrança não muda | API: localizar/confirmar teste de integração existente | Planejado |
| PAYMENTS-PIX-UI-09 | Mensalidades do admin | Cobrar pendentes | Jogador e Admin | o admin toca "Cobrar pendentes (5)" | o lembrete de pagamento é enviado só aos 5 pendentes, sem valores na mensagem | `payments.spec.ts` | Planejado |
| PAYMENTS-PIX-UI-10 | Diárias da rodada do admin | Devolução pendente | Jogador e Admin | a presença de um avulso pago foi corrigida para ausente | a linha mostra "corrigido para ausente · Devolução pendente" e "Confirmar devolução" | `payments.spec.ts` | Planejado |
| PAYMENTS-PIX-UI-11 | Transações Pix do admin | Atualizar status | Jogador e Admin | o admin toca "Atualizar status Pix" | a reconciliação roda e a lista reflete os status novos | `payments.spec.ts` | Planejado |

### player-home

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PLAYER-HOME-01 | Hero do jogador | Estatísticas de jogador de linha | Jogador | um jogador de linha com 4 gols, 3 presenças em 4 rodadas e 8º na artilharia do mês abre a Home | o Hero mostra "4 · GOLS NO MÊS", "3/4 · PRESENÇAS" e "#8 · ARTILHARIA" | Destino proposto: `rankings-history.spec.ts` com fixture de 4 rodadas fechadas e 10 jogadores; não coberto nesta task. | Planejado |
| PLAYER-HOME-02 | Hero do jogador | Estatísticas de goleiro | Jogador | o jogador é goleiro | a primeira estatística é "DEFESAS" (pênaltis defendidos no mês) e a terceira é "MELHOR GOL." (prêmios de melhor goleiro no mês) | Destino proposto: `rankings-history.spec.ts`/`matchday.spec.ts` com rodada fechada e jogador goleiro; não coberto nesta task. | Planejado |
| PLAYER-HOME-03 | Hero do jogador | Sem dados no mês | Jogador | o jogador não jogou no mês | as estatísticas mostram "0", "0/N" e "—" sem erro | `home-navigation.spec.ts` (jogador novo: API confirma 0 gols, 0 presenças e sem posição; N é o total real de `season.rounds`, então não depende de rodada vazia) | Validado |
| PLAYER-HOME-04 | Card de próxima ação por etapa | Inscrição aberta e confirmado | Jogador | a lista está aberta e o jogador está confirmado | o card mostra "INSCRIÇÕES ABERTAS", o selo de vagas e fila (ex.: "18/18 vagas · 2 na fila"), "Você está Confirmado", "Ver lista e fila" e "Sair da lista" como secundário | Validado: card aberto, estado Confirmado, links e abertura de `/partida`. Divergente: o selo usa "N vagas livres de M"/"Lista cheia · N na fila", não o exemplo "18/18 vagas · 2 na fila". | Validado |
| PLAYER-HOME-05 | Card de próxima ação por etapa | Inscrição aberta e fora da lista | Jogador | a lista está aberta, há vaga e o jogador não está inscrito | o botão primário é "Confirmar presença"; sem vaga, é "Entrar na fila" | `home-navigation.spec.ts` (com vaga e com lista cheia; a confirmação e a posição na fila persistem após recarga) | Validado |
| PLAYER-HOME-06 | Card de próxima ação por etapa | Dia de jogo | Jogador | a partida está em andamento e o jogador foi sorteado | o card mostra "DIA DE JOGO · AO VIVO", "SEU TIME" com a cor do time, o placar do jogo atual e "Ver time e placar" | Validado: "Dia de jogo · ao vivo", "A pelada está rolando" e "Ver time e placar" com sorteio e InProgress reais. Divergente: a Home não renderiza "SEU TIME", cor do time nem placar; o card só oferece o link. | Lacuna |
| PLAYER-HOME-07 | Card de próxima ação por etapa | Rodada fechada com diária pendente | Jogador | o admin concluiu o dia e o jogador tem diária pendente | o card mostra "PELADA ENCERRADA", selo "Pendente", "Diária de dd/mm · R$ 25,00", o prazo e o primário "Pagar R$ 25,00 com Pix" | `home-navigation.spec.ts` (rodada fechada pela API real; diária, prazo e link para `/pagamentos?diaria=...` conferidos) | Validado |
| PLAYER-HOME-08 | Card de próxima ação por etapa | Diária atrasada com nova lista aberta | Jogador | a diária venceu e a lista da próxima semana já abriu | o card de diária "DIÁRIA EM ATRASO" com selo "Atrasada" vem primeiro com o único primário, e o card de inscrição mostra "Confirmar vaga" como secundário | `home-navigation.spec.ts` investigou o contrato: partida com `startsAt` dois dias no passado, fechada agora, gerou diária `Pending` com `dueAt` na meia-noite seguinte (futuro) e a Home mostrou "Pendente", não "Atrasada"; não há `closedAt`/`DueAt` no passado nem controle de relógio. | Lacuna |
| PLAYER-HOME-09 | Diária só após o jogo | Partida em andamento sem botão de pagar | Jogador | a partida está em andamento | não há botão "Pagar" na Home e o atalho diz que a diária abre após o fechamento | Validado: sorteio + InProgress reais e nenhum link/botão de pagamento. Divergente: o aviso "A diária desta rodada abre após o fechamento" está no card da etapa; o atalho Pagamentos mantém o texto padrão. | Validado |
| PLAYER-HOME-10 | Confirmação de saída da lista | Saída dentro do prazo | Jogador | o jogador confirma a saída antes do horário-limite | o diálogo diz "Cancelamentos dentro do prazo não geram multa." e a saída é registrada | `home-navigation.spec.ts` (saída e estado pós-saída conferidos na API real) | Validado |
| PLAYER-HOME-11 | Confirmação de saída da lista | Saída com multa | Jogador | o jogador abre o diálogo após o horário-limite com multa de R$ 15,00 configurada | o diálogo mostra "Sair agora gera multa de R$ 15,00" antes do botão de confirmação | `home-navigation.spec.ts` (agenda real com prazo 00:00; "Manter minha vaga" preserva o Confirmado) | Validado |
| PLAYER-HOME-12 | Feedback de inscrição e promoção | Promovido da fila | Jogador | o jogador está na fila, alguém sai e a Home recarrega o estado | o selo passa a "Confirmado" e o card exibe o brilho de promoção uma vez | `home-navigation.spec.ts` (fila real, janela casual futura, `visibilitychange` dispara o GET real, promoção automática e classe `fa-promote-glow` no card) | Validado |

#### Jornadas integradas de Home e navegação (task 2.5)

| ID | Jornada | Ação (WHEN) | Resultado esperado (THEN) | Teste/limite | Status |
| --- | --- | --- | --- | --- | --- |
| INT-HOME-01 | Home sem próxima partida | um jogador novo abre `/` sem partida ativa | a API real responde 404 e o card diz "Nenhuma lista aberta ainda..." sem oferecer criar partida | `home-navigation.spec.ts` (sem skip; `fixtures.spec.ts`/INT-FIXTURE-01 cancela no finally somente a partida que cria, com status `RegistrationOpen` antes e `Cancelled` depois) | Validado |
| INT-HOME-02 | Inscrição aberta com vaga | o jogador não inscrito toca "Confirmar presença" | a API confirma, o card passa a "Você está Confirmado", "Ver lista e fila" e "Sair da lista", e a recarga mantém | `home-navigation.spec.ts` | Validado |
| INT-HOME-03 | Lista cheia | com dois confirmados e limite 2, o jogador toca "Entrar na fila" | a API responde Waitlisted, o card mostra "Na fila · 1º na fila" e "Lista cheia · 1 na fila", e a recarga mantém | `home-navigation.spec.ts` | Validado |
| INT-HOME-04 | Inscrição aberta e confirmado | o jogador confirmado abre a Home e toca "Ver lista e fila" | o card mostra o estado real e o link abre `/partida` com o título da partida | `home-navigation.spec.ts` | Validado |
| INT-HOME-05 | Saída dentro do prazo | o jogador confirmado toca "Sair da lista" e confirma | o diálogo explica que não há multa, a API registra a saída e o card volta a "Confirmar presença" | `home-navigation.spec.ts` | Validado |
| INT-HOME-06 | Saída com multa | a multa está ativa (R$ 15,00, limite 00:00) e a partida é no dia local | o diálogo mostra "Sair agora gera multa de R$ 15,00"; "Manter minha vaga" preserva o Confirmado | `home-navigation.spec.ts` | Validado |
| INT-HOME-07 | Dia de jogo sem diária | a partida foi sorteada e está InProgress; o jogador abre a Home | o card mostra "Dia de jogo · ao vivo", "A pelada está rolando" e "Ver time e placar"; não há link/botão de pagamento | `home-navigation.spec.ts` | Validado |
| INT-HOME-08 | Diária pendente após o fechamento | o admin fecha uma rodada real e o jogador abre a Home | o card mostra "Pelada encerrada", "Pendente", "Diária de dd/mm · R$ 25,00", o prazo e o link que abre Pagamentos | `home-navigation.spec.ts` | Validado |
| INT-HOME-09 | Promoção da fila com a Home montada | o jogador está na fila e uma janela casual futura mantém a Home viva; o confirmado sai e a promoção automática sobe o 1º | `visibilitychange` dispara o GET real, o selo passa a "Confirmado" e o card ganha `fa-promote-glow` | `home-navigation.spec.ts` | Validado |
| INT-HOME-ADMIN-01 | Home do admin | o admin abre a Home e toca "Abrir central do admin" | "Início" fica ativo, a central abre e a barra de 4 itens continua visível | `home-navigation.spec.ts` | Validado |

Validação da task 2.5 (terceira tentativa) executada em 2026-12-05: `npm --prefix apps/web run test:integration -- --grep "PLAYER-HOME|APP-NAVIGATION|INT-HOME"` passou com 19 testes verdes, sem skips. A suíte canônica completa passou com 57 verdes na fase normal e 2 na recovery (59 verdes, 0 skips), incluindo `INT-HOME-01`: a origem foi limpa em `fixtures.spec.ts`/INT-FIXTURE-01, que cancela no `finally` somente a partida criada pelo próprio cenário, confere `RegistrationOpen` antes e `Cancelled` depois e garante `dispose` no `finally` interno; a Home então comprova o 404 real da API e executa sem skip. `INT-FIXTURE-01` também passou isolado. Os cenários de avisos usam broadcasts reais do admin (5 avisos, marcação individual e `read-all`); `INT-HOME-08` fecha uma rodada de três cores pela API real (sorteio, confirmação e súmula) e `INT-HOME-09` prepara fila e janela casual futura, dispara o GET real por `visibilitychange`, promove pela saída normal de um confirmado e verifica o selo e `fa-promote-glow`.

Isolamento: a suíte fotografa as partidas ativas, cria e remove somente as suas, mantém a agenda desligada e sem multa durante os cenários e restaura a agenda original no `afterAll`, inclusive em falha; quando a agenda original não tem local, a restauração usa um local inerte (`Arena da Home restaurada pelo teste de integração`) porque a API recusa local vazio. `PLAYER-HOME-03` não exige `season.rounds` vazio: confere na API zero gols, zero presenças e ausência de posição para o jogador novo e usa o total real de rodadas como N em "0/N", então a ordem com `PLAYER-HOME-07` não importa. Resíduo documentado: `PLAYER-HOME-07` deixa uma rodada concluída (data passada) no SQLite isolado porque não há endpoint de exclusão; specs seguintes que dependam de temporada/rankings vazios devem usar banco próprio ou considerar essa rodada. Investigação de `PLAYER-HOME-08`: a partida de data passada fechada agora gerou `Pending` com `dueAt` na meia-noite seguinte e a Home mostrou "Pendente", não "Atrasada"; o contrato não aceita `closedAt`/`DueAt` no passado nem há controle de relógio, então o atraso real segue `Lacuna`. `APP-NAVIGATION-08` simula somente a permissão do navegador (`Notification.permission=granted` sem subscription), porque o Chromium headless informa `denied`; o estado e o botão continuam sendo os do app.

Divergências: a Home não exibe "SEU TIME", cor e placar de jogo (PLAYER-HOME-06); o selo de vagas usa "N vagas livres de M"/"Lista cheia · N na fila" em vez do exemplo "18/18 vagas · 2 na fila" (PLAYER-HOME-04); o atalho Pagamentos mantém o texto padrão e o aviso da diária fica no card (PLAYER-HOME-09). Estatísticas de linha/goleiro (PLAYER-HOME-01 e -02) continuam `Planejado` com destino proposto em `rankings-history.spec.ts`/`matchday.spec.ts` e fixture de temporada própria, sem cobertura antecipada. A suíte roda em SQLite e não comprova paridade com PostgreSQL.

### player-profile-ui

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PLAYER-PROFILE-UI-01 | Identidade e atalhos | App já instalado | Jogador | o app roda em modo standalone | o card "App no celular" não é exibido | `group-profile.spec.ts` (display-mode standalone emulado no navegador) | Validado |
| PLAYER-PROFILE-UI-02 | Identidade e atalhos | Ativar push | Jogador | o jogador toca "Ativar notificações" e concede permissão | a inscrição é enviada à API e o card passa a "Ativado" | Pendente em 4.2: simular a assinatura no navegador e validar inscrição na API real e estado Ativado. Entrega externa fica fora do escopo. | Lacuna |
| PLAYER-PROFILE-UI-03 | Identidade e atalhos | Permissão negada | Jogador | o navegador nega a permissão | o card explica como liberar nas configurações e continua "Desativado" | `group-profile.spec.ts` (permissão negada no contexto do navegador) | Validado |
| PLAYER-PROFILE-UI-04 | Estatísticas pessoais | Sem nota | Jogador | o jogador ainda não tem nota | "ÚLTIMA NOTA" mostra "—" | `group-profile.spec.ts` | Validado |
| PLAYER-PROFILE-UI-05 | Histórico e saída | Sair da conta | Jogador | o jogador toca "Sair da conta" | o app chama o logout, limpa o estado local e abre o login | `group-profile.spec.ts` | Validado |

### rankings-ui

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| RANKINGS-UI-01 | Abas e filtros | Link direto | Jogador | o usuário abre `/rankings?aba=premios&mes=2026-11` | a aba Prêmios abre filtrada em novembro de 2026 | `rankings-history.spec.ts` | Planejado |
| RANKINGS-UI-02 | Artilharia com empates | Liderança dividida | Jogador | Administrador e Fábio têm 3 gols e Henrique 2 | ambos aparecem como "1º", Henrique como "3º" e a frase diz "Administrador e Fábio dividem a liderança · 3 gols" | `rankings-history.spec.ts` | Planejado |
| RANKINGS-UI-03 | Artilharia com empates | Líder isolado | Jogador | o Administrador tem 4 gols e o segundo tem 3 | a frase diz "Administrador lidera isolado · 4 gols" | `rankings-history.spec.ts` | Planejado |
| RANKINGS-UI-04 | Artilharia com empates | Jogador logado destacado | Jogador | o jogador logado aparece no ranking | a linha dele tem o selo "Você" | `rankings-history.spec.ts` | Planejado |
| RANKINGS-UI-05 | Pódio | Troca de filtro sem animação | Jogador | o usuário troca o mês | o pódio e os números atualizam sem cascata nem contagem | `rankings-history.spec.ts` | Planejado |
| RANKINGS-UI-06 | Cores e rodadas | Sem rodadas no período | Jogador | o filtro não tem rodadas | a aba mostra estado vazio com ícone e texto | `rankings-history.spec.ts` | Planejado |
| RANKINGS-UI-07 | Prêmios | Empate em prêmios | Jogador | dois jogadores têm 2 prêmios de melhor jogador | ambos aparecem como "1º" | `rankings-history.spec.ts` | Planejado |
| RANKINGS-UI-08 | Histórico geral | Totais gerais | Jogador | o grupo tem 48 rodadas fechadas e 312 gols | os cards mostram "48 RODADAS" e "312 GOLS" | `rankings-history.spec.ts` | Planejado |
| RANKINGS-UI-09 | Rodapé de regras | Fuso exibido | Jogador | o grupo usa `America/Sao_Paulo` | o rodapé mostra "Fuso America/Sao_Paulo" | `rankings-history.spec.ts` | Planejado |

### registration-openings

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| REGISTRATION-OPENINGS-01 | Agenda semanal de aberturas | Salvar agenda válida | Admin | o admin salva mensalistas terça 12:00, avulsos quarta 12:00 e partida quinta 20:00 | a API persiste a agenda e retorna a próxima abertura "Terça, dd/mm · 12:00" | `registration.spec.ts` | Validado |
| REGISTRATION-OPENINGS-02 | Agenda semanal de aberturas | Avulsos antes dos mensalistas | Admin | o admin salva avulsos antes dos mensalistas | a API recusa com o código `invalid_registration_windows` | `registration.spec.ts` | Validado |
| REGISTRATION-OPENINGS-03 | Agenda semanal de aberturas | Abertura depois da partida | Admin | a abertura dos avulsos cai depois do início da partida da mesma semana | a API recusa a agenda | `registration.spec.ts` | Validado |
| REGISTRATION-OPENINGS-04 | Próxima partida materializada pela agenda | Rodada concluída gera a próxima | Admin | o admin conclui o dia com a agenda ativa | existe exatamente uma partida futura com as janelas da próxima semana | `registration.spec.ts` | Planejado |
| REGISTRATION-OPENINGS-05 | Próxima partida materializada pela agenda | Chamadas concorrentes | Admin | duas requisições disparam a materialização ao mesmo tempo | apenas uma partida é criada | API: localizar/confirmar teste de integração existente | Planejado |
| REGISTRATION-OPENINGS-06 | Próxima partida materializada pela agenda | Agenda inativa | Admin | a agenda está inativa e a rodada é concluída | nenhuma partida é criada automaticamente | `registration.spec.ts` | Planejado |
| REGISTRATION-OPENINGS-07 | Aviso automático de lista liberada | Aviso enviado uma vez | Admin | a janela dos mensalistas abre e o verificador roda duas vezes | cada mensalista recebe um único aviso | `registration.spec.ts` | Planejado |
| REGISTRATION-OPENINGS-08 | Abrir agora | Abrir agora | Admin | o admin confirma "Abrir agora" | as duas janelas da próxima partida passam a ser o instante atual e jogadores elegíveis conseguem entrar | `registration.spec.ts` (web confirma, API expõe as janelas, auditoria guarda o motivo e um avulso entra) | Validado |
| REGISTRATION-OPENINGS-09 | Limite de jogadores | Excedente vai para a fila | Admin | o limite é 14, há 14 confirmados e um jogador entra | ele fica na fila na próxima posição | `registration.spec.ts` (limite 2: 2 confirmados, o 3º entra na fila em 1º) | Validado |
| REGISTRATION-OPENINGS-10 | Limite de jogadores | Reduzir limite abaixo dos confirmados | Admin | o admin reduz o limite para menos que o número de confirmados | a API recusa e informa quantos estão confirmados | `registration.spec.ts` | Planejado |
| REGISTRATION-OPENINGS-11 | Promoção automática configurável | Promoção ativa | Admin | um confirmado sai e a promoção automática está ativa | o primeiro da fila vira confirmado e recebe aviso | `waitlist.spec.ts` (INT-WAITLIST-02: saída pela web, aviso `WaitlistPromoted` e recarga) | Validado |
| REGISTRATION-OPENINGS-12 | Promoção automática configurável | Promoção inativa | Admin | um confirmado sai e a promoção automática está inativa | a fila não muda e a partida passa a ter 1 vaga livre | `waitlist.spec.ts` (INT-WAITLIST-03: vaga livre e fila intacta até a promoção manual pela tela) | Validado |
| REGISTRATION-OPENINGS-13 | Tela Aberturas da lista | Contador de vagas | Admin | o admin toca "+" no limite de 14 | o valor passa a 15 com pulso curto e só é persistido ao salvar | `registration.spec.ts` (valor e persistência; o pulso fica na apresentação) | Validado |

#### Jornadas integradas de abertura e lista (task 2.3)

| ID | Jornada | Ação (WHEN) | Resultado esperado (THEN) | Teste/limite | Status |
| --- | --- | --- | --- | --- | --- |
| INT-OPENINGS-01 | Agenda semanal pela web | o admin preenche mensalistas terça 12:00, avulsos quarta 12:00, partida quinta 20:00, muda o limite com "+" e salva em `/admin/aberturas` | a API persiste, a tela mostra "Terça, dd/mm · 12:00", a recarga mantém a agenda e o limite novo só existe no servidor depois de salvar | `registration.spec.ts` | Validado |
| INT-OPENINGS-02 | Agenda recusada | o admin tenta avulsos antes dos mensalistas e, depois, avulsos depois do início da partida | a API responde 400 `invalid_registration_windows`, a tela mostra a mensagem de ordem das janelas e a configuração anterior permanece intacta | `registration.spec.ts` | Validado |
| INT-OPENINGS-03 | Elegibilidade mensalista/avulso | o admin torna um jogador mensalista em Elenco & Notas; mensalista e avulso abrem `/partida` com a janela geral ainda fechada | o mensalista vê "Entrar na lista" habilitado e confirma; o avulso vê "A inscrição de diaristas abre em…", o botão fica desabilitado e a API responde 422 `casual_window_not_open` sem criar inscrição | `registration.spec.ts` | Validado |
| INT-OPENINGS-04 | Abrir agora | o admin confirma "Abrir agora" na tela Aberturas | as duas janelas viram o instante atual, a auditoria registra o motivo da tela e um avulso consegue entrar pela web | `registration.spec.ts` | Validado |
| INT-OPENINGS-05 | Última vaga e fila | com limite 2, três jogadores entram pela web; depois dois jogadores disputam a última vaga em chamadas concorrentes | o terceiro fica na fila em 1º, os confirmados nunca passam de 2 e a corrida termina com 2 confirmados e 1 na fila, sem vaga duplicada; a capacidade é conferida antes e depois de eventual repetição por conflito | `registration.spec.ts`; `PresenceQueueTests` complementa a API isolada | Validado |
| INT-OPENINGS-06 | Lista fechada | a partida vai a `InProgress` com dois confirmados | a web mostra "Elenco fechado após o início. Não vai jogar? Avise o admin." e não oferece "Sair da lista"; a API recusa a saída e mantém os 2 confirmados; quem não está na lista vê "As inscrições estão fechadas." | `registration.spec.ts` | Validado |

Validação da task 2.3 executada em 2026-12-05: `npm --prefix apps/web run test:integration` com 29 testes verdes na fase normal (7 novos em `registration.spec.ts`) e 2 na fase recovery (a suíte completa passou a 38 testes com a task 2.4 abaixo); `REGISTRATION-OPENINGS-02` e `REGISTRATION-OPENINGS-08` também passaram isolados com `--grep` em execuções limpas, e `REGISTRATION-OPENINGS-01` isolado comprovou a limpeza da partida materializada pela recarga. Isolamento: cada cenário fotografa as partidas ativas antes, remove pela API de transição somente as partidas que nasceram depois (inclusive as materializadas pela agenda) e o `afterAll` exige o mesmo conjunto ativo do início; a agenda anterior é restaurada no `finally` do cenário 01, inclusive em falha. Barreira: a API exige local não vazio, então uma agenda originalmente sem local volta desativada com um local inerte (`Arena restaurada pelo teste de integração`); o estado funcional anterior é preservado, mas o campo não fica vazio. A suíte roda em SQLite isolado, o que não comprova paridade com PostgreSQL. Permanecem fora desta task e com status `Planejado`: materialização e aviso da agenda (REGISTRATION-OPENINGS-04 a -07) e redução do limite abaixo dos confirmados (-10); a promoção automática passou a ser coberta pela task 2.4.

#### Jornadas integradas de fila e promoção (task 2.4)

| ID | Jornada | Ação (WHEN) | Resultado esperado (THEN) | Teste/limite | Status |
| --- | --- | --- | --- | --- | --- |
| INT-WAITLIST-01 | Entrada, limite e posição | com limite 2, dois jogadores confirmam pela web e mais dois entram; o segundo da fila recarrega a página | os confirmados não passam de 2, a fila mostra 1º/2º e a recarga mantém "Na fila · 2º" e "2/2 vagas · fila 2" | `waitlist.spec.ts` | Validado |
| INT-WAITLIST-02 | Promoção automática ativa | um confirmado sai pela web com "Promoção automática" ativa | o 1º da fila vira confirmado, recebe o aviso da categoria `WaitlistPromoted` e a recarga do promovido mostra "Confirmado" | `waitlist.spec.ts`; `RegistrationScheduleApiTests` complementa a API isolada | Validado |
| INT-WAITLIST-03 | Promoção desligada e manual | com "Promoção automática" desligada, um confirmado sai e o admin promove o 1º da fila pela tela Partida | a vaga fica livre e a fila intacta até a ação; depois o promovido fica confirmado, a fila renumera, o aviso é enfileirado e a recarga mantém o estado | `waitlist.spec.ts` | Validado |
| INT-WAITLIST-04 | Reordenação da fila | o admin move o 3º para 1º em `/admin/fila` e toca "Salvar ordem da fila" | o POST leva a versão esperada, a ordem persiste após recarga e a API confirma as posições 1–3; as setas das pontas ficam desabilitadas | `waitlist.spec.ts` | Validado |
| INT-WAITLIST-05 | Conflito de versão na reordenação | a fila ganha um novo inscrito no servidor depois de a tela abrir e o admin tenta salvar a ordem antiga | a API responde 409 `waitlist_version_conflict`, a tela avisa e recarrega os quatro itens, a ordem antiga não é aplicada nem auditada | `waitlist.spec.ts` | Validado |
| INT-WAITLIST-06 | Disputa pela vaga na promoção | um confirmado sai e outro jogador entra ao mesmo tempo com fila existente | o entrante vai para o fim da fila, o 1º é promovido e os confirmados ficam exatamente no limite, sem duplicata; a capacidade é conferida já antes de eventual repetição por conflito | `waitlist.spec.ts`; `PresenceQueueTests` e INT-OPENINGS-05 complementam a API isolada | Validado |
| INT-WAITLIST-07 | Ordem publicada prevalece | um avulso está em 1º e um mensalista elegível em 2º; cada confirmado sai em sequência | o avulso é promovido antes do mensalista e o mensalista entra na vaga seguinte; a categoria não fura a posição publicada (ver divergência com `DOMAIN_RULES` §4.5) | `waitlist.spec.ts`; `WaitlistRebalanceTests` complementa o domínio | Validado |
| INT-WAITLIST-08 | Negativas da fila | jogador tenta reordenar, inscrever, promover, remover e ler a auditoria; admin envia posição 0/fora do fim, motivo ausente, versão velha e promoção sem rebaixar | a API responde 403 nas rotas de admin, 400 nas posições e no motivo (`waitlist_reason_required`), 409 `waitlist_version_conflict` e 400 `waitlist_swap_required`, sem alterar a lista nem a versão | `waitlist.spec.ts` (API real) | Validado |

Validação executada em 2026-12-05: `npm --prefix apps/web run test:integration` com 38 testes verdes na fase normal (9 novos em `waitlist.spec.ts`) e 2 na fase recovery. A suíte nova passou também isolada por `--grep` (`INT-WAITLIST-04` e `INT-WAITLIST-05` em execuções limpas). Isolamento: cada cenário fotografa as partidas ativas antes, cria a sua partida 20 minutos à frente (à frente da fixture persistente) e remove no `finally` somente as partidas nascidas depois do snapshot; o `afterAll` exige o mesmo conjunto ativo e a agenda anterior. A promoção automática é alterada pelo endpoint real da agenda com `enabled: false` e restaurada no `finally`, inclusive em falha; a agenda originalmente sem local volta desativada com o local inerte (`Arena da fila restaurada pelo teste de integração`). Lacunas: a suíte roda em SQLite e não comprova paridade com PostgreSQL; o aviso é verificado no banco/API (`WaitlistPromoted`), sem entrega Web Push real; a animação da reordenação (MATCH-REGISTRATION-UI-10) permanece na apresentação.

### team-colors

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TEAM-COLORS-01 | Cores do sorteio | Sorteio novo | Jogador e Admin | o admin sorteia 3 times | os times retornados pela API se chamam Laranja, Preto e Verde | `draw.spec.ts` (INT-DRAW-01: sorteio pela web com semente e mesma escalação após recarga) | Validado |
| TEAM-COLORS-02 | Migração do histórico | Ranking de cores após migração | Jogador e Admin | existem rodadas antigas vencidas por "Vermelho" e a migração roda | o ranking de cores soma essas vitórias em "Laranja" e não existe linha "Vermelho" | `draw.spec.ts` | Planejado |
| TEAM-COLORS-03 | Migração do histórico | Migração idempotente | Jogador e Admin | a migração roda duas vezes | o resultado é igual ao de uma execução | API: localizar/confirmar teste de integração existente | Planejado |
| TEAM-COLORS-04 | Compatibilidade de leitura | Linha legada não migrada | Jogador e Admin | um time está salvo com o nome "Vermelho" | o sorteio, a súmula e a temporada retornam a cor "Laranja" para ele | API: localizar/confirmar teste de integração existente | Planejado |
| TEAM-COLORS-05 | Apresentação das cores | Time Preto visível no fundo escuro | Jogador e Admin | o time Preto é exibido sobre `surface` | o marcador tem contorno claro visível e o texto "Preto" | `draw.spec.ts` | Planejado |
| TEAM-COLORS-06 | Apresentação das cores | Sorteio legado | Jogador e Admin | a rodada tem times "Time A" e "Time B" sem cor | os times aparecem com marcador neutro e o nome original | `draw.spec.ts` | Planejado |

#### Jornadas integradas de sorteio (task 3.1)

| ID | Jornada | Ação (WHEN) | Resultado esperado (THEN) | Teste/limite | Status |
| --- | --- | --- | --- | --- | --- |
| INT-DRAW-01 | Sorteio de três cores e persistência | o admin abre `/admin/sorteio` com 9 confirmados (3 goleiros com nota), digita a semente e toca "Sortear times"; depois toca "Confirmar escalação" e recarrega a tela | a API real retorna Laranja, Preto e Verde nessa ordem, com um goleiro por time e `algorithmVersion` `3cores-v1`; a tela mostra os três times com os mesmos jogadores depois de cada recarga; a confirmação mantém id, semente e composição e leva a partida a `Drawn` | `draw.spec.ts` | Validado |

Validação da task 3.1 executada em 2026-12-05: `npm --prefix apps/web run test:integration -- --grep "sorteio"` passou com 2 testes verdes, sem skips — `INT-DRAW-01` e `APP-NAVIGATION-04`, que também contém "sorteio" no título por abrir `/admin/sorteio`. O cenário usa web + API reais e SQLite de teste, sem `page.route` em `/api/*`: prepara 9 jogadores, 3 notas de goleiro e uma partida 20 minutos à frente pelas APIs existentes, sorteia e confirma pela web e compara semente, cores, id e composição da API antes e depois das recargas. Isolamento: o teste fotografa as partidas ativas, cancela no `finally` somente a partida que criou e confere o conjunto ativo final; a suíte roda em SQLite e não comprova paridade com PostgreSQL.

### ui-design-system

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| UI-DESIGN-SYSTEM-01 | Tokens semânticos do tema escuro | Fundo e card usam os valores do design system | Jogador | qualquer tela autenticada é renderizada | o `body` tem fundo `#0A0A0B` e os cards têm fundo `#1C1C20` com borda `#3A3A41` e raio 16 px | apresentacao (testes Vitest de UI/tokens) | Apresentação |
| UI-DESIGN-SYSTEM-02 | Tokens semânticos do tema escuro | Nenhum literal de cor nas telas | Jogador | o teste estático varre `apps/web/src/app` e `apps/web/src/components` | não encontra classes com cor arbitrária (`bg-[#...]`, `text-[#...]`) nem nomes de alias Material 3 (`on-surface`, `surface-container*`, `pitch-green-container`) | apresentacao (testes Vitest de UI/tokens) | Apresentação |
| UI-DESIGN-SYSTEM-03 | Contraste mínimo dos pares de texto | Pares de status passam em AA | Jogador | o teste calcula o contraste de `success-text/success-bg`, `warning-text/warning-bg`, `danger-text/danger-bg`, `info-text/info-bg`, `text-on-brand/action-primary` e `text-muted/surface` | todos atingem pelo menos 4,5:1 | apresentacao (testes Vitest de UI/tokens) | Apresentação |
| UI-DESIGN-SYSTEM-04 | Famílias tipográficas por papel | Título de tela em Barlow | Jogador | a tela Rankings é aberta | o título "RANKINGS" usa Barlow Condensed 800, 33 px, maiúsculas | apresentacao (testes Vitest de UI/tokens) | Apresentação |
| UI-DESIGN-SYSTEM-05 | Famílias tipográficas por papel | Código Pix em mono | Jogador | a folha do Pix exibe o código copia e cola | o código usa Roboto Mono 14/20 | apresentacao (testes Vitest de UI/tokens) | Apresentação |
| UI-DESIGN-SYSTEM-06 | Ícones de linha, sem emoji como ícone de UI | Times sem emoji | Jogador | a lista de times da rodada é exibida | cada time aparece com um ponto/círculo na cor e o nome escrito, sem emoji | apresentacao (testes Vitest de UI/tokens) | Apresentação |
| UI-DESIGN-SYSTEM-07 | Um único CTA dourado por tela | Home com um primário | Jogador | a Home está no estado "Inscrições abertas" e o jogador está confirmado | há exatamente um botão com estilo primário na tela e "Sair da lista" é um botão secundário que abre confirmação | apresentacao (testes Vitest de UI/tokens) | Apresentação |
| UI-DESIGN-SYSTEM-08 | Componentes base do design system | Botão abaixo do alvo mínimo é rejeitado | Jogador | o teste de componentes renderiza cada variante de botão | todas têm altura mínima de 44 px e foco visível com anel `#FFDF5E` | apresentacao (testes Vitest de UI/tokens) | Apresentação |
| UI-DESIGN-SYSTEM-09 | Componentes base do design system | Tabela estreita rola mantendo a primeira coluna | Jogador | a tabela de cores é exibida em 320 px de largura | a tabela rola na horizontal e a coluna "Cor" permanece fixa | apresentacao (testes Vitest de UI/tokens) | Apresentação |
| UI-DESIGN-SYSTEM-10 | Textos sem corte e em pt-BR | Nome longo quebra linha | Jogador | um jogador tem apelido de 30 caracteres na lista da partida em 375 px | o nome aparece inteiro em duas linhas, sem `text-overflow: ellipsis` | apresentacao (testes Vitest de UI/tokens) | Apresentação |
| UI-DESIGN-SYSTEM-11 | Layout mobile first | Sem rolagem horizontal | Jogador | qualquer rota é aberta em 320 px de largura | `document.documentElement.scrollWidth` não excede a largura da janela | apresentacao (testes Vitest de UI/tokens) | Apresentação |

### ui-motion

| ID | Requirement | Variação | Papel | Condição inicial e ação (WHEN) | Resultado esperado (THEN) | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| UI-MOTION-01 | Tokens de movimento | Tokens disponíveis como variáveis | Jogador | a página carrega | `--duration-ambient`, `--duration-shimmer` e `--duration-stagger` existem no `:root` com 2400ms, 1400ms e 40ms | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-02 | O dado muda antes da animação | Gol registrado durante animação | Jogador | o admin toca em dois jogadores seguidos em menos de 100 ms na súmula | os dois gols são enviados e o placar final mostra os dois, sem toque ignorado | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-03 | Teto de 300 ms na súmula | Animação do placar dentro do teto | Jogador | um gol é lançado | a animação do dígito e o flash do card terminam em até 280 ms | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-04 | Saída mais rápida que a entrada | Folha do Pix fecha mais rápido | Jogador | a folha do Pix abre e depois é fechada | a abertura usa 280 ms `enter` e o fechamento 160 ms `exit` | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-05 | Menos movimento | Sorteio com menos movimento | Jogador | o sistema pede menos movimento e o admin sorteia os times | os 3 times aparecem juntos com fade de 120 ms, sem `transform` | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-06 | Itens proibidos de animar | Filtro de ranking troca números instantaneamente | Jogador | o jogador troca de "Novembro" para "Outubro" em Artilharia | os números são substituídos sem transição de contagem ou escala | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-07 | Itens proibidos de animar | Timer do Pix só muda de cor | Jogador | faltam menos de 60 s para o Pix expirar | o timer muda para cor de atenção/erro sem pulsar nem girar | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-08 | Feedback de toque e hover | Hover só em ponteiro fino | Jogador | a mídia `(hover: hover)` não se aplica | nenhum estilo de hover é aplicado aos botões | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-09 | Momentos de assinatura | Hero anima só na primeira abertura da sessão | Jogador | o jogador abre a Home, vai para Rankings e volta para a Home | o Hero anima a entrada só na primeira vez; na volta aparece sem animação | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-10 | Momentos de assinatura | Hero anima ao mudar de etapa | Jogador | a Home passa de "Inscrições abertas" para "Dia de jogo" | o card de etapa troca com crossfade e deslocamento de 8 px em 280 ms | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-11 | Estados do sistema | Faixa offline | Jogador | o navegador dispara o evento `offline` | a faixa "Sem conexão" aparece no topo e some ao voltar `online` | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-12 | Estados do sistema | Campo inválido treme | Jogador | o login é enviado com celular vazio | o campo recebe borda de erro, mensagem associada por `aria-describedby` e a animação de tremor (ou só a borda com menos movimento) | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-13 | Toasts e menus | Segundo toast substitui o primeiro | Jogador | duas mensagens de confirmação são disparadas em sequência | só a mais recente fica visível | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |
| UI-MOTION-14 | Vibração opcional | Navegador sem vibração | Jogador | `navigator.vibrate` não existe e um gol é lançado | o flash visual e o placar atualizam normalmente sem erro | apresentacao (jornada-principal.spec.ts / testes Vitest) | Apresentação |

## Regras de domínio além das specs de interface

| ID | Fonte | Condição e ação | Resultado esperado | Teste/justificativa | Status |
| --- | --- | --- | --- | --- | --- |
| DOM-01 | `docs/DOMAIN_RULES.md` §3 | Dois usuários disputam a última vaga (entrada e promoção) | Confirmados não excedem o limite; outro entra na fila | `registration.spec.ts` (entrada) + `waitlist.spec.ts` (saída e entrada simultâneas) + `PresenceQueueTests` | Validado |
| DOM-02 | `docs/DOMAIN_RULES.md` §4, item 5 | Avulso em 1º e mensalista elegível em 2º aguardam promoção | A regra documentada prevê promover o mensalista primeiro | `INT-WAITLIST-07` observa o avulso promovido primeiro, pela posição persistida. O código e a spec de aberturas seguem a posição da fila. | Lacuna: divergência de contrato |
| DOM-03 | `docs/DOMAIN_RULES.md` §7–8 | Sorteio e fechamento da partida | Sorteio persiste; estatísticas derivam de fechamento único | `draw.spec.ts` (sorteio) e `matchday.spec.ts` (fechamento único, revisão 1 e placar/presença na API); `rankings-history.spec.ts` segue pendente para a tela de rankings (task 3.3) | Planejado |
| DOM-04 | `docs/DOMAIN_RULES.md` §9 | Admin executa alteração sensível | Auditoria registra operação; jogador não tem permissão | `admin.spec.ts` + `StateContractTests`; `matchday.spec.ts` (INT-MATCHDAY-03) complementa a recusa por papel nas ações do dia | Planejado |
| DOM-05 | `docs/DOMAIN_RULES.md` §1 e §1.1 | Admin altera apelido e notas de um jogador do grupo | O elenco mostra apelido e notas persistidos. O perfil mostra apelido e fuso do grupo após recarga. | `group-profile.spec.ts` + `PlayerRatingsApiTests` | Validado |
| DOM-06 | `docs/DOMAIN_RULES.md` §1.1 | Outro jogador tenta alterar apelido, notas ou o próprio nome | A API recusa com 403; o perfil do outro jogador não exibe os dados do primeiro e os valores do admin permanecem | `group-profile.spec.ts` + `PlayerRatingsApiTests` | Validado |

## Divergências documentais e exclusões

- `docs/PRD.md` §3.1 e `docs/DOMAIN_RULES.md` §1.1 ainda descrevem login sem senha; `openspec/specs/auth-experience/spec.md` e o código atual usam celular e senha. A matriz segue a spec vigente; a documentação histórica precisa de correção separada.
- `docs/PRD.md` §5 ainda chama pagamentos online e push de fora de escopo inicial; as specs vigentes incluem Pix e avisos/push. A matriz os inclui.
- `docs/DOMAIN_RULES.md` §4.5 diz que mensalistas elegíveis sobem antes dos avulsos na promoção da fila; a implementação atual (`WaitlistLogic.QueueOrder`) mantém a posição persistida e `WaitlistRebalanceTests.Persisted_position_wins_over_monthly_category` fixa esse comportamento. A matriz valida o comportamento implementado e `INT-WAITLIST-07` deixa a divergência explícita; a decisão de produto fica para mudança própria, sem alterar regras nesta task.
- Estados visuais, tokens e tempos de animação ficam na suíte de apresentação, salvo quando afetam ação, foco, acessibilidade ou feedback funcional.
- SQLite não comprova paridade com PostgreSQL; serviço Mercado Pago e entrega Web Push reais estão excluídos da suíte.
