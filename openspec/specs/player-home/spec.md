# player-home Specification

## Purpose

Define a Home do jogador: o Hero com identidade e estatísticas do mês e o card de próxima ação que muda conforme a etapa da semana (telas `03-P1` a `03-P4`).

## Requirements

### Requirement: Hero do jogador
A Home SHALL exibir o Hero com iniciais em círculo dourado, saudação por horário ("BOM DIA,", "BOA TARDE,", "BOA NOITE,"; "DIA DE JOGO," no dia da partida), nome em Barlow itálico, papel "Jogador · Linha" ou "Jogador · Goleiro", número da camisa como marca d'água e três estatísticas do mês no fuso do grupo.

#### Scenario: Estatísticas de jogador de linha
- **WHEN** um jogador de linha com 4 gols, 3 presenças em 4 rodadas e 8º na artilharia do mês abre a Home
- **THEN** o Hero mostra "4 · GOLS NO MÊS", "3/4 · PRESENÇAS" e "#8 · ARTILHARIA"

#### Scenario: Estatísticas de goleiro
- **WHEN** o jogador é goleiro
- **THEN** a primeira estatística é "DEFESAS" (pênaltis defendidos no mês) e a terceira é "MELHOR GOL." (prêmios de melhor goleiro no mês)

#### Scenario: Sem dados no mês
- **WHEN** o jogador não jogou no mês
- **THEN** as estatísticas mostram "0", "0/N" e "—" sem erro

### Requirement: Card de próxima ação por etapa
A Home SHALL mostrar um card principal conforme a etapa: inscrição aberta, dia de jogo, rodada fechada com diária pendente e diária atrasada. Cada card tem sobretítulo de estado, selo de contexto, título, linha de data/local, frase de status e no máximo um botão primário.

#### Scenario: Inscrição aberta e confirmado
- **WHEN** a lista está aberta e o jogador está confirmado
- **THEN** o card mostra "INSCRIÇÕES ABERTAS", as vagas e a fila (ex.: "18/18 vagas" e "2 na fila") com barra de ocupação, "Você está Confirmado", "Ver lista e fila" e "Sair da lista" como secundário

#### Scenario: Inscrição aberta e fora da lista
- **WHEN** a lista está aberta, há vaga e o jogador não está inscrito
- **THEN** o botão primário é "Confirmar presença"; sem vaga, é "Entrar na fila"

#### Scenario: Dia de jogo
- **WHEN** a partida está em andamento e o jogador foi sorteado
- **THEN** o card mostra "DIA DE JOGO · AO VIVO", "SEU TIME" com a cor do time, o placar do jogo atual e "Ver time e placar"

#### Scenario: Rodada fechada com diária pendente
- **WHEN** o admin concluiu o dia e o jogador tem diária pendente
- **THEN** o card mostra "PELADA ENCERRADA", selo "Pendente", "Diária de dd/mm · R$ 25,00", o prazo e o primário "Pagar R$ 25,00 com Pix"

#### Scenario: Diária atrasada com nova lista aberta
- **WHEN** a diária venceu e a lista da próxima semana já abriu
- **THEN** o card de diária "DIÁRIA EM ATRASO" com selo "Atrasada" vem primeiro com o único primário, e o card de inscrição mostra "Confirmar vaga" como secundário

### Requirement: Diária só após o jogo
A Home MUST NOT exibir ação de pagamento de diária antes de o admin concluir o dia; antes disso SHALL exibir o texto "Diárias só são lançadas após o jogo." no atalho de Pagamentos.

#### Scenario: Partida em andamento sem botão de pagar
- **WHEN** a partida está em andamento
- **THEN** não há botão "Pagar" na Home e o atalho diz que a diária abre após o fechamento

### Requirement: Confirmação de saída da lista
"Sair da lista" SHALL abrir diálogo "Sair da lista?" explicando que a vaga vai para o primeiro da fila, com "Confirmar saída" e "Manter minha vaga"; quando a saída gerar multa, o diálogo SHALL mostrar o valor antes de confirmar.

#### Scenario: Saída dentro do prazo
- **WHEN** o jogador confirma a saída antes do horário-limite
- **THEN** o diálogo diz "Cancelamentos dentro do prazo não geram multa." e a saída é registrada

#### Scenario: Saída com multa
- **WHEN** o jogador abre o diálogo após o horário-limite com multa de R$ 15,00 configurada
- **THEN** o diálogo mostra "Sair agora gera multa de R$ 15,00" antes do botão de confirmação

### Requirement: Feedback de inscrição e promoção
Ao confirmar presença ou entrar na fila, o botão SHALL trocar para o estado ativo e o selo de vagas/fila SHALL pulsar uma vez; quando o jogador for promovido da fila para a lista, o card SHALL ganhar brilho dourado transitório e o selo mudar de "Na fila" para "Confirmado".

#### Scenario: Promovido da fila
- **WHEN** o jogador está na fila, alguém sai e a Home recarrega o estado
- **THEN** o selo passa a "Confirmado" e o card exibe o brilho de promoção uma vez
