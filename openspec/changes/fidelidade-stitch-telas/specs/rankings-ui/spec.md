# Spec Delta

## MODIFIED Requirements

### Requirement: Abas e filtros
Rankings SHALL ter as abas Artilharia, Cores e rodadas, Prêmios e Histórico, exibidas como chips que quebram linha (todas visíveis em 375 px, sem rolagem horizontal). As abas Artilharia, Cores e rodadas e Prêmios SHALL mostrar acima das abas os filtros Mês (meses com dados) e Ano (anos com dados) como dois `select` lado a lado, com rótulos "Mês" e "Ano". A aba Histórico MUST NOT mostrar filtros. A aba e o filtro escolhidos SHALL ficar na URL.

#### Scenario: Link direto
- **WHEN** o usuário abre `/rankings?aba=premios&mes=2026-11`
- **THEN** a aba Prêmios abre filtrada em novembro de 2026

#### Scenario: Todas as abas visíveis
- **WHEN** Rankings é exibido em 375 px
- **THEN** os 4 chips de aba aparecem inteiros, em até duas linhas, e "Histórico" não fica cortado

#### Scenario: Filtros em select
- **WHEN** a aba Artilharia é exibida
- **THEN** "Mês" e "Ano" aparecem como dois `select` lado a lado, com a aparência do tema

#### Scenario: Histórico sem filtro
- **WHEN** o usuário troca para a aba Histórico
- **THEN** os `select` de Mês e Ano não são exibidos

### Requirement: Cores e rodadas
A aba SHALL mostrar "CORES EM <MÊS>" com uma linha por cor, com borda na cor do time, ponto da cor, nome e "<percentual>% · <n> vitórias" à direita, sem barra de progresso. Também SHALL mostrar a lista das últimas rodadas com data, "Campeão do dia" e selo "Fechada".

#### Scenario: Sem rodadas no período
- **WHEN** o filtro não tem rodadas
- **THEN** a aba mostra estado vazio com ícone e texto

#### Scenario: Linha da cor com borda do time
- **WHEN** Laranja tem 62% e 14 vitórias
- **THEN** a linha do Laranja tem borda laranja e mostra "62% · 14 vitórias", sem barra de progresso
