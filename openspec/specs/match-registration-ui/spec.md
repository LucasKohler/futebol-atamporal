# match-registration-ui Specification

## Purpose

Define as telas de lista e fila da partida para o jogador (`04s`) e para o admin (`04a`, Reordenar fila), incluindo inscrição de exceção e convidado na fila.

## Requirements

### Requirement: Partida do jogador
A tela Partida SHALL mostrar "LISTA DA PARTIDA", o card da próxima pelada, "Atualizar lista", a fila de espera e, após os times serem confirmados (sorteados ou montados), os times da rodada e a tabela da pelada ao vivo. Quando os times já estiverem confirmados, a tela MUST NOT exibir novamente a lista geral expandida de confirmados do dia; antes da confirmação dos times, a lista de confirmados SHALL ser exibida normalmente.

#### Scenario: Elenco congelado
- **WHEN** a partida está em andamento
- **THEN** a tela mostra "Elenco fechado após o início. Não vai jogar? Avise o admin." e "Sair da lista" não é oferecido

#### Scenario: Fila vazia
- **WHEN** não há ninguém na fila
- **THEN** a seção "Fila de espera (0)" mostra o estado vazio "Fila vazia"

#### Scenario: Atualizar lista
- **WHEN** o jogador toca "Atualizar lista"
- **THEN** o ícone gira uma vez e a lista é recarregada da API

#### Scenario: Times já definidos ocultam lista geral redundante
- **WHEN** os times da rodada já estão confirmados e um jogador ou admin abre a tela da partida
- **THEN** são exibidos os times da rodada, a pelada ao vivo e a fila de espera, sem repetir a lista geral aberta de confirmados

#### Scenario: Antes dos times definidos a lista geral aparece normalmente
- **WHEN** a partida ainda não tem times confirmados
- **THEN** a lista geral de confirmados é exibida normalmente acima da fila de espera

### Requirement: Partida do admin
A tela de partida do admin SHALL mostrar a etapa ("ETAPA 1 DE 4 · LISTA E FILA"), contadores (Confirmados, Livres, Na fila), o primário "Sortear 3 cores", atalhos "Aberturas" e "Reordenar fila", busca, confirmados numerados com função e vínculo (ex.: "Linha 6 · Mensalista"), menu "⋯" por linha e a fila com posição ordinal.

#### Scenario: Sortear bloqueado com poucos jogadores
- **WHEN** há menos confirmados que o mínimo para sorteio
- **THEN** "Sortear 3 cores" fica desabilitado com o motivo visível

#### Scenario: Menu da linha
- **WHEN** o admin abre o menu "⋯" de um confirmado
- **THEN** vê ações de mover para a fila e remover, ambas com confirmação

### Requirement: Inscrever exceção
O admin SHALL poder inscrever um jogador fora da janela ("+ Inscrever exceção") escolhendo lista ou posição na fila e informando motivo.

#### Scenario: Exceção com lista cheia
- **WHEN** a lista está cheia e o admin inscreve um jogador na lista
- **THEN** o app pede quem será rebaixado para a fila antes de enviar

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

### Requirement: Horário de entrada na inscrição
O detalhe da partida SHALL devolver, para cada inscrição da lista e da fila, o instante em que o jogador entrou na situação atual (inscrição ou fila), em UTC. O campo é aditivo e MUST NOT mudar os campos existentes.

#### Scenario: Campo presente na fila
- **WHEN** um admin consulta o detalhe de uma partida com 2 jogadores na fila
- **THEN** cada item da fila traz o horário de entrada em UTC, além dos campos atuais

#### Scenario: Reentrada na fila
- **WHEN** um jogador sai da lista e entra de novo na fila
- **THEN** o horário de entrada é o da nova entrada, não o da primeira inscrição
