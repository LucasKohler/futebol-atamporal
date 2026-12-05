# match-registration-ui Specification

## Purpose

Define as telas de lista e fila da partida para o jogador (`04s`) e para o admin (`04a`, Reordenar fila), incluindo inscrição de exceção e convidado na fila.

## Requirements

### Requirement: Partida do jogador
A tela Partida SHALL mostrar o cabeçalho "LISTA DA PARTIDA", o card da próxima pelada (título, data/hora/local, vagas e fila, selo de status), a ação "Atualizar lista", a lista de confirmados, a fila de espera e, após o sorteio, os times da rodada e a tabela da pelada ao vivo (Cor, J, V, VP, D, SG, G).

#### Scenario: Elenco congelado
- **WHEN** a partida está em andamento
- **THEN** a tela mostra "Elenco fechado após o início. Não vai jogar? Avise o admin." e "Sair da lista" não é oferecido

#### Scenario: Fila vazia
- **WHEN** não há ninguém na fila
- **THEN** a seção "Fila de espera (0)" mostra o estado vazio "Fila vazia"

#### Scenario: Atualizar lista
- **WHEN** o jogador toca "Atualizar lista"
- **THEN** o ícone gira uma vez e a lista é recarregada da API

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
A tela "Reordenar fila" SHALL listar a fila com posição, nome, vínculo e horário de entrada, permitir subir/descer cada item com botões de seta (alvo ≥ 44 px), salvar a ordem em uma ação e adicionar convidado na fila.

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
