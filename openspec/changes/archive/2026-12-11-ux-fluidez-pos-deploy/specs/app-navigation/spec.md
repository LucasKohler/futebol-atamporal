## MODIFIED Requirements

### Requirement: Trilha e abas do admin
Telas de admin que não são subpáginas SHALL mostrar, nesta ordem: trilha "Admin › <módulo>" (ou "← Admin / ETAPA n DE 4 · <etapa>" nas etapas do dia, com o selo na mesma linha), título e descrição. Chips com a lista de módulos MUST NOT aparecer; a navegação entre módulos é a lista "MÓDULOS DO GRUPO" da Central. Chips sem ícone só para abas internas que a tela do Stitch mostra (ex.: Cobranças mensais, Diárias, Pix, Vínculos). A Central SHALL ter só sobretítulo e título.

#### Scenario: Voltar à Central pela trilha
- **WHEN** o admin toca em "Admin" na trilha de Elenco & Notas
- **THEN** navega para `/admin`

#### Scenario: Sem chips de módulos
- **WHEN** o admin abre Elenco & Notas em 375 px
- **THEN** a trilha aparece acima do título "ELENCO & NOTAS", a descrição logo abaixo e nenhum chip com Central, Lista, Sorteio ou outros módulos é exibido

#### Scenario: Chips depois do título
- **WHEN** o admin abre o Financeiro
- **THEN** os chips Cobranças mensais, Diárias, Pix e Vínculos aparecem depois da descrição e quebram linha sem rolagem horizontal

#### Scenario: Etapa do dia na trilha
- **WHEN** o admin abre o Sorteio com o sorteio confirmado
- **THEN** a linha da trilha mostra "Admin / ETAPA 2 DE 4 · SORTEIO" e o selo "Confirmado" à direita, acima do título

### Requirement: Central de avisos
O sino SHALL abrir a Central de avisos como subpágina, agrupando avisos por período ("Últimas 24 horas", anteriores), com ícone por tipo, tempo relativo ("há 4 min"), contagem de não lidos, ação "Marcar lidas" no cabeçalho e o card "Avisos no celular" com os mesmos estados do Perfil. Aviso não lido SHALL ter borda dourada, ícone em círculo contornado e ponto dourado à direita.

#### Scenario: Marcar todos como lidos
- **WHEN** o usuário toca em "Marcar lidas"
- **THEN** a API de ler todos é chamada, o contador do sino zera e os itens perdem o destaque de não lido

#### Scenario: Aviso abre o destino
- **WHEN** o usuário toca no aviso "Times sorteados"
- **THEN** o aviso é marcado como lido e o app abre a Partida

#### Scenario: Push desativado
- **WHEN** o aparelho não tem inscrição de push ativa e o servidor tem push ligado
- **THEN** a central mostra o card "Avisos no celular · Desativado" com o botão primário "Ativar notificações"

#### Scenario: Push desligado no servidor
- **WHEN** a API informa que o push está desligado no servidor
- **THEN** a central mostra o card com o selo "Indisponível" e o texto "Desligado no servidor", sem botão de ativar

#### Scenario: Destaque de não lido
- **WHEN** há 3 avisos não lidos
- **THEN** os 3 têm borda dourada e ponto dourado à direita, e o contador "3 NÃO LIDOS" aparece na mesma linha de "Últimas 24 horas"
