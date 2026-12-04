## Purpose

Fixa as três cores de time do grupo (Laranja, Preto e Verde) no domínio, nos dados históricos e na apresentação; cores de time são dado, nunca status.

## ADDED Requirements

### Requirement: Cores do sorteio
O sorteio de 3 times SHALL usar as cores "Laranja", "Preto" e "Verde", nessa ordem. "Vermelho" MUST NOT ser gerado em sorteios novos.

#### Scenario: Sorteio novo
- **WHEN** o admin sorteia 3 times
- **THEN** os times retornados pela API se chamam Laranja, Preto e Verde

### Requirement: Migração do histórico
Uma migração SHALL converter toda ocorrência da cor "Vermelho" em "Laranja" em sorteios, times, jogos, súmulas e estatísticas persistidas, sem alterar placares, gols ou vencedores.

#### Scenario: Ranking de cores após migração
- **WHEN** existem rodadas antigas vencidas por "Vermelho" e a migração roda
- **THEN** o ranking de cores soma essas vitórias em "Laranja" e não existe linha "Vermelho"

#### Scenario: Migração idempotente
- **WHEN** a migração roda duas vezes
- **THEN** o resultado é igual ao de uma execução

### Requirement: Compatibilidade de entrada
A API SHALL aceitar "Vermelho" em requisições durante a transição, tratando-o como "Laranja", e SHALL responder sempre "Laranja".

#### Scenario: Cliente antigo envia Vermelho
- **WHEN** uma requisição de edição de jogo usa a cor "Vermelho"
- **THEN** o jogo é salvo com "Laranja"

### Requirement: Apresentação das cores
O app SHALL desenhar Laranja `#FF6A13` (texto `#FFA94D`), Preto `#0A0A0A` como círculo com contorno claro e Verde `#22C55E` (texto `#4ADE80`), sempre com o nome escrito ao lado. Sorteios antigos sem cor (Time A/B) SHALL usar estilo neutro com o nome original.

#### Scenario: Time Preto visível no fundo escuro
- **WHEN** o time Preto é exibido sobre `surface`
- **THEN** o marcador tem contorno claro visível e o texto "Preto"

#### Scenario: Sorteio legado
- **WHEN** a rodada tem times "Time A" e "Time B" sem cor
- **THEN** os times aparecem com marcador neutro e o nome original
