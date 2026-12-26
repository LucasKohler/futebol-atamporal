# rankings-ui Specification

## Purpose

Define a tela Rankings em quatro abas (Artilharia, Cores e rodadas, Prêmios, Histórico) com filtros por mês e ano, pódio e regras de empate (telas `05`, `05b`, `21`, `22`, `23`).

## Requirements

### Requirement: Abas e filtros
Rankings SHALL ter as abas Artilharia, Cores, Prêmios e Histórico num trilho segmentado (todas visíveis em 375 px). As abas Artilharia, Cores e Prêmios SHALL mostrar, na linha do título, os filtros Mês (meses com dados) e Ano (anos com dados) como dois `select` lado a lado, com rótulos "Mês" e "Ano". A aba Histórico MUST NOT mostrar filtros. A aba e o filtro escolhidos SHALL ficar na URL.

#### Scenario: Link direto
- **WHEN** o usuário abre `/rankings?aba=premios&mes=2026-11`
- **THEN** a aba Prêmios abre filtrada em novembro de 2026

#### Scenario: Todas as abas visíveis
- **WHEN** Rankings é exibido em 375 px
- **THEN** as 4 abas aparecem inteiras, numa linha só, e "Histórico" não fica cortado

#### Scenario: Filtros em select
- **WHEN** a aba Artilharia é exibida
- **THEN** "Mês" e "Ano" aparecem como dois `select` lado a lado, com a aparência do tema

#### Scenario: Histórico sem filtro
- **WHEN** o usuário troca para a aba Histórico
- **THEN** os `select` de Mês e Ano não são exibidos

### Requirement: Artilharia com empates
A aba Artilharia SHALL mostrar o título "ARTILHEIRO DE <MÊS>", a frase de liderança, o ranking do mês e o do ano. Jogadores empatados SHALL compartilhar a posição e a seguinte pula as posições ocupadas. Gol contra não conta.

#### Scenario: Liderança dividida
- **WHEN** Administrador e Fábio têm 3 gols e Henrique 2
- **THEN** ambos aparecem como "1º", Henrique como "3º" e a frase diz "Administrador e Fábio dividem a liderança · 3 gols"

#### Scenario: Líder isolado
- **WHEN** o Administrador tem 4 gols e o segundo tem 3
- **THEN** a frase diz "Administrador lidera isolado · 4 gols"

#### Scenario: Jogador logado destacado
- **WHEN** o jogador logado aparece no ranking
- **THEN** a linha dele tem o selo "Você"

### Requirement: Pódio
No ranking do mês, com 3 ou mais jogadores, os três primeiros SHALL aparecer em pódio com ouro, prata e bronze, com o líder no centro e maior; os demais SHALL aparecer em linhas com barra proporcional ao líder. Sem pódio, a linha do líder SHALL ter faixa dourada à esquerda. O pódio entra em cascata de 40 ms só na primeira exibição da aba.

#### Scenario: Troca de filtro sem animação
- **WHEN** o usuário troca o mês
- **THEN** o pódio e os números atualizam sem cascata nem contagem

### Requirement: Cores e rodadas
A aba SHALL mostrar "CORES EM <MÊS>" com uma linha por cor, da maior para a menor: ponto da cor, nome, "<n> vitórias", "<percentual>%" à direita e uma barra de proporção na cor do time. Também SHALL mostrar a lista das últimas rodadas com data, "Campeão do dia" e selo "Fechada".

#### Scenario: Sem rodadas no período
- **WHEN** o filtro não tem rodadas
- **THEN** a aba mostra estado vazio com ícone e texto

#### Scenario: Linha da cor com barra do time
- **WHEN** Laranja tem 62% e 14 vitórias
- **THEN** a linha do Laranja mostra "14 vitórias", "62%" e a barra laranja em 62%

### Requirement: Prêmios
A aba SHALL mostrar "CRAQUES DE <MÊS>" (melhor jogador da pelada, contagem por jogador) e "Melhor Goleiro do mês", com as mesmas regras de empate.

#### Scenario: Empate em prêmios
- **WHEN** dois jogadores têm 2 prêmios de melhor jogador
- **THEN** ambos aparecem como "1º"

### Requirement: Histórico geral
A aba SHALL mostrar totais gerais (rodadas, gols, atletas) e a tabela "GERAL · HISTÓRICO" (Jogador, Jogos, Vit., Gols), ordenada por vitórias, com a primeira coluna fixa ao rolar.

#### Scenario: Totais gerais
- **WHEN** o grupo tem 48 rodadas fechadas e 312 gols
- **THEN** os cards mostram "48 RODADAS" e "312 GOLS"

### Requirement: Rodapé de regras
Rankings SHALL exibir o rodapé "Fuso <fuso do grupo> · Gol contra não conta · Empate divide a liderança."

#### Scenario: Fuso exibido
- **WHEN** o grupo usa `America/Sao_Paulo`
- **THEN** o rodapé mostra "Fuso America/Sao_Paulo"
