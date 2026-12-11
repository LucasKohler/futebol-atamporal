# app-navigation Specification

## Purpose

Define a moldura de navegação do app (cabeçalho, barra inferior, trilha do admin) e a central de avisos, iguais para jogador e admin.

## Requirements

### Requirement: Cabeçalho do app
Telas autenticadas, exceto as subpáginas, SHALL exibir cabeçalho com avatar redondo (iniciais, anel dourado `glow-brand-ring`) que leva ao Perfil, logotipo "FUTEBOL ATEMPORAL" em Barlow itálico com a segunda palavra dourada, alinhado à esquerda logo após o avatar, e sino de avisos com contador de não lidos à direita.

#### Scenario: Contador de não lidos
- **WHEN** o usuário tem 5 avisos não lidos
- **THEN** o sino mostra o selo "5" e o rótulo acessível "Avisos, 5 não lidos"

#### Scenario: Sem não lidos
- **WHEN** não há avisos não lidos
- **THEN** o sino não mostra selo numérico

#### Scenario: Logotipo à esquerda
- **WHEN** a Home é exibida em 375 px
- **THEN** o logotipo começa logo após o avatar, alinhado à esquerda, e não fica centralizado na largura do cabeçalho

### Requirement: Barra inferior de 4 itens
Telas autenticadas, exceto as subpáginas, SHALL exibir barra inferior fixa com Início, Partida, Rankings e Perfil (ícone de linha + rótulo overline), com fundo desfocado (`elevation-bar`). O item ativo SHALL ter o ícone dentro de uma cápsula dourada e o rótulo dourado. A barra MUST respeitar `safe-area-inset-bottom`.

#### Scenario: Item ativo por rota
- **WHEN** o usuário está em `/rankings`
- **THEN** só "Rankings" tem `aria-current="page"` e a cápsula dourada

#### Scenario: Admin usa a mesma barra
- **WHEN** um admin abre `/admin/sorteio`
- **THEN** a barra inferior de 4 itens continua visível e "Partida" fica ativo

#### Scenario: Central do admin ativa Partida
- **WHEN** um admin abre `/admin`
- **THEN** "Partida" fica ativo e "Início" não tem `aria-current`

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

### Requirement: Cabeçalho de subpágina
A Central de avisos, Aberturas da lista e Reordenar fila SHALL ser subpáginas: no lugar do cabeçalho do app, mostram um cabeçalho com botão voltar redondo, o título em display e, à direita, um selo ou uma ação. Subpáginas MUST NOT exibir a barra inferior nem os chips de navegação do admin.

#### Scenario: Voltar da subpágina
- **WHEN** o admin toca no voltar de Aberturas da lista
- **THEN** o app volta para Gerenciar lista

#### Scenario: Sem barra inferior
- **WHEN** o usuário abre a Central de avisos
- **THEN** a barra inferior de 4 itens e o cabeçalho com avatar não são exibidos
