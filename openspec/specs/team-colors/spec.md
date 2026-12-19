# team-colors Specification

## Purpose

Fixa as três cores de time do grupo (Laranja, Vermelho e Verde) no domínio, nos dados históricos e na apresentação; cores de time são dado, nunca status.

## Requirements

### Requirement: Cores do sorteio
O sorteio de 3 times SHALL usar as cores "Laranja", "Vermelho" e "Verde", nessa ordem. "Preto" MUST NOT ser gerado em sorteios novos.

#### Scenario: Sorteio novo
- **WHEN** o admin sorteia 3 times
- **THEN** os times retornados pela API se chamam Laranja, Vermelho e Verde

### Requirement: Migração do histórico
A migração `RenameRedTeamToOrange`, anterior à volta do Vermelho como cor própria, SHALL converter toda ocorrência da cor "Vermelho" em "Laranja" em sorteios, times, jogos, súmulas e estatísticas persistidas, sem alterar placares, gols ou vencedores.

#### Scenario: Ranking de cores após migração
- **WHEN** existem rodadas antigas vencidas por "Vermelho" e a migração roda
- **THEN** o ranking de cores soma essas vitórias em "Laranja" e não existe linha "Vermelho"

#### Scenario: Migração idempotente
- **WHEN** a migração roda duas vezes
- **THEN** o resultado é igual ao de uma execução

### Requirement: Compatibilidade de leitura
A API SHALL responder sempre "Vermelho" como cor de um time salvo com o nome legado "Preto", sem exigir migração. Nenhuma requisição recebe cor por nome (jogos referenciam times por id).

#### Scenario: Linha legada não migrada
- **WHEN** um time está salvo com o nome "Preto"
- **THEN** o sorteio, a súmula e a temporada retornam a cor "Vermelho" para ele

### Requirement: Apresentação das cores
O app SHALL desenhar Laranja `#FF6A13` (texto `#FFA94D`), Vermelho `#DC2626` (texto `#F87171`) e Verde `#22C55E` (texto `#4ADE80`), sempre com o nome escrito ao lado. Sorteios antigos sem cor (Time A/B) SHALL usar estilo neutro com o nome original.

#### Scenario: Time Vermelho visível no fundo escuro
- **WHEN** o time Vermelho é exibido sobre `surface`
- **THEN** o marcador é vermelho e vem com o texto "Vermelho"

#### Scenario: Sorteio legado
- **WHEN** a rodada tem times "Time A" e "Time B" sem cor
- **THEN** os times aparecem com marcador neutro e o nome original
