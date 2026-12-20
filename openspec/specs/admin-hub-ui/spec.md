# admin-hub-ui Specification

## Purpose

Define as telas de gestão do admin fora do dia de jogo: Central do admin (`08`), Elenco & notas (`09`) e Notificações (`14`).

## Requirements

### Requirement: Central do admin
A Central SHALL mostrar "CENTRAL DO ADMIN", o card da partida com status e stepper de 4 etapas (Lista, Times, Jogo, Súmula), "Copiar resumo", "Editar partida", módulos agrupados e indicadores (Vagas, Elenco ativo, Mensalidades do mês, Diária avulsa com modo simulador), priorizando a operação da rodada no topo. Após os times definidos, o CTA dourado MUST destacar **"Súmula ao vivo"** junto de **"Editar times"** em destaque, substituindo "Sortear times".

#### Scenario: Primário segue a etapa
- **WHEN** a partida tem confirmados suficientes e ainda não tem times confirmados
- **THEN** o stepper marca a etapa atual e o primário leva à montagem/sorteio de times

#### Scenario: Times definidos destacam Súmula ao vivo e Editar times
- **WHEN** os times da rodada já estão definidos/confirmados e o admin abre a Central
- **THEN** o CTA principal dourado abre "Súmula ao vivo" (`/admin/registro`) e "Editar times" (`/admin/sorteio`) aparece em destaque logo junto, sem exibir "Sortear times" como CTA principal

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

### Requirement: Módulos do grupo como navegação
A Central SHALL listar os módulos em linhas de largura total agrupadas diretamente sob `RODADA SEMANAL`, `PESSOAS`, `FINANCEIRO` e `GRUPO`, sem exibir o cabeçalho redundante `"MÓDULOS DO GRUPO"`. Cada linha SHALL mostrar ícone, título, descrição, chevron e selo de pendências quando houver, sendo a única navegação entre módulos do admin.

#### Scenario: Linhas agrupadas
- **WHEN** o admin abre a Central em 375 px
- **THEN** os módulos aparecem em linhas sob os quatro grupos, na ordem do catálogo, sem chips e sem o cabeçalho "MÓDULOS DO GRUPO"

#### Scenario: Pendências na linha
- **WHEN** há 3 vínculos Pix pendentes
- **THEN** a linha do Financeiro mostra o selo "3 pendentes"

#### Scenario: Linha abre o módulo
- **WHEN** o admin toca na linha "Elenco & Notas"
- **THEN** o app abre `/admin/elenco`

### Requirement: Nome da pelada no card da partida
O card da partida atual na Central SHALL mostrar "Hoje: <nome da pelada>" quando a partida é no dia, ou o nome da pelada com a data nos demais dias, usando o título da partida ou o nome padrão pelo dia da semana.

#### Scenario: Partida de sábado sem título
- **WHEN** a partida de hoje é sábado e não tem título
- **THEN** o card mostra "Hoje: Pelada de sábado"
