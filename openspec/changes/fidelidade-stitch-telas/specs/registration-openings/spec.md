# Spec Delta

## MODIFIED Requirements

### Requirement: Tela Aberturas da lista
A tela SHALL ser uma subpágina "ABERTURAS DA LISTA" (selo "Admin" no cabeçalho) com o card "Abertura automática" (selo clicável Ativa/Inativa, dia e horário de mensalistas, avulsos e partida, local, "PRÓXIMA ABERTURA", "Abrir agora") e o card "Vagas e cancelamento" (limite com o valor entre −/+, multa com selo clicável, horário-limite e valor, "Promoção automática" com selo clicável Ativo/Inativo). O único primário "Salvar configuração" SHALL ficar fixo no rodapé.

#### Scenario: Contador de vagas
- **WHEN** o admin toca "+" no limite de 14
- **THEN** o valor passa a 15 com pulso curto e só é persistido ao salvar

#### Scenario: Valor do limite visível
- **WHEN** a tela abre com limite 14
- **THEN** o número "14" aparece em Barlow dourado entre os botões − e +

#### Scenario: Selo clicável alterna estado
- **WHEN** o admin toca no selo "Ativa" de Abertura automática
- **THEN** o selo passa a "Inativa" com estilo neutro, expõe `aria-pressed="false"` e a mudança só é persistida ao salvar

#### Scenario: Multa sem valor configurado
- **WHEN** o grupo não tem valor de multa
- **THEN** o campo "Multa (R$)" fica vazio com placeholder e nunca mostra "undefined"
