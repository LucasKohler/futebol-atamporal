## ADDED Requirements

### Requirement: Módulos do grupo como navegação
A seção "MÓDULOS DO GRUPO" da Central SHALL listar os módulos em linhas de largura total agrupadas por RODADA SEMANAL, PESSOAS, FINANCEIRO e GRUPO (protótipo E), cada linha com ícone, título, descrição, chevron e selo de pendências quando houver (ex.: "3 pendentes"). Ela é a única navegação entre módulos do admin.

#### Scenario: Linhas agrupadas
- **WHEN** o admin abre a Central em 375 px
- **THEN** os módulos aparecem em linhas sob os quatro grupos, na ordem do catálogo, sem chips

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
