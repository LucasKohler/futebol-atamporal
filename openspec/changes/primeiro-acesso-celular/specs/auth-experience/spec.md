## MODIFIED Requirements

### Requirement: Login com celular e senha
A tela de login SHALL mostrar a marca "FUTEBOL ATEMPORAL", o subtítulo genérico "Lista, sorteio e súmula da sua pelada" (sem dia da semana nem local, porque não há sessão) e pedir primeiro só o Celular (máscara brasileira) com o botão "Continuar". Para conta já ativada, SHALL pedir a Senha (com alternar visibilidade), com o link "Esqueceu a senha?", o botão "Entrar" e a opção de trocar o celular. O texto de sessão SHALL mostrar a duração real configurada (28 dias).

#### Scenario: Envio sem preencher
- **WHEN** o usuário toca "Continuar" sem celular ou "Entrar" sem senha
- **THEN** a mensagem do campo que falta aparece associada a ele e nenhuma requisição é feita

#### Scenario: Credenciais inválidas
- **WHEN** a API recusa o login
- **THEN** a mensagem de erro aparece acima do botão e o foco vai para o campo Senha

#### Scenario: Esqueceu a senha (jogador)
- **WHEN** o jogador toca "Esqueceu a senha?"
- **THEN** o app explica que jogadores pedem a redefinição ao admin e oferece o caminho de recuperação do admin

#### Scenario: Subtítulo sem dia fixo
- **WHEN** a tela de login é exibida
- **THEN** o subtítulo é "Lista, sorteio e súmula da sua pelada" e o texto "Pelada de quinta" não aparece

#### Scenario: Limite de consultas atingido
- **WHEN** a consulta do celular é recusada por excesso de tentativas ou a API publicada ainda não tem a consulta
- **THEN** a tela segue para a senha, sem bloquear quem já tem conta, e orienta quem ainda não criou a senha

## ADDED Requirements

### Requirement: Primeiro acesso pelo celular
O sistema SHALL permitir criar a senha só com o celular quando a conta foi pré-criada e nunca fez o primeiro acesso, e SHALL recusar a criação em qualquer outro caso.

#### Scenario: Primeiro acesso
- **WHEN** o jogador informa o celular de uma conta que nunca entrou e cria uma senha válida
- **THEN** a senha é gravada, a sessão abre e o app mostra a Home

#### Scenario: Conta já ativada
- **WHEN** a criação de senha é chamada para uma conta que já fez o primeiro acesso, mesmo que esteja sem senha
- **THEN** a API responde 409 e a senha atual continua valendo

#### Scenario: Conta de admin
- **WHEN** a criação de senha é chamada para uma conta com papel de admin
- **THEN** a API recusa e a consulta do celular responde como conta com senha

#### Scenario: Celular desconhecido ou provisório
- **WHEN** o celular não está no grupo ou é provisório (DDD iniciado por zero)
- **THEN** a tela pede para falar com o admin e nenhuma conta é criada

#### Scenario: Duas ativações simultâneas
- **WHEN** duas requisições criam a senha da mesma conta ao mesmo tempo
- **THEN** só uma é aceita e só a senha dela vale

#### Scenario: Link com celular preenchido
- **WHEN** o jogador abre `/login#cel=<celular>`
- **THEN** o campo Celular vem preenchido e o número some da barra de endereço

### Requirement: Admin prepara o acesso dos jogadores
O admin SHALL adicionar jogador com nome e celular, corrigir o celular de quem ainda não entrou e enviar o link de acesso pelo próprio WhatsApp. O app não envia mensagem sozinho.

#### Scenario: Adicionar jogador
- **WHEN** o admin salva nome e celular novos
- **THEN** o jogador aparece no Elenco com "Nunca entrou" e pode fazer o primeiro acesso

#### Scenario: Celular repetido
- **WHEN** o celular já pertence a outra conta
- **THEN** a API recusa e nada muda

#### Scenario: Corrigir celular de conta ativada
- **WHEN** o admin tenta trocar o celular de quem já entrou
- **THEN** a API responde 409 e o celular continua o mesmo

#### Scenario: Celular provisório
- **WHEN** o jogador ainda tem celular provisório
- **THEN** o envio do link fica bloqueado com o motivo até o celular ser corrigido

## REMOVED Requirements

### Requirement: Cadastro com regras de senha visíveis
**Reason**: O Lucas não quer desconhecidos no app; só entra quem o admin colocou no grupo. A checklist de senha passa para o primeiro acesso.
**Migration**: `/cadastro` redireciona para `/login`; o admin adiciona novos jogadores no Elenco.
