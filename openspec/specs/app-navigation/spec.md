# app-navigation Specification

## Purpose

Define a moldura de navegação do app (cabeçalho, barra inferior, trilha do admin) e a central de avisos, iguais para jogador e admin.

## Requirements

### Requirement: Cabeçalho do app
Telas autenticadas SHALL exibir cabeçalho com avatar redondo (iniciais, anel dourado `glow-brand-ring`) que leva ao Perfil, logotipo "FUTEBOL ATEMPORAL" em Barlow itálico com a segunda palavra dourada e sino de avisos com contador de não lidos.

#### Scenario: Contador de não lidos
- **WHEN** o usuário tem 5 avisos não lidos
- **THEN** o sino mostra o selo "5" e o rótulo acessível "Avisos, 5 não lidos"

#### Scenario: Sem não lidos
- **WHEN** não há avisos não lidos
- **THEN** o sino não mostra selo numérico

### Requirement: Barra inferior de 4 itens
Telas autenticadas SHALL exibir barra inferior fixa com Início, Partida, Rankings e Perfil (ícone de linha + rótulo overline), com fundo desfocado (`elevation-bar`). O item ativo SHALL ter o ícone dentro de uma cápsula dourada e o rótulo dourado. A barra MUST respeitar `safe-area-inset-bottom`.

#### Scenario: Item ativo por rota
- **WHEN** o usuário está em `/rankings`
- **THEN** só "Rankings" tem `aria-current="page"` e a cápsula dourada

#### Scenario: Admin usa a mesma barra
- **WHEN** um admin abre `/admin/sorteio`
- **THEN** a barra inferior de 4 itens continua visível e "Partida" fica ativo

### Requirement: Trilha e abas do admin
Telas de admin SHALL mostrar trilha "Admin › <módulo>" com retorno à Central e, quando o módulo tiver irmãos, abas em pílula (ex.: Central, Lista, Sorteio, Elenco; Mensalidades, Diárias, Transações Pix).

#### Scenario: Voltar à Central pela trilha
- **WHEN** o admin toca em "Admin" na trilha de Elenco & Notas
- **THEN** navega para `/admin`

### Requirement: Central de avisos
O sino SHALL abrir a Central de avisos em tela própria, agrupando avisos por período ("Últimas 24 horas", anteriores), com ícone por tipo, tempo relativo ("há 4 min"), contagem de não lidos, ação "Marcar lidas" e card para ativar push quando desativado.

#### Scenario: Marcar todos como lidos
- **WHEN** o usuário toca em "Marcar lidas"
- **THEN** a API de ler todos é chamada, o contador do sino zera e os itens perdem o destaque de não lido

#### Scenario: Aviso abre o destino
- **WHEN** o usuário toca no aviso "Times sorteados"
- **THEN** o aviso é marcado como lido e o app abre a Partida

#### Scenario: Push desativado
- **WHEN** o aparelho não tem inscrição de push ativa
- **THEN** a central mostra o card "Avisos no celular · Desativado" com o botão "Ativar notificações"
