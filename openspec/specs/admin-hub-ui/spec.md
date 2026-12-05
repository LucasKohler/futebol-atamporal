# admin-hub-ui Specification

## Purpose

Define as telas de gestão do admin fora do dia de jogo: Central do admin (`08`), Elenco & notas (`09`) e Notificações (`14`).

## Requirements

### Requirement: Central do admin
A Central SHALL mostrar "CENTRAL DO ADMIN", o card da partida atual com status, o stepper de 4 etapas (Lista, Sorteio, Jogo, Súmula) marcando a atual, o primário da etapa (ex.: "Sortear times"), "Copiar resumo", "Editar partida", os indicadores (Vagas, Elenco ativo, Mensalidades do mês, Diária avulsa), o "Modo simulador" quando ativo e os "MÓDULOS DO GRUPO" com descrição.

#### Scenario: Primário segue a etapa
- **WHEN** a partida está sorteada
- **THEN** o stepper marca "Jogo" e o primário é o início da súmula

#### Scenario: Copiar resumo
- **WHEN** o admin toca "Copiar resumo"
- **THEN** o texto da lista no formato de WhatsApp vai para a área de transferência

### Requirement: Elenco & notas
A tela SHALL ter busca, filtros em chips (Todos, Goleiros aptos, Mensalistas, com contagem) e uma linha por jogador com celular, nota de linha, nota de goleiro ou "Sem gol", vínculo e "Editar" (apelido, notas e vínculo).

#### Scenario: Filtro de goleiros
- **WHEN** o admin escolhe "Goleiros aptos (3)"
- **THEN** só os 3 jogadores com nota de goleiro aparecem

#### Scenario: Busca sem resultado
- **WHEN** a busca não encontra ninguém
- **THEN** aparece o estado vazio com o termo buscado

### Requirement: Notificações do admin
A tela SHALL mostrar o alcance (membros ativos, com push, aparelhos, avisos em 30 dias, último envio), lembretes rápidos (presença e pagamento, com público e "Ver alcance"), comunicado personalizado (público, título até 120 e mensagem até 500 caracteres com contador, "Pré-visualizar alcance") e o histórico com origem (Automático/Manual) e entregas no app e no celular.

#### Scenario: Limite de caracteres
- **WHEN** o admin digita 121 caracteres no título
- **THEN** o contador fica em erro e o envio é bloqueado

#### Scenario: Pré-visualizar antes de enviar
- **WHEN** o admin toca "Pré-visualizar alcance"
- **THEN** o app mostra quantos recebem no app e no celular antes da confirmação de envio
