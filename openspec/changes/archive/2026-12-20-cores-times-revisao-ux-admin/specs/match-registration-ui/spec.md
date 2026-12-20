# Spec Delta: match-registration-ui

## MODIFIED Requirements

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
