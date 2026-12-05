# Design

## Context

Mapa de contexto (estado observado neste branch):

| Área | Estado atual | Implicação |
| --- | --- | --- |
| Web | `apps/web/next.config.ts` reescreve `/api/*` para `API_ORIGIN`; `apps/web/src/lib/api.ts` usa a mesma origem por padrão | O navegador pode chamar a API real sem CORS ou mock de rota |
| E2E | `apps/web/e2e/jornada-principal.spec.ts` tem uma jornada e usa `page.route('**/api/**')`; `playwright.config.ts` inicia só o Next.js | Preservar esse teste como verificação de interface e criar projeto/suíte integrada separada |
| API | Testes em `apps/api/tests/FutebolAtemporal.Api.Tests` usam `WebApplicationFactory`, SQLite isolado e simuladores Pix/push | Reutilizar convenções de dados e regras, sem duplicar os testes de endpoint |
| Inicialização | `Program.cs` inicializa banco fora de produção; `Database:UseSqlite` escolhe SQLite | A suíte pode subir API real com banco temporário e configurações explícitas de teste |
| CI | `.github/workflows/ci-zero-token.yml` já roda unitários, API e Playwright, mas o job web não inicia API | Adicionar etapa integrada distinta, acionada só por despacho manual, e preservar diagnóstico de falhas |
| Contrato | A `main` atual publicou 14 capacidades em `openspec/specs/` ao arquivar `redesign-stitch-dark-gold`; `docs/PRD.md` ainda contém trechos históricos divergentes | Usar as specs vigentes e o comportamento implementado antes de escrever asserts; registrar divergências documentais |

## Goals / Non-Goals

**Goals:**

- Executar a interface real contra API real e SQLite exclusivo da execução, com fixtures determinísticas e simuladores externos explícitos.
- Ter evidência rastreável de cada jornada funcional inventariada, incluindo papéis, estados, erros relevantes e persistência após recarga.
- Reproduzir a suíte localmente e em CI, sem depender de contas, serviços ou dados reais.

**Non-Goals:**

- Substituir testes unitários/de domínio ou demonstrar compatibilidade com PostgreSQL, gateway Pix real e entrega push real.
- Fazer asserts de detalhes visuais ou de implementação interna quando o comportamento observável basta.

## Decisions

### 1. Fronteira do teste integrado

O teste Playwright conduz ações na web; Next.js encaminha `/api/*` para o processo ASP.NET; a API usa SQLite temporário. `page.route` não intercepta `/api/*` nessa suíte. Cada cenário verifica efeito visível e, quando a ação altera dados, estado após recarga ou consulta por outro papel. A suíte existente com API simulada continua identificada como teste de apresentação. Alternativa considerada: expandir apenas os mocks `page.route`; ela não testa contratos, autenticação e persistência entre camadas.

### 2. Isolamento e dados de teste

Um executor inicia API e web em portas livres, aponta `API_ORIGIN` para a API e cria arquivo SQLite exclusivo da execução; cenários independentes recebem banco/identificadores separados ou reset controlado. Configurar explicitamente `Database__UseSqlite=true`, `ConnectionStrings__Default`, `MercadoPago__UseSandboxSimulator=true`, `WebPush__Mode=Simulator` e dados de seed de teste. Limpar arquivos e processos ao terminar, inclusive em falha. Preferir cadastro e ações pelas APIs existentes para preparar estados; uma fixture direta no banco só é aceita quando a API não oferece preparo prático e nunca grava o efeito que será validado. Não usar `.env` nem credenciais reais. Alternativa considerada: um único banco compartilhado por todos os testes; ela cria dependência de ordem e conflitos no paralelismo.

### 3. Matriz de cobertura e oráculos

Criar `apps/web/e2e/integration/coverage.md` com ID, fonte do comportamento, papéis, estado inicial, ação, resultado esperado, caso negativo/limite, teste e status. A fonte são `openspec/specs/` e o comportamento implementado; divergências com documentos históricos são anotadas. Um cenário só conta como coberto se o teste executar a ação real e verificar resultado observável; um status 200 isolado, snapshot ou resposta montada pela fixture não contam. Itens sem tela podem ficar cobertos por teste de integração da API, desde que a matriz aponte para esse teste e explique a fronteira. As linhas iniciais são:

| Área | Jornada principal e variações obrigatórias |
| --- | --- |
| Acesso e sessão | Cadastro, login, recuperação de acesso do admin, logout/recarga, bloqueio e acesso negado por papel |
| Home e navegação | Estados da Home por etapa, links jogador/admin, avisos e retorno entre telas |
| Grupo e perfil | Contexto do grupo, alteração permitida pelo admin, dados exibidos ao jogador e isolamento de outro usuário |
| Abertura e inscrição | Agenda/abrir agora, elegibilidade mensalista/avulso, entrar/sair, lista fechada e última vaga |
| Fila | Entrada, posição, promoção automática/manual, reordenação admin, concorrência sem exceder limite |
| Sorteio e jogo | Sorteio persistido de três cores, ações do admin, presença, súmula, fechamento e estado inválido |
| Financeiro | Mensalidade, diária, multa, Pix simulado aprovado/expirado, dispensa admin e bloqueio de acesso indevido |
| Avisos e push | Geração/leitura de avisos, preferência/inscrição push, avisos do admin e modo simulado sem entrega externa |
| Rankings e histórico | Resultado fechado refletido nas consultas e telas, filtros e estados vazios |
| Administração | Central por etapa, elenco, configurações e operações restritas por papel |

Cada linha será decomposta em IDs verificáveis antes da implementação de cenários. A matriz distingue `web+API`, `API` e `não coberto`, com justificativa para qualquer exclusão. Alternativa considerada: meta de contagem de testes; a contagem não demonstra cobertura de comportamento.

As 14 capacidades em `openspec/specs/` entram no inventário. `ui-design-system` e `ui-motion` são verificadas aqui somente quando afetam interação ou acessibilidade; fidelidade visual e animação permanecem nos testes de apresentação. Requisitos sem fluxo de interface recebem teste `API` ou justificativa explícita na matriz.

### 4. Execução e gate

Criar comando próprio para integração completa e executá-lo no CI apenas por despacho manual explícito (`workflow_dispatch` com `run_integration=true`), com espera por `/health/ready` da API e página web. O job é opcional e fica fora do `ci-required`: o PR não executa a suíte, e o job depende apenas de `detect` para poder rodar mesmo se os scanners falharem. Falha de inicialização falha o job. Produzir relatório Playwright, trace e screenshot em falhas, com ID da matriz no título do teste. Rodar a suíte ao menos duas vezes em ordem diferente/paralelismo controlado durante aceitação para verificar isolamento; não tornar retries um meio de mascarar instabilidade. Alternativa considerada: misturar tudo no projeto Playwright atual; a distinção de fronteira e custo de execução ficaria obscura.

## Risks / Trade-offs

- [SQLite difere de PostgreSQL] → Declarar o limite no relatório; manter os testes de migração/provedor e abrir gate próprio se houver comportamento dependente do banco de produção.
- [Tempo e concorrência tornam testes instáveis] → Relógio/fixtures determinísticos, espera por estado observável e bancos isolados; evitar `sleep` fixo.
- [Seed confere resultado sem exercitar regra] → Revisão das fixtures e oráculos em cada cenário; registrar ação e estado antes/depois.
- [Suíte longa no CI] → Separar cenários por domínio e medir duração antes de ajustar paralelismo; priorizar cenários críticos sem retirar a matriz de cobertura.
- [Documentação histórica contradiz o app] → Anotar divergências com arquivo e comportamento verificado; decidir correções em mudança separada.

## Migration Plan

Adicionar o executor e cenários por fatias, mantendo gates existentes. Habilitar a execução sob demanda da suíte no CI quando a matriz estiver rastreada e a suíte reproduzível. Reversão: retirar o novo comando/etapa e fixtures temporárias; não há migração de dados de produto.
