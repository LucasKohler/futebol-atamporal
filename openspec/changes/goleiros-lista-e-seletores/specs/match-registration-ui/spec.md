## ADDED Requirements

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

## MODIFIED Requirements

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
