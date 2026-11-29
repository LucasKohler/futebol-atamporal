# Guia de Deploy: Vercel + Cloud Run + Neon

## 1. Autenticação (Telefone + Senha vs. PIN)
- O sistema utiliza **telefone + senha** (sem fluxo de PIN e sem JWT); a identidade do admin vem do seed/setup inicial.
- O cookie de sessão (`fa_auth`) é `HttpOnly`, sem renovação deslizante (`SlidingExpiration = false`), com `SecurePolicy = Always` automático em `Production`.
- `SameSite` é `Lax` por padrão; se o frontend na Vercel chamar o Cloud Run diretamente em outro domínio (sem rewrite), defina `Auth__CookieSameSite=None`.
- O Data Protection usa o banco compartilhado (`DataProtectionKeys`) com `SetApplicationName("FutebolAtemporal")`. Em Production, as chaves persistidas são criptografadas por certificado X.509 PFX carregado em memória; falta, corrupção, senha errada ou certificado inválido interrompe a inicialização antes de aceitar tráfego. Não há fallback para key ring efêmero ou XML em texto claro.
- O PFX e sua senha são secretos distintos. Armazene-os no Google Secret Manager e injete-os como variáveis do Cloud Run; nunca versione, imprima em logs ou coloque seus valores em comandos/documentos compartilhados.

## 2. Data Protection compartilhado (Cloud Run + Neon)

### Configuração do serviço API

Configure todas as instâncias/revisões com o mesmo key ring, nome de aplicação, certificado ativo e certificados anteriores:

| Variável de ambiente | Uso |
| --- | --- |
| `DataProtection__CertificateBase64` | Obrigatória em Production: conteúdo Base64 do PFX que contém certificado + chave privada RSA. É o certificado ativo que criptografa novas chaves. |
| `DataProtection__CertificatePassword` | Senha do PFX, se ele foi exportado com senha; mantenha como secret separado. |
| `DataProtection__PreviousCertificates__0__CertificateBase64` | Certificado PFX anterior para descriptografar chaves já gravadas. Adicione índices `1`, `2` etc. ao acumular rotações. |
| `DataProtection__PreviousCertificates__0__Password` | Senha do PFX anterior, quando aplicável. |

Use certificados com validade atual para o ativo e mantenha a chave privada em todos os certificados anteriores. O código usa `X509CertificateLoader` com `EphemeralKeySet`, portanto a chave privada não precisa ser gravada no filesystem/container. Em Development, a ausência do certificado é permitida; as chaves continuam no banco de desenvolvimento, mas não ficam criptografadas em repouso. O comando `--migrate-only` também não exige certificado porque não serve tráfego nem emite cookies.

### Criar e provisionar sem expor o valor

Gere o certificado fora do repositório e proteja localmente os arquivos temporários. Exemplo conceitual com OpenSSL (a senha deve vir de um gerenciador seguro, nunca de literal na linha de comando):

```bash
openssl req -x509 -newkey rsa:3072 -sha256 -days 3650 \
  -keyout dp-private.key -out dp-public.crt -subj "/CN=Futebol Atemporal Data Protection" \
  -passout file:/caminho/seguro/key-password.txt
openssl pkcs12 -export -out dp-current.pfx -inkey dp-private.key -in dp-public.crt \
  -passin file:/caminho/seguro/key-password.txt -passout file:/caminho/seguro/pfx-password.txt
openssl base64 -A -in dp-current.pfx -out dp-current.pfx.b64
gcloud secrets create futebol-atemporal-dp-current-pfx-b64 --data-file=dp-current.pfx.b64
gcloud secrets create futebol-atemporal-dp-current-pfx-password --data-file=/caminho/seguro/pfx-password.txt
```

O exemplo cria o segredo e não vincula acesso do serviço. Lucas/operador ainda deve conceder à service account do Cloud Run apenas `Secret Manager Secret Accessor` nos segredos necessários e mapear as referências de versão para as variáveis acima. Não passe valores de segredo como argumento `--set-env-vars`; use referências `--set-secrets`/Secret Manager. Remova com segurança os artefatos privados locais depois de conferir que o backup protegido foi feito.

### Backup, rotação e perda

- Faça backup criptografado e controlado do PFX ativo, da senha e de cada PFX anterior; teste a recuperação em ambiente descartável. O banco contém chaves Data Protection criptografadas pelo PFX, não substitui o backup do certificado.
- Para rotação sem indisponibilidade: crie PFX novo; publique-o como `CertificateBase64` ativo e o antigo como `PreviousCertificates:0` em Secret Manager; atualize todas as instâncias/revisões juntas; confirme que todas leem o mesmo key ring e conseguem validar cookies antigos. Em novas chaves, o certificado ativo passa a criptografar; as anteriores servem apenas à leitura.
- Não remova certificados antigos por prazo fixo: XMLs antigos permanecem no key ring compartilhado e não há tarefa de recriptografia/limpeza implementada. Mantenha os certificados anteriores enquanto houver chave persistida que dependa deles; remoção exige inventário e plano de retenção/teste explícito.
- Perder o certificado privado ou sua senha torna ilegíveis as chaves do key ring criptografadas por ele. Cookies `fa_auth` e quaisquer outros payloads Data Protection correspondentes não poderão ser descriptografados; restaure o backup ou os usuários precisarão entrar novamente. O banco de negócio não é apagado.
- Rotacionar sem incluir os certificados anteriores torna ilegíveis os payloads criados sob as chaves protegidas pelos certificados removidos. Uma alteração incompleta entre réplicas também causa falhas intermitentes de autenticação; mantenha configuração consistente.

### Migrations da tabela de chaves

A tabela `DataProtectionKeys` é criada por migration EF em ambos os provedores e compartilha `AppDbContext`:

- SQLite: `20261128123402_AddDataProtectionKeys` em `Persistence/Migrations/`.
- PostgreSQL: `20261128123429_AddDataProtectionKeys` em `Persistence/PostgresMigrations/`.

Inclua essas migrations na execução pré-deploy já documentada. Para Neon, execute o Cloud Run Job com a mesma imagem e `--migrate-only`, usando Neon **Direct URL**, sem pooler. Não rode `dotnet ef database update` diretamente: o contexto PostgreSQL da aplicação não está configurado para criação pelo EF CLI. O Job executa as migrations pelo pipeline suportado da aplicação.

O serviço Cloud Run usa `ConnectionStrings__Default` com Neon pooled e `Database__InitializeOnStartup=false`. A API não aplica migrations automaticamente em produção. SQLite continua usando migration própria para testes/dev.

## 3. Variáveis de Ambiente Obrigatórias (Production)

### API (Cloud Run)
- `ASPNETCORE_ENVIRONMENT=Production`
- `PORT=8080` (injetado pelo Cloud Run)
- `Database__UseSqlite=false`
- `Database__InitializeOnStartup=false` (padrão em `Production`; migrações rodam via Job explícito)
- `ConnectionStrings__Default=<string de conexão Neon PostgreSQL com sslmode=require>` *(serviço web/API usa **Neon Pooled**; Job de migração usa **Neon Direct**, sem pooler)*
- `Seed__AdminPhone=<telefone do admin>` (obrigatório em `Production`; falha na inicialização se ausente, sem fallback)
- `DataProtection__CertificateBase64=<referência a secret do PFX em Base64>` (obrigatório para o serviço API em `Production`; a aplicação falha cedo se ausente/inválido)
- `DataProtection__CertificatePassword=<referência a secret da senha do PFX>` (quando o PFX exigir senha)
- `Seed__AdminSetupCode=<segredo com 20+ caracteres>` *(secret no Cloud Run para configuração única da senha do admin; `--migrate-only` não define senha)*
- `Cors__Origins__0=<URL pública do frontend na Vercel>` *(necessário apenas para chamadas cross-origin diretas; dispensável no modo same-origin com rewrite)*
- `Auth__CookieSameSite=Lax` (ou `None` para chamadas cross-origin diretas)
- `MercadoPago__AccessToken=<token de produção>`
- `MercadoPago__WebhookSecret=<segredo do webhook>`

### Frontend (Vercel)
- `API_ORIGIN=<URL do Cloud Run>` (usada pelo rewrite em `next.config.ts`)
- `NEXT_PUBLIC_API_URL=` (deixar vazio no modo same-origin com rewrite)

## 4. Plano de Migrações e Webhook
- **Migrações (Neon)**: Executar um Cloud Run Job antes do tráfego da nova revisão usando a mesma imagem:
  ```bash
  dotnet FutebolAtemporal.Api.dll --migrate-only
  ```
  Requer `ConnectionStrings__Default` (**Neon Direct**, não pooler), `Database__UseSqlite=false` e `Seed__AdminPhone`. Não define senha do admin (usar `Seed__AdminSetupCode` no serviço).
- **Webhook (Mercado Pago)**: Configurar a URL pública do serviço Cloud Run no painel do Mercado Pago com `MercadoPago__WebhookSecret` definido no ambiente.

## 5. Escolhas, Custos e Acessos Pendentes
1. **Custos e Plano**: Custo `$0` não é garantido (free tiers têm limites de uso/egress); o plano **Vercel Hobby é apenas para uso não-comercial**.
2. **Acessos/Credenciais**: Projeto GCP (Cloud Run + Artifact Registry), banco Neon, projeto Vercel e credenciais de produção do Mercado Pago.
3. **Decisão de Cookie/Roteamento**: Usar Next.js rewrite (`/api/*` -> Cloud Run com `SameSite=Lax`) ou chamada direta cross-origin (`Auth__CookieSameSite=None` + `Cors__Origins__0`).
4. **Smoke de Container Local**: Iniciar o Docker Desktop localmente para validar `docker build` e `GET /health`.
5. **Data Protection**: criar, guardar e conceder acesso à service account aos segredos do certificado/PFX e senha; manter backup e inventário das versões antigas. Nenhum recurso ou segredo foi criado nesta preparação.
