# primeiro-acesso-celular
Trilha: Completa
Orquestrador: Claude · Revisor: subagente Claude com contexto limpo (o Lucas pediu em 28/12/2026 para fazer tudo dentro do Claude, sem Orca nem workers)

## Why
O Lucas vai deixar a conta de todos os jogadores criada e quer que eles entrem só com o celular, sem passar por cadastro. Hoje conta sem senha não entra, o admin não cria jogador nem corrige celular, e o cadastro é aberto a qualquer pessoa.

## What Changes
- O login pede primeiro só o celular. Conta que nunca fez o primeiro acesso cria a senha e entra; conta já ativada segue para a senha; celular fora do grupo é recusado.
- Link `/login#cel=<celular>` abre o login com o celular preenchido. No Elenco, o admin envia pelo WhatsApp dele ou copia o link.
- No Elenco, o admin adiciona jogador (nome e celular) e corrige o celular de quem ainda não entrou.
- **BREAKING**: o cadastro aberto deixa de existir. `/cadastro` leva ao login e `POST /api/auth/register` responde 403, salvo com `Auth:AllowSelfRegistration=true` (usado só pelas suítes de teste).

## Decisões do Lucas (28/12/2026)
- Basta o celular estar no banco e nunca ter feito o primeiro acesso. O link serve só para facilitar. Ele foi avisado do risco: quem souber o celular de um jogador que ainda não entrou pode criar a senha antes. O remédio é o admin redefinir a senha no Elenco.
- Celular desconhecido não entra, para impedir desconhecidos no app.
- As contas sem senha em produção são jogadores reais com celular provisório `000999...`; os números verdadeiros vêm depois, pelo Elenco.

## Fora de escopo
Código de uso único, SMS, API do WhatsApp, trocar o celular de conta já ativada, promover admin, remover jogador.

## Impact
Dependências novas: nenhuma
Migração: coluna `AwaitingFirstAccess` (booleana, padrão falso) em `AspNetUsers`, ligada para as contas de jogador sem senha, sem sessão e sem papel de admin. Aditiva.
Risco e como desfazer: reverter o PR; a coluna pode ficar. Senhas criadas pelo fluxo continuam válidas no login antigo.
