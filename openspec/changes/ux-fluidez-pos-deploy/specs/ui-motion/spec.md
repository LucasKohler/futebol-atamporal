## MODIFIED Requirements

### Requirement: Estados do sistema
O app SHALL mostrar skeleton com varredura `shimmer` (1400 ms) em `#27272C` durante carregamento, inclusive no admin, no formato do conteúdo final; estado vazio com ícone e texto em fade de 200 ms; erro de validação com borda `#F87171` e tremor de ±4 px em 160 ms; e faixa fixa de offline no topo com ícone `wifi_off` deslizando em 200 ms. Com menos movimento, o skeleton SHALL ficar estático.

#### Scenario: Faixa offline
- **WHEN** o navegador dispara o evento `offline`
- **THEN** a faixa "Sem conexão" aparece no topo e some ao voltar `online`

#### Scenario: Campo inválido treme
- **WHEN** o login é enviado com celular vazio
- **THEN** o campo recebe borda de erro, mensagem associada por `aria-describedby` e a animação de tremor (ou só a borda com menos movimento)

#### Scenario: Skeleton sem movimento
- **WHEN** o sistema pede menos movimento e uma tela está carregando
- **THEN** o skeleton aparece em `#27272C` sem a varredura `shimmer`
