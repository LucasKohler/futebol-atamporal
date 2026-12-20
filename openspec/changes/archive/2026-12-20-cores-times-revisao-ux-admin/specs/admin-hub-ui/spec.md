# Spec Delta: admin-hub-ui

## MODIFIED Requirements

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
