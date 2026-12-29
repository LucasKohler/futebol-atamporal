## Context
`AuthService` (Identity, usuário = celular normalizado), `GroupQueryService` (elenco, só admin), `/login`, `/admin/elenco`. A API fica atrás do rewrite `/api/*` da Vercel.

## Decisions
1. **Marca explícita na conta.** `AwaitingFirstAccess` só fica ligada em conta criada pelo admin ou marcada pela migração, e desliga na ativação e na redefinição de senha. "Sem senha" sozinho não serve: uma redefinição que falha no meio pode deixar uma conta já usada sem senha, e as sessões antigas são apagadas ao vencer.
2. **Conta elegível** = marca ligada, ativa, sem senha, sem papel de admin em nenhum grupo e com DDD válido. Celular provisório (`0...`) é tratado como desconhecido, senão qualquer pessoa ativaria a conta digitando a sequência `000999...`.
3. **Consulta do celular** (`POST /api/auth/phone`, no corpo) devolve `password`, `first_access` ou `unknown`. Revela se o número é do grupo, o que a decisão do Lucas exige. Não devolve nome.
4. **Limite de tentativas:** 60 por minuto, somando consulta e ativação, por instância. É global porque o IP do cliente chega por cabeçalho que pode ser forjado chamando a API direto. No limite, a tela segue para a senha, então quem já tem conta continua entrando.
5. **Duas ativações simultâneas:** o `ConcurrencyStamp` do Identity deixa só uma gravar; a outra recebe 409.
6. **Celular no fragmento `#`:** não vai para o servidor nem para logs. A tela lê e apaga da barra de endereço.
