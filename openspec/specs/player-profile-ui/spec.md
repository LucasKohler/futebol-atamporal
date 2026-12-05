# player-profile-ui Specification

## Purpose

Define a tela Perfil (`06`): identidade do jogador, atalhos de pagamento, instalação do app, push, estatísticas pessoais, histórico e saída da conta.

## Requirements

### Requirement: Identidade e atalhos
O Perfil SHALL mostrar o nome em Barlow, celular formatado, selo de função, o atalho "Pagamentos & Pix", o card "App no celular" com instruções de instalação por plataforma e o card "Avisos no celular" com estado (Ativado/Desativado) e ação.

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
O Perfil SHALL mostrar partidas e última nota, e o bloco "Gols e prêmios" do mês e do ano no fuso do grupo: gols no mês, gols no ano, melhor jogador (mês), melhor goleiro (mês), pênaltis defendidos e vitórias nos pênaltis.

#### Scenario: Sem nota
- **WHEN** o jogador ainda não tem nota
- **THEN** "ÚLTIMA NOTA" mostra "—"

### Requirement: Histórico e saída
O Perfil SHALL listar as últimas peladas com data e participação, e oferecer "Sair da conta" como ação secundária que encerra a sessão no servidor.

#### Scenario: Sair da conta
- **WHEN** o jogador toca "Sair da conta"
- **THEN** o app chama o logout, limpa o estado local e abre o login
