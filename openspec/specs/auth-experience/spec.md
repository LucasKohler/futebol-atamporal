# auth-experience Specification

## Purpose

Define as telas de acesso (login, cadastro, configuração inicial e recuperação de acesso do admin) no visual novo, com validação inline e mensagens claras.

## Requirements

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

### Requirement: Cadastro com regras de senha visíveis
O cadastro SHALL pedir "Nome ou apelido" (com o aviso "O nome não pode ser alterado depois."), Celular e Senha, e mostrar a checklist de senha (8+ caracteres, 1 maiúscula, 1 minúscula, 1 número) marcando cada item em tempo real.

#### Scenario: Checklist atualiza ao digitar
- **WHEN** o usuário digita "abcdefgH"
- **THEN** "8+ caracteres", "1 maiúscula" e "1 minúscula" ficam marcados e "1 número" não

#### Scenario: Botão bloqueado até cumprir as regras
- **WHEN** alguma regra de senha não foi cumprida
- **THEN** "Cadastrar" fica desabilitado com o motivo anunciado

### Requirement: Configuração inicial e recuperação do admin
A rota de configuração SHALL ter abas "Primeiro acesso" e "Esqueci a senha". Primeiro acesso pede código de configuração, celular e senha do admin ("Criar acesso do admin"); Esqueci a senha pede código de recuperação, celular e nova senha ("Trocar senha do admin"), com o texto de que o código é de uso único e fornecido pelo operador do servidor.

#### Scenario: Troca de aba preserva o celular
- **WHEN** o admin digita o celular em "Primeiro acesso" e muda para "Esqueci a senha"
- **THEN** o campo celular mantém o valor

#### Scenario: Código inválido
- **WHEN** a API recusa o código
- **THEN** o campo de código recebe estado de erro com mensagem e os demais campos mantêm os valores
