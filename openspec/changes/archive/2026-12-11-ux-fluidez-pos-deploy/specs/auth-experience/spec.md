## MODIFIED Requirements

### Requirement: Login com celular e senha
A tela de login SHALL mostrar a marca "FUTEBOL ATEMPORAL", o subtítulo genérico "Lista, sorteio e súmula da sua pelada" (sem dia da semana nem local, porque não há sessão), campos Celular (máscara brasileira) e Senha (com alternar visibilidade), link "Esqueceu a senha?", botão primário "Entrar", link "Cadastre-se" e o texto de sessão com a duração real configurada (28 dias).

#### Scenario: Envio sem preencher
- **WHEN** o usuário toca "Entrar" com celular ou senha vazios
- **THEN** a mensagem "Preencha celular e senha para entrar." aparece associada aos campos e nenhuma requisição é feita

#### Scenario: Credenciais inválidas
- **WHEN** a API recusa o login
- **THEN** a mensagem de erro aparece acima do botão e o foco vai para o campo Celular

#### Scenario: Esqueceu a senha (jogador)
- **WHEN** o jogador toca "Esqueceu a senha?"
- **THEN** o app explica que jogadores pedem a redefinição ao admin e oferece o caminho de recuperação do admin

#### Scenario: Subtítulo sem dia fixo
- **WHEN** a tela de login é exibida
- **THEN** o subtítulo é "Lista, sorteio e súmula da sua pelada" e o texto "Pelada de quinta" não aparece
