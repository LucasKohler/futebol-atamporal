# Spec Delta

## MODIFIED Requirements

### Requirement: Reordenar fila
A tela "Reordenar fila" SHALL ser uma subpágina com selo "<n> na fila" no cabeçalho, caixa de instrução com ícone, título "Ordem atual da fila" com o nome da pelada à direita e uma lista com divisórias. Cada linha mostra posição ordinal em Barlow itálico, nome, vínculo e horário de entrada ("Avulso · entrou às 12:08") e botões de seta para subir e descer (alvo ≥ 44 px). As ações "Salvar ordem da fila" e "Adicionar convidado na fila" ficam fixas no rodapé.

#### Scenario: Salvar ordem
- **WHEN** o admin move o 3º para 1º e toca "Salvar ordem da fila"
- **THEN** o app envia os movimentos com a versão esperada e mostra a fila na nova ordem

#### Scenario: Conflito de versão
- **WHEN** a fila mudou no servidor desde que a tela foi aberta
- **THEN** o app avisa do conflito, recarrega a fila e não aplica a ordem antiga

#### Scenario: Seta desabilitada nas pontas
- **WHEN** o item é o primeiro da fila
- **THEN** o botão de subir fica desabilitado

#### Scenario: Movimento animado sem escala
- **WHEN** um item troca de posição
- **THEN** a linha desliza para a nova posição em até 200 ms sem escala; com menos movimento, troca direto

#### Scenario: Horário de entrada
- **WHEN** Bruno entrou na fila às 12:08 (no fuso do grupo)
- **THEN** a linha de Bruno mostra "Avulso · entrou às 12:08"

## ADDED Requirements

### Requirement: Horário de entrada na inscrição
O detalhe da partida SHALL devolver, para cada inscrição da lista e da fila, o instante em que o jogador entrou na situação atual (inscrição ou fila), em UTC. O campo é aditivo e MUST NOT mudar os campos existentes.

#### Scenario: Campo presente na fila
- **WHEN** um admin consulta o detalhe de uma partida com 2 jogadores na fila
- **THEN** cada item da fila traz o horário de entrada em UTC, além dos campos atuais

#### Scenario: Reentrada na fila
- **WHEN** um jogador sai da lista e entra de novo na fila
- **THEN** o horário de entrada é o da nova entrada, não o da primeira inscrição
