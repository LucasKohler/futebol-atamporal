# rankings-ui Specification

## Purpose

Define a tela Rankings em quatro abas (Artilharia, Cores e rodadas, Prêmios, Histórico) com filtros por mês e ano, pódio e regras de empate (telas `05`, `05b`, `21`, `22`, `23`).

## Requirements

### Requirement: Abas e filtros
Rankings SHALL ter as abas Artilharia, Cores e rodadas, Prêmios e Histórico, e filtros em chips de Mês (meses com dados) e Ano (anos com dados). A aba e o filtro escolhidos SHALL ficar na URL.

#### Scenario: Link direto
- **WHEN** o usuário abre `/rankings?aba=premios&mes=2026-11`
- **THEN** a aba Prêmios abre filtrada em novembro de 2026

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
Os três primeiros SHALL aparecer em pódio com ouro, prata e bronze; o líder SHALL ter faixa dourada à esquerda e fundo com degradê suave. O pódio entra em cascata de 40 ms só na primeira exibição da aba.

#### Scenario: Troca de filtro sem animação
- **WHEN** o usuário troca o mês
- **THEN** o pódio e os números atualizam sem cascata nem contagem

### Requirement: Cores e rodadas
A aba SHALL mostrar "CORES EM <MÊS>" com percentual de aproveitamento e vitórias por cor, e a lista das últimas rodadas com data, "Campeão do dia" e selo "Fechada".

#### Scenario: Sem rodadas no período
- **WHEN** o filtro não tem rodadas
- **THEN** a aba mostra estado vazio com ícone e texto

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
