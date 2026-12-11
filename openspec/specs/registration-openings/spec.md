# registration-openings Specification

## Purpose

Permite ao admin configurar uma vez por semana quando a lista abre, o limite de vagas e a promoção da fila, sem precisar abrir cada partida à mão (tela nova "Aberturas da lista").

## Requirements

### Requirement: Agenda semanal de aberturas
O grupo SHALL ter uma agenda de aberturas com: ativa/inativa, dia da semana e horário de abertura para mensalistas, dia da semana e horário de abertura para avulsos (não antes dos mensalistas), dia/horário/local da partida e limite de jogadores. Horários SHALL ser interpretados no fuso do grupo.

#### Scenario: Salvar agenda válida
- **WHEN** o admin salva mensalistas terça 12:00, avulsos quarta 12:00 e partida quinta 20:00
- **THEN** a API persiste a agenda e retorna a próxima abertura "Terça, dd/mm · 12:00"

#### Scenario: Avulsos antes dos mensalistas
- **WHEN** o admin salva avulsos antes dos mensalistas
- **THEN** a API recusa com o código `invalid_registration_windows`

#### Scenario: Abertura depois da partida
- **WHEN** a abertura dos avulsos cai depois do início da partida da mesma semana
- **THEN** a API recusa a agenda

### Requirement: Próxima partida materializada pela agenda
Com a agenda ativa e sem partida futura aberta, o sistema SHALL criar a próxima partida com status de inscrição aberta e as janelas de mensalistas e avulsos calculadas pela próxima ocorrência. A criação MUST ser idempotente.

#### Scenario: Rodada concluída gera a próxima
- **WHEN** o admin conclui o dia com a agenda ativa
- **THEN** existe exatamente uma partida futura com as janelas da próxima semana

#### Scenario: Chamadas concorrentes
- **WHEN** duas requisições disparam a materialização ao mesmo tempo
- **THEN** apenas uma partida é criada

#### Scenario: Agenda inativa
- **WHEN** a agenda está inativa e a rodada é concluída
- **THEN** nenhuma partida é criada automaticamente

### Requirement: Aviso automático de lista liberada
Quando a janela de uma partida criada pela agenda abrir, o sistema SHALL enviar uma única vez o aviso "Lista da pelada liberada" aos membros elegíveis daquela janela. Em produção, o aviso no app SHALL ficar persistido durante a chamada do agendador, inclusive quando a API parte de escala zero.

#### Scenario: Aviso enviado uma vez
- **WHEN** a janela dos mensalistas abre e o verificador roda duas vezes
- **THEN** cada mensalista recebe um único aviso

#### Scenario: Falha de persistência durante uma abertura
- **WHEN** o ciclo agendado falha ao persistir um aviso
- **THEN** a chamada retorna falha e uma nova tentativa ainda consegue gravar o aviso uma única vez

### Requirement: Abrir agora
O admin SHALL poder antecipar a abertura da próxima partida para o instante atual ("Abrir agora"), para mensalistas e avulsos, com motivo registrado na auditoria.

#### Scenario: Abrir agora
- **WHEN** o admin confirma "Abrir agora"
- **THEN** as duas janelas da próxima partida passam a ser o instante atual e jogadores elegíveis conseguem entrar

### Requirement: Limite de jogadores
O limite de jogadores SHALL vir da agenda para partidas novas e poder ser ajustado por partida; inscritos além do limite entram direto na fila.

#### Scenario: Excedente vai para a fila
- **WHEN** o limite é 14, há 14 confirmados e um jogador entra
- **THEN** ele fica na fila na próxima posição

#### Scenario: Reduzir limite abaixo dos confirmados
- **WHEN** o admin reduz o limite para menos que o número de confirmados
- **THEN** a API recusa e informa quantos estão confirmados

### Requirement: Promoção automática configurável
O grupo SHALL ter o ajuste "Promoção automática". Ativo (padrão), o primeiro da fila entra ao abrir vaga; inativo, a vaga fica livre e o admin promove manualmente.

#### Scenario: Promoção ativa
- **WHEN** um confirmado sai e a promoção automática está ativa
- **THEN** o primeiro da fila vira confirmado e recebe aviso

#### Scenario: Promoção inativa
- **WHEN** um confirmado sai e a promoção automática está inativa
- **THEN** a fila não muda e a partida passa a ter 1 vaga livre

### Requirement: Tela Aberturas da lista
A tela SHALL ser uma subpágina "ABERTURAS DA LISTA" (selo "Admin" no cabeçalho) com o card "Abertura automática" (selo clicável Ativa/Inativa, dia e horário de mensalistas, avulsos e partida, local, "PRÓXIMA ABERTURA", "Abrir agora") e o card "Vagas e cancelamento" (limite com o valor entre −/+, multa com selo clicável, horário-limite e valor, "Promoção automática" com selo clicável Ativo/Inativo). O único primário "Salvar configuração" SHALL ficar fixo no rodapé.

#### Scenario: Contador de vagas
- **WHEN** o admin toca "+" no limite de 14
- **THEN** o valor passa a 15 com pulso curto e só é persistido ao salvar

#### Scenario: Valor do limite visível
- **WHEN** a tela abre com limite 14
- **THEN** o número "14" aparece em Barlow dourado entre os botões − e +

#### Scenario: Selo clicável alterna estado
- **WHEN** o admin toca no selo "Ativa" de Abertura automática
- **THEN** o selo passa a "Inativa" com estilo neutro, expõe `aria-pressed="false"` e a mudança só é persistida ao salvar

#### Scenario: Multa sem valor configurado
- **WHEN** o grupo não tem valor de multa
- **THEN** o campo "Multa (R$)" fica vazio com placeholder e nunca mostra "undefined"

### Requirement: Ciclo de aberturas autenticado
O endpoint do agendador SHALL executar o ciclo completo dentro da requisição. O POST MUST exigir um segredo dedicado em cabeçalho. A falta de configuração ou de credencial válida MUST impedir a execução antes de acessar os dados da agenda.

#### Scenario: API iniciada pela chamada do Scheduler
- **WHEN** o Scheduler faz o POST com credencial válida no horário de uma janela
- **THEN** a API materializa as partidas elegíveis, persiste os avisos vencidos e só depois confirma sucesso

#### Scenario: Credencial ausente ou inválida
- **WHEN** a configuração do segredo está ausente ou o POST traz credencial ausente, incorreta ou duplicada
- **THEN** a API rejeita a operação sem materializar partida, enfileirar avisos ou alterar o Scheduler

#### Scenario: Reentregas concorrentes
- **WHEN** duas chamadas autenticadas processam a mesma abertura
- **THEN** há uma única partida por ocorrência e um único aviso por pessoa elegível

### Requirement: Scheduler acompanha a agenda do app
O agendamento de produção SHALL acompanhar as próximas janelas efetivas de mensalistas e avulsos configuradas no app, interpretadas no fuso do grupo. A resposta de sincronização MUST diferenciar falha de confirmação externa para permitir nova tentativa. A API SHALL pausar os acionamentos se não houver janela elegível.

#### Scenario: Admin altera uma abertura
- **WHEN** o admin salva uma agenda cuja próxima janela efetiva mudou
- **THEN** a próxima chamada agendada passa ao novo horário sem exigir deploy ou edição manual de cron

#### Scenario: Janelas em horários distintos
- **WHEN** mensalistas e avulsos têm aberturas em horários diferentes
- **THEN** cada janela é acionada em seu próprio horário e uma chamada antecipada não notifica os elegíveis da janela futura

#### Scenario: Última janela deixa de ser elegível
- **WHEN** nenhuma agenda ativa ou partida elegível tem uma abertura pendente
- **THEN** o Scheduler fica pausado até o app registrar uma nova janela elegível

#### Scenario: Scheduler temporariamente indisponível
- **WHEN** a agenda é salva e a sincronização externa falha
- **THEN** a API sinaliza a pendência e a repetição da sincronização aplica a agenda persistida mais recente

### Requirement: Nome da pelada
O card "Abertura automática" SHALL ter o campo "Nome da pelada" (até 120 caracteres), com o apoio "Se ficar vazio, usamos Pelada de <dia do jogo>." (protótipo C). O valor SHALL ser salvo como título da abertura e herdado pelas partidas criadas por ela. Sem título, o app SHALL exibir "Pelada de <dia da semana da partida>" calculado em America/Sao_Paulo, e nenhuma tela MUST NOT usar "Pelada de quinta" fixo.

#### Scenario: Nome personalizado
- **WHEN** o admin preenche "Pelada dos Amigos" e salva a configuração
- **THEN** a próxima partida aberta automaticamente se chama "Pelada dos Amigos" na home, na fila e na Central

#### Scenario: Nome padrão pelo dia
- **WHEN** o título está vazio e a partida é num sábado
- **THEN** home, fila e Central mostram "Pelada de sábado"

#### Scenario: Espaços viram vazio
- **WHEN** o admin salva o nome só com espaços
- **THEN** a abertura fica sem título e o app usa o nome padrão pelo dia

#### Scenario: Apoio mostra o dia configurado
- **WHEN** o dia da partida configurado é sábado e o campo está vazio
- **THEN** o texto de apoio diz "Se ficar vazio, usamos Pelada de sábado."
