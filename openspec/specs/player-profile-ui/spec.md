# player-profile-ui Specification

## Purpose

Define a tela Perfil (`06`): identidade do jogador, atalhos de pagamento, instalação do app, push, estatísticas pessoais, histórico e saída da conta.

## Requirements

### Requirement: Identidade e atalhos
O Perfil SHALL mostrar o nome em Barlow, celular formatado, selo de função, o atalho "Pagamentos & Pix", o card "App no celular" com instruções de instalação por plataforma e o card "Avisos no celular" com estado (Carregando, Desativado, Ativado ou Indisponível) e ação.

#### Scenario: App já instalado
- **WHEN** o app roda em modo standalone
- **THEN** o card "App no celular" não é exibido

#### Scenario: Ativar push
- **WHEN** o jogador toca "Ativar notificações" e concede permissão
- **THEN** a inscrição é enviada à API e o card passa a "Ativado"

#### Scenario: Permissão negada
- **WHEN** o navegador nega a permissão
- **THEN** o card explica como liberar nas configurações e continua "Desativado"

### Requirement: Estatísticas pessoais
O Perfil SHALL mostrar o bloco "Temporada" com partidas, última nota e os números do mês e do ano no fuso do grupo: gols no mês, gols no ano, melhor jogador (mês), melhor goleiro (mês), pênaltis defendidos e vitórias nos pênaltis.

#### Scenario: Sem nota
- **WHEN** o jogador ainda não tem nota
- **THEN** "ÚLTIMA NOTA" mostra "—"

### Requirement: Histórico e saída
O Perfil SHALL listar as últimas peladas com data e participação, e oferecer "Sair da conta" como ação secundária que encerra a sessão no servidor.

#### Scenario: Sair da conta
- **WHEN** o jogador toca "Sair da conta"
- **THEN** o app chama o logout, limpa o estado local e abre o login

### Requirement: Estados do card Avisos no celular
O card "Avisos no celular" SHALL ocupar sua altura final desde o primeiro frame, com 4 estados (protótipo D): Carregando (skeleton com `shimmer`), Desativado (selo neutro e "Ativar notificações"), Ativado (selo verde e "Desativar") e Indisponível (selo e texto "Desligado no servidor", sem ação). O selo SHALL ficar numa linha abaixo do título, sem cortá-lo. O mesmo componente SHALL ser usado no Perfil e na Central de avisos.

#### Scenario: Sem flash ao abrir
- **WHEN** o Perfil abre e o estado do push leva 500 ms para resolver
- **THEN** o card aparece como skeleton na mesma altura e troca para o estado final sem mover o conteúdo abaixo

#### Scenario: Servidor sem push
- **WHEN** a API responde que o push está desligado no servidor
- **THEN** o card mostra o selo "Indisponível", o texto "Desligado no servidor" e nenhum botão

#### Scenario: Título inteiro em 375 px
- **WHEN** o card é exibido em 375 px em qualquer estado
- **THEN** o título "Avisos no celular" aparece inteiro, com o selo na linha de baixo
