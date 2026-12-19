# matchday-admin-ui Specification

## Purpose

Define as telas do admin no dia de jogo: Sorteio 3 cores (`15`), Súmula ao vivo (`16b`), Checagem do dia (`17`) e Fim e melhores (`18b`), pensadas para uso com uma mão na beira do campo.

## Requirements

### Requirement: Sorteio 3 cores
A tela SHALL mostrar "ETAPA 2 DE 4 · SORTEIO", o total de confirmados, o card "Equilíbrio da linha" (média por time e diferença), os 3 times com goleiro primeiro e nota de cada jogador, troca de jogadores tocando em dois nomes, "Refazer", "Copiar lista", a semente do sorteio para auditoria e o primário "Iniciar partida".

#### Scenario: Trocar dois jogadores
- **WHEN** o admin toca em um jogador do Laranja e depois em um do Verde
- **THEN** os dois trocam de time e as médias e a diferença são recalculadas

#### Scenario: Cancelar troca
- **WHEN** o admin seleciona um jogador e toca "Cancelar"
- **THEN** a seleção é desfeita sem troca

#### Scenario: Revelação em cascata
- **WHEN** o sorteio retorna
- **THEN** Laranja, Vermelho e Verde entram com 0, 40 e 80 ms de atraso, terminando em até 280 ms

### Requirement: Súmula ao vivo
A súmula SHALL mostrar as abas "Ao vivo", "Checagem (n)" e "Fim", o time que está fora, o placar dos dois times em Barlow 47 px com o último autor, um botão por jogador com alvo de 56 px ("TOQUE EM QUEM MARCOU"), "+ Gol contra" por time, "Desfazer · <autor>" sempre visível e o primário "Finalizar Partida #n e preparar #n+1".

#### Scenario: Gol tocando no jogador
- **WHEN** o admin toca em "João" no Verde
- **THEN** o gol é enviado na hora, o placar do Verde sobe com efeito de placar eletrônico e o card de João pisca na cor do time

#### Scenario: Desfazer gol
- **WHEN** o admin toca "Desfazer · João"
- **THEN** o gol é removido, o dígito desce no sentido inverso e aparece o toast "Gol desfeito"

#### Scenario: Falha de rede ao lançar gol
- **WHEN** o envio do gol falha
- **THEN** o placar volta ao valor anterior e um toast de erro oferece tentar de novo

### Requirement: Empate e pênaltis
Com empate ao finalizar, a súmula SHALL expandir o painel "EMPATE · DISPUTA DE PÊNALTIS" abaixo do placar, com contadores por time e "Goleiro defendeu pênalti?" com contador de defesas por goleiro.

#### Scenario: Painel de pênaltis
- **WHEN** o jogo está empatado e o admin toca "Finalizar"
- **THEN** o painel de pênaltis aparece em até 200 ms e a partida só finaliza com vencedor nos pênaltis

### Requirement: Checagem do dia
A tela SHALL listar a tabela do dia (Cor, J, V, VP, D, SG, G) e cada partida com placar, vencedor (incluindo "pênaltis"), autores dos gols e "Editar", além de "+ Adicionar partida esquecida" e o primário "Ir para Fim & melhores".

#### Scenario: Editar partida
- **WHEN** o admin edita o placar da Partida #1
- **THEN** a tabela do dia é recalculada

### Requirement: Fim e melhores
A tela SHALL mostrar a tabela final, a conferência de presença (presentes, goleiros, "Veio"/"Gol" por jogador), seleção de "Melhor Jogador da Pelada" e "Melhor Goleiro da Pelada" (com opção "Sem prêmio" e resumo de gols/vitórias), observações só para admins, o resumo "Lançamento de diárias ao concluir" e o primário "Concluir dia e lançar diárias".

#### Scenario: Confirmação de conclusão
- **WHEN** o admin toca "Concluir dia e lançar diárias"
- **THEN** o diálogo "Concluir a pelada?" informa quantas diárias serão lançadas, o valor e o vencimento

#### Scenario: Conclusão celebrada
- **WHEN** o admin confirma
- **THEN** a rodada é fechada, as diárias são lançadas e aparece o selo "Rodada concluída · n diárias lançadas" com a celebração de 480 ms

#### Scenario: Mensalistas não pagam diária
- **WHEN** a presença tem 7 avulsos e 5 mensalistas ativos
- **THEN** o resumo diz que 7 avulsos receberão diária e mensalistas ativos não pagam
