# matchday-admin-ui Specification

## Purpose

Define as telas do admin no dia de jogo: Sorteio 3 cores (`15`), Súmula ao vivo (`16b`), Checagem do dia (`17`) e Fim e melhores (`18b`), pensadas para uso com uma mão na beira do campo.

## Requirements

### Requirement: Sorteio 3 cores
A tela de times SHALL permitir definir os 3 times (`"Time 1"`, `"Time 2"`, `"Time 3"`) por sorteio automático equilibrado ou montagem manual. No sorteio automático, as vagas de goleiro titular SHALL ser preenchidas exclusivamente por confirmados da lista de goleiros, sem puxar aptos da lista de linha; times sem goleiro confirmado exibem `"{cor} sem goleiro apto"`. O admin SHALL poder editar times, atribuir cores sem repetir, ver `"Equilíbrio da linha"`, `"Refazer"`, `"Copiar lista"` e confirmar ou iniciar a partida.

#### Scenario: Sorteio usa apenas confirmados da lista de goleiros
- **WHEN** uma partida tem 2 confirmados na lista de goleiros e 12 confirmados na lista de linha (incluindo jogadores com `CanPlayGoalkeeper = true`)
- **THEN** o sorteio aloca apenas os 2 confirmados da lista de goleiros no gol, deixa o 3º time sem goleiro e inclui o aviso `"{cor} sem goleiro apto"`, sem puxar aptos da lista de linha

#### Scenario: Excedente da lista de goleiros no sorteio
- **WHEN** uma partida tem 4 confirmados na lista de goleiros para 3 times
- **THEN** o sorteio escolhe 3 titulares de gol equilibrados pela nota de goleiro e aloca o 4º jogador na linha usando sua nota de linha

#### Scenario: Trocar dois jogadores
- **WHEN** o admin toca em um jogador do Time 1 e depois em um do Time 2 e confirma a troca
- **THEN** os dois trocam de time e as médias e a diferença são recalculadas

#### Scenario: Cancelar troca
- **WHEN** o admin seleciona um jogador e toca `"Cancelar"`
- **THEN** a seleção é desfeita sem troca

#### Scenario: Revelação em cascata
- **WHEN** o sorteio retorna
- **THEN** os três times entram com 0, 40 e 80 ms de atraso, terminando em até 280 ms

#### Scenario: Montagem manual de times sem sortear
- **WHEN** o admin escolhe `"Montar times manualmente"`, distribui os confirmados entre Time 1, Time 2 e Time 3 e salva
- **THEN** a escalação manual é criada sem sorteio automático, exibe as métricas de equilíbrio e pode ser confirmada

#### Scenario: Atribuir cores aos times no gramado
- **WHEN** os times Time 1, Time 2 e Time 3 estão definidos e o admin atribui Vermelho, Verde e Laranja respectivamente
- **THEN** cada time exibe sua cor na escalação, no resumo do WhatsApp e na súmula; atribuir a mesma cor a dois times é recusado

#### Scenario: Mover jogador na edição manual
- **WHEN** o admin move um jogador do Time 1 para o Time 2 antes do início da partida
- **THEN** a composição dos times é atualizada e as métricas de equilíbrio são recalculadas

### Requirement: Súmula ao vivo
A súmula SHALL mostrar as abas "Ao vivo", "Checagem (n)" e "Fim", o time que está fora, o placar dos dois times em Barlow 47 px com o último autor, um botão por jogador com alvo de 56 px ("TOQUE EM QUEM MARCOU"), "+ Gol contra" por time, "Desfazer · <autor>" sempre visível e o primário "Finalizar Partida #n e preparar #n+1" no fluxo normal ao fim da página (sem `position: sticky`).

#### Scenario: Gol tocando no jogador
- **WHEN** o admin toca em "João" no Verde
- **THEN** o gol é enviado na hora, o placar do Verde sobe com efeito de placar eletrônico e o card de João pisca na cor do time

#### Scenario: Desfazer gol
- **WHEN** o admin toca "Desfazer · João"
- **THEN** o gol é removido, o dígito desce no sentido inverso e aparece o toast "Gol desfeito"

#### Scenario: Falha de rede ao lançar gol
- **WHEN** o envio do gol falha
- **THEN** o placar volta ao valor anterior e um toast de erro oferece tentar de novo

#### Scenario: Botão finalizar não fica preso sobre os jogadores
- **WHEN** o admin rola a súmula ao vivo com os cards de jogadores visíveis
- **THEN** o botão "Finalizar Partida #n e preparar #n+1" permanece no fim da página no fluxo normal do documento, sem cobrir nenhum card

### Requirement: Empate e pênaltis
Com empate ao finalizar, a súmula SHALL expandir "EMPATE · DISPUTA DE PÊNALTIS" abaixo do placar, com contadores por time e o bloco "Goleiro defendeu pênalti?". Cada linha de goleiro SHALL exibir o nome do jogador e apenas a bolinha da cor do time (com nome da cor em `sr-only`, sem pílula escrita), mantendo nome e controles `- 0 +` alinhados sem quebra de linha mesmo com apelidos longos.

#### Scenario: Painel de pênaltis
- **WHEN** o jogo está empatado e o admin toca "Finalizar"
- **THEN** o painel de pênaltis aparece em até 200 ms e a partida só finaliza com vencedor nos pênaltis

#### Scenario: Apelido longo em defesa de pênalti
- **WHEN** o goleiro tem um apelido longo (ex.: "LABUBÔNICO") no bloco "Goleiro defendeu pênalti?"
- **THEN** a linha exibe apenas a bolinha da cor ao lado do nome e mantém os controles `- 0 +` na mesma linha sem quebrar layout

### Requirement: Checagem do dia
A tela SHALL listar a tabela do dia (Time/Cor, J, V, VP, D, SG, G), cada partida com placar, vencedor (incluindo `"pênaltis"`), autores dos gols e `"Editar"`, além de `"+ Adicionar partida esquecida"` e `"Ir para Fim & melhores"`. Ao editar ou adicionar partida, o campo **Autor do gol** SHALL usar o seletor customizado em folha inferior agrupado por time conforme a Tela 1 de `prototipos/seletores/board-seletores.html`.

#### Scenario: Editar partida
- **WHEN** o admin edita o placar da Partida #1
- **THEN** a tabela do dia é recalculada

#### Scenario: Selecionar autor do gol no editor de partida
- **WHEN** o admin abre o seletor de Autor do gol ao editar uma partida
- **THEN** a folha inferior `"AUTOR DO GOL"` exibe busca, grupos por time (`TIME 1`, `TIME 2`, etc.), avatar/iniciais e bolinha da cor do time (sem `"(Verde)"`), destacando a opção selecionada em dourado

### Requirement: Fim e melhores
A tela SHALL mostrar a tabela final, conferência de presença (`"Veio"`/`"Gol"`), seleção de **Melhores da partida** (até 3) e **Melhores goleiros** (até 2) usando o seletor multi-select em folha inferior conforme as Telas 2 e 3 de `prototipos/seletores/board-seletores.html`, observações para admins, resumo de diárias e `"Concluir dia e lançar diárias"`. O fechamento SHALL suportar zero, um ou múltiplos vencedores por categoria.

#### Scenario: Confirmação de conclusão
- **WHEN** o admin toca `"Concluir dia e lançar diárias"`
- **THEN** o diálogo `"Concluir a pelada?"` informa quantas diárias serão lançadas, o valor e o vencimento

#### Scenario: Conclusão celebrada
- **WHEN** o admin confirma
- **THEN** a rodada é fechada, as diárias são lançadas e aparece o selo `"Rodada concluída · n diárias lançadas"` com a celebração de 480 ms

#### Scenario: Mensalistas não pagam diária
- **WHEN** a presença tem 7 avulsos e 5 mensalistas ativos
- **THEN** o resumo diz que 7 avulsos receberão diária e mensalistas ativos não pagam

#### Scenario: Selecionar múltiplos melhores da partida e melhores goleiros
- **WHEN** o admin seleciona até 3 jogadores em `"Melhores da partida"` e até 2 goleiros em `"Melhores goleiros"`, confirma em `"Confirmar (n)"` e conclui o dia
- **THEN** os campos exibem chips removíveis com avatar e bolinha da cor, o limite máximo impede seleções excedentes, e a rodada registra todos os premiados nos rankings

#### Scenario: Concluir dia sem prêmio selecionado
- **WHEN** o admin não seleciona nenhum jogador em `"Melhores da partida"` ou `"Melhores goleiros"`
- **THEN** a conclusão do dia é permitida normalmente e a categoria fica registrada sem prêmio
