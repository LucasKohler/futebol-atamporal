# Spec Delta

## MODIFIED Requirements

### Requirement: Aviso automático de lista liberada
Quando a janela de uma partida criada pela agenda abrir, o sistema SHALL enviar uma única vez o aviso "Lista da pelada liberada" aos membros elegíveis daquela janela. Em produção, o aviso no app SHALL ficar persistido durante a chamada do agendador, inclusive quando a API parte de escala zero.

#### Scenario: Aviso enviado uma vez
- **WHEN** a janela dos mensalistas abre e o verificador roda duas vezes
- **THEN** cada mensalista recebe um único aviso

#### Scenario: Falha de persistência durante uma abertura
- **WHEN** o ciclo agendado falha ao persistir um aviso
- **THEN** a chamada retorna falha e uma nova tentativa ainda consegue gravar o aviso uma única vez

## ADDED Requirements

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
