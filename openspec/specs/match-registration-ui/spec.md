# match-registration-ui Specification

## Purpose

Define as telas de lista e fila da partida para o jogador (`04s`) e para o admin (`04a`, Reordenar fila), incluindo inscrição de exceção e convidado na fila.

## Requirements

### Requirement: Partida do jogador
A tela Partida SHALL mostrar "LISTA DA PARTIDA", o card da próxima pelada, "Atualizar lista", a fila de espera e, após os times serem confirmados (sorteados ou montados), a pelada ao vivo com a tabela do dia e os times da rodada, nesta ordem. Quando os times já estiverem confirmados, a tela MUST NOT exibir novamente a lista geral expandida de confirmados do dia; antes da confirmação dos times, a lista de confirmados SHALL ser exibida normalmente.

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
A tela de partida do admin SHALL seguir fielmente `prototipos/novas/04a-G-partida-admin-lista-goleiros.html`, exibindo `"ETAPA 1 DE 4 · LISTA E FILA"`, contadores reais da partida (`Confirmados`, `Livres`, `Na fila`), `"Sortear 3 cores"`, `"Aberturas"`, `"Reordenar fila"` e abas `"Linha <c>/<lim> · fila <f>"` e `"Goleiros <c>/<lim> · fila <f>"`. A aba `Goleiros` SHALL listar confirmados, fila de goleiros, aviso quando faltarem goleiros para 3 times e `"Inscrever goleiro"` filtrado a aptos.

#### Scenario: Contadores reais no topo da tela do admin
- **WHEN** a partida tem 12 jogadores de linha confirmados (de 14), 2 na fila de linha, 2 goleiros confirmados (de 3) e 1 na fila de goleiros
- **THEN** os contadores do topo refletem os totais reais da partida (14 confirmados, 3 livres, 3 na fila) de forma consistente com as duas abas

#### Scenario: Aba Goleiros com menos de 3 goleiros confirmados
- **WHEN** o admin abre a aba `Goleiros` com 2 goleiros confirmados
- **THEN** a tela mostra o aviso âmbar indicando quantos goleiros faltam para os 3 times, a lista de goleiros confirmados, a fila de goleiros e o botão `"Inscrever goleiro"` restrito a jogadores aptos

#### Scenario: Sortear bloqueado com poucos jogadores
- **WHEN** há menos confirmados que o mínimo para sorteio
- **THEN** `"Sortear 3 cores"` fica desabilitado com o motivo visível

#### Scenario: Menu da linha
- **WHEN** o admin abre o menu `"⋯"` de um confirmado (linha ou goleiro)
- **THEN** vê ações de mover para a fila da mesma lista e remover, ambas com confirmação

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

### Requirement: Lista e fila de goleiros separadas na partida do jogador
A tela Partida do jogador SHALL exibir a seção `LISTA DE GOLEIROS` separada da seção `LISTA DE LINHA`, seguindo fielmente `prototipos/novas/04s-G-partida-jogador-lista-goleiros.html` e `prototipos/novas/04s-H-jogador-sem-aptidao-gol.html`. A lista de goleiros SHALL abrir junto com a lista de linha e obedecer à mesma janela de mensalistas antes de avulsos.

#### Scenario: Jogador apto para o gol vê ações exclusivas por lista
- **WHEN** um jogador marcado como apto para o gol (`CanPlayGoalkeeper = true`) está na lista de linha e abre a tela Partida
- **THEN** vê o status `"Você está na lista de linha · <vínculo>"`, o CTA `"Entrar na lista de goleiros"`, o botão secundário `"Sair da lista"`, o aviso `"Você é apto para o gol: fica em uma lista por vez."` e, abaixo da lista de linha, o card `LISTA DE GOLEIROS` com `Goleiros confirmados (n)` e `Fila de goleiros (n)`

#### Scenario: Jogador sem aptidão para o gol vê botão bloqueado e explicação
- **WHEN** um jogador com `CanPlayGoalkeeper = false` abre a tela Partida
- **THEN** o card `LISTA DE GOLEIROS` exibe o botão `"Entrar na lista de goleiros"` bloqueado com cadeado e o aviso âmbar `"Você não está marcado como apto para o gol. Só o admin muda isso em Elenco & Notas. Fale com ele se quiser jogar no gol."`

#### Scenario: Jogador com função principal Goleiro pode escolher a lista de linha
- **WHEN** um jogador com `PrimaryRole = Goalkeeper` (e `CanPlayGoalkeeper = true`) está fora das listas e escolhe entrar na lista de linha
- **THEN** a inscrição é aceita na lista de linha normalmente, mantendo a regra de uma lista por vez

#### Scenario: Uma lista por vez é imposta pelo servidor
- **WHEN** um jogador já confirmado ou na fila de uma lista tenta entrar na outra lista sem sair antes (ou sem troca explícita)
- **THEN** a API recusa a duplicidade mantendo o jogador em apenas uma lista por partida

#### Scenario: Janela de mensalistas vale também para a lista de goleiros
- **WHEN** a partida está na janela exclusiva de mensalistas e um jogador avulso apto para o gol tenta entrar na lista de goleiros
- **THEN** a entrada é bloqueada até o horário de abertura de avulsos, com o mesmo comportamento da lista de linha

### Requirement: Limites configuráveis de linha e goleiros
A partida e a configuração padrão do grupo SHALL permitir que admins definam separadamente `PlayerLimit` (padrão `21`) e `GoalkeeperLimit` (padrão `4`). As vagas de goleiro SHALL ser contabilizadas além das vagas de linha e ter sua própria fila numerada de 1 a N, promovida apenas para vagas de goleiro.

#### Scenario: Nova partida usa padrão 21 de linha e 4 de goleiros
- **WHEN** um admin cria uma partida sem sobrescrever os limites padrão do grupo
- **THEN** a partida é criada com `PlayerLimit = 21` e `GoalkeeperLimit = 4`

#### Scenario: Lista de goleiros cheia cria fila própria
- **WHEN** a partida tem 4 goleiros confirmados e um 5º jogador apto entra na lista de goleiros
- **THEN** o 5º jogador entra na `Fila de goleiros` na posição 1, sem afetar as vagas nem a fila da lista de linha

#### Scenario: Saída de goleiro promove apenas da fila de goleiros
- **WHEN** um goleiro confirmado sai da partida e há jogadores na fila de linha e na fila de goleiros
- **THEN** apenas o 1º da `Fila de goleiros` é promovido para goleiro confirmado, mantendo a fila de linha inalterada
