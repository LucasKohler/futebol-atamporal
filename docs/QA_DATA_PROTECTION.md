---
status: revisado
autor: sw-delivery-lead
proximo: lucas
criado: 2026-11-28
atualizado: 2026-11-28
---

# Preparação Data Protection — evidências locais

## Implementação

- Persistência EF compartilhada via `DataProtectionKeys` em `AppDbContext`, usada por SQLite e `PostgresAppDbContext`; aplicação isolada com `FutebolAtemporal`.
- Production exige PFX ativo configurado, válido e com chave privada; chaves novas são protegidas por esse certificado. O PFX é carregado em memória efêmera. Certificados anteriores permitem ler o key ring legado. Mensagens de falha citam apenas o nome da configuração, sem reproduzir valores.
- Migrations adicionadas para os dois provedores. Detalhes operacionais, configuração Secret Manager, rotação, backup e impacto de perda estão em `DEPLOY_VERCEL_CLOUDRUN_NEON.md`.

## Validação executada

- `dotnet test apps/api/FutebolAtemporal.slnx --no-restore --nologo`: Domain **188/188** e API **127/127** aprovados.
- Testes de integração em SQLite descartável configuram dois hosts Production com mesmo key ring/certificado, protegem em A, leem em B e após recriação, verificam contagem estável das chaves e XML cifrado; rotação com certificado anterior também aprovada.
- Testes de configuração: Production sem certificado e com valor inválido falha antes do tráfego; valor secreto não aparece na exceção. Health check Production é exercitado com certificado sintético de teste.
- `dotnet ef migrations has-pending-model-changes`: AppDbContext (SQLite) sem diferenças do snapshot. A execução direta no CLI para PostgresAppDbContext falhou ao criar o contexto por falta de opções de design-time; a suíte automatizada `DatabaseProviderMigrationTests` executou `HasPendingModelChanges()` via DI para ambos os provedores e passou.
- `dotnet list package --vulnerable --include-transitive`: sem pacotes vulneráveis.
- Não foi feita conexão a Neon, não foram criados recursos/segredos, não se aplicou migration em banco externo, e não foi executado build Docker.

## Limites e revisão pendente

- O round-trip foi exercitado com arquivo SQLite local temporário, não com Neon nem PostgreSQL descartável; a integração Neon deve ser validada após provisionamento.
- Docker daemon indisponível nesta máquina; build da imagem pendente.
- `dotnet ef` local é mais antigo que o runtime e NuGet emite `NU1510` para referência direta `System.Security.Cryptography.Xml` usada para fixar a versão corrigida; a auditoria NuGet confirmou zero advisories ativos.
- O retorno do Delivery Lead informa pareceres aprovados de Arquitetura e QA/AppSec; não houve commit/push/PR/merge/deploy. O candidato segue em branch isolada.
- O middleware de cabeçalhos encaminhados foi removido porque a configuração anterior confiava em qualquer proxy; não há uso de `X-Forwarded-*` no código atual e os cookies de Production são sempre `Secure`. Se surgir dependência desses cabeçalhos, configure uma allowlist explícita de proxies confiáveis antes de reativá-los.
