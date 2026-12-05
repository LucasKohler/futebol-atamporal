Orquestrador: Codex · Revisor: Gemini

# Proposal

## Why

A suíte atual exercita regras de domínio e muitos endpoints com SQLite de teste, mas a jornada Playwright usa `page.route('**/api/**')` para devolver estados definidos no próprio teste. Ela confirma a reação da interface a essas respostas, sem comprovar que a interface, a API e a persistência funcionam juntas. Precisamos de uma suíte de integração com dados fictícios que percorra as jornadas reais do jogador e do administrador e detecte quebras entre as camadas.

## What Changes

- Criar cenários Playwright que usem a web e a API reais, com banco de teste isolado e dados determinísticos. As chamadas da aplicação a `/api/*` atravessam o rewrite Next.js; não são substituídas por `page.route`.
- Simular apenas integrações externas, sobretudo Mercado Pago/Pix e Web Push, pelos modos de simulação já existentes. Confirmar o resultado das ações por resposta visível e estado persistido, incluindo nova sessão ou recarga quando relevante.
- Definir uma matriz rastreável de jornadas e variações para autenticação, grupo e autorização, abertura/inscrição/fila, sorteio e dia de jogo, cobranças Pix, notificações, perfil, rankings e administração, tomando `openspec/specs/` como contrato vigente. Para cada comportamento aplicável, cobrir caminho principal, permissões, transições e falhas relevantes; registrar exceções justificadas.
- Separar preparação de dados de implementação da regra testada. Dados fictícios podem entrar por APIs reais ou por fixtures de banco antes do cenário, mas não podem criar artificialmente o resultado que o teste pretende verificar.
- Disponibilizar a suíte no CI sob demanda, com relatório de cenários, falhas, traces e isolamento entre execuções. Manter a suíte Playwright com API simulada como teste de apresentação, identificada como tal.

## Capabilities

### New Capabilities

Nenhuma. Esta mudança acrescenta verificação automatizada sem alterar requisitos do produto.

### Modified Capabilities

Nenhuma. A matriz usa o comportamento implementado e documentado como contrato de teste; divergências encontradas serão registradas para decisão, sem alterar regras nesta mudança.

## Impact

- `apps/web/e2e/`, `apps/web/playwright.config.ts` e suporte de inicialização/fixtures de testes.
- Configuração de execução da API e banco SQLite temporário; eventual suporte de teste em `apps/api` restrito a seed, isolamento e observação de estado, sem rota de simulação exposta em produção.
- `.github/workflows/ci-zero-token.yml` para subir os dois processos e executar a suíte integrada.
- Artefatos de cobertura e documentação de execução. Sem nova dependência por padrão; usar Playwright, .NET e simuladores existentes.

## Fora de escopo

- Alterar regras de negócio, fluxos de UI ou corrigir defeitos encontrados pela suíte; cada desvio terá registro e correção própria.
- Cobrir todas as combinações possíveis de dados; “todos os cenários” significa todos os comportamentos funcionais inventariados, com variações críticas explícitas na matriz.
- Transações reais do Mercado Pago, entrega real de Web Push, dispositivos físicos e validação de produção.
- Alegar paridade com PostgreSQL a partir de testes SQLite; diferenças de provedor exigem gate próprio.
