# cancellation-fine Specification

## Purpose

Desestimula desistências de última hora: quem sai da lista confirmada depois do horário-limite do dia do jogo recebe uma multa cobrada pelo mesmo fluxo de Pix das diárias.

## Requirements

### Requirement: Configuração da multa
O grupo SHALL configurar a multa com: ativa/inativa, horário-limite sem multa no dia da partida (fuso do grupo) e valor em reais (≥ 0, duas casas).

#### Scenario: Valor inválido
- **WHEN** o admin salva multa de R$ -5,00
- **THEN** a API recusa com erro de validação

### Requirement: Multa ao sair após o horário-limite
Quando um jogador confirmado sai da lista por conta própria no dia da partida, depois do horário-limite, com a multa ativa, o sistema SHALL lançar uma cobrança de multa pendente com o valor vigente e vencimento às 23:59 do mesmo dia. Mensalistas também são multados.

#### Scenario: Saída depois do limite
- **WHEN** o limite é 17:00, a multa é R$ 15,00 e o jogador confirmado sai às 17:30 do dia da partida
- **THEN** existe uma multa pendente de R$ 15,00 para ele vencendo às 23:59

#### Scenario: Saída antes do limite
- **WHEN** o jogador sai às 16:59 do dia da partida
- **THEN** nenhuma multa é lançada

#### Scenario: Saída em outro dia
- **WHEN** o jogador sai na véspera da partida
- **THEN** nenhuma multa é lançada

### Requirement: Casos sem multa
O sistema MUST NOT lançar multa quando: o jogador estava só na fila, o admin removeu ou moveu o jogador, a partida foi cancelada, ou a multa está inativa.

#### Scenario: Saída da fila
- **WHEN** um jogador da fila sai após o horário-limite
- **THEN** nenhuma multa é lançada

#### Scenario: Remoção pelo admin
- **WHEN** o admin remove um confirmado após o horário-limite
- **THEN** nenhuma multa é lançada

### Requirement: Aviso antes de sair
A API SHALL informar no estado da partida se uma saída naquele momento gera multa e o valor, para que o app mostre isso antes da confirmação.

#### Scenario: Prévia de multa
- **WHEN** o jogador confirmado consulta a partida às 17:10 com limite 17:00
- **THEN** a resposta indica `leaveFine` com o valor R$ 15,00

### Requirement: Pagamento e dispensa da multa
A multa SHALL aparecer em Pagamentos do jogador e no financeiro do admin, ser pagável por Pix como as diárias e poder ser dispensada pelo admin com motivo auditado.

#### Scenario: Pagar multa com Pix
- **WHEN** o jogador gera o Pix da multa e o pagamento é aprovado
- **THEN** a multa passa a "Paga" e some dos pendentes

#### Scenario: Dispensar multa
- **WHEN** o admin dispensa a multa informando o motivo
- **THEN** a multa passa a "Dispensada", não cobra mais e o motivo fica na auditoria
