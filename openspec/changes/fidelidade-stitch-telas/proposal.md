Orquestrador: Claude · Revisor: Codex

# Proposal

## Why

O redesign `2026-12-04-redesign-stitch-dark-gold` foi arquivado, mas a revisão lado a lado de 05/12/2026 achou divergências entre o app e as telas do Google Stitch. O Stitch é a fonte da verdade, e `references/stitch-export-2026-12/` é idêntico ao export mais recente enviado pelo Lucas. As divergências aparecem em componentes compartilhados (cabeçalho, shell do admin, cards em destaque, blocos de estatística, selos, linhas de ranking, pares de botões) e em telas específicas. A revisão também achou três bugs visíveis: "undefined" no campo de multa, o limite de vagas que não aparece e a barra do time Preto invisível. Corrigir agora evita que novas telas copiem os componentes errados.

## What Changes

- **Moldura de navegação**:
  - O logotipo do cabeçalho fica alinhado à esquerda, ao lado do avatar.
  - Subpáginas (Central de avisos, Aberturas da lista, Reordenar fila) passam a ter cabeçalho próprio: voltar redondo, título display e selo ou ação à direita. Elas ficam sem a barra inferior e sem as abas do admin.
  - Nas telas do admin, a ordem passa a ser trilha → título → descrição → chips de navegação sem ícone (que quebram linha), conforme cada tela do Stitch.
  - O item ativo da barra inferior em `/admin*` passa a ser "Partida".
- **Componentes base** ajustados ao Stitch:
  - card em destaque com borda dourada sutil, em vez de branca;
  - StatCard com rótulo em cima e valor embaixo, com borda;
  - selo de papel com contorno e ponto;
  - linhas de ranking dentro de um contêiner com divisórias;
  - pares de botões secundários sem quebra de linha;
  - telefone com máscara;
  - `select` e campo de hora estilizados com os tokens, sem a aparência nativa do navegador.
- **Telas do jogador**:
  - Home (P1–P4), Partida, Rankings, Perfil, Pagamentos e Pix em folha alinhados ao Stitch, com os textos fixos copiados do Stitch.
  - Nos Rankings, os filtros Mês/Ano viram dois `select` lado a lado e as abas viram chips que quebram linha.
  - Na aba Cores, cada cor ganha borda na cor do time, no lugar da barra.
- **Telas do admin**: Central, Elenco, Mensalidades, Diárias, Transações Pix, Notificações, Sorteio, Súmula ao vivo, Checagem do dia, Fim e melhores, Gerenciar lista, Aberturas e Reordenar fila alinhados ao Stitch. O emoji sai do texto da Central.
- **Desvios funcionais mantidos, com visual do Stitch**:
  - Aberturas continua com mensalistas, avulsos, partida e local separados.
  - A sessão continua com 28 dias.
  - Os filtros de Mês/Ano aparecem em Artilharia, Cores e Prêmios (no Stitch, só na Artilharia); o Histórico fica sem filtro.
  - Em Aberturas e Promoção automática, o interruptor vira um selo clicável "Ativa/Inativa" ("Ativo/Inativo"), sem perder a função de ligar e desligar.
- **Bugs**: o campo Multa deixa de mostrar "undefined", o limite de vagas aparece entre − e +, a barra do Preto fica visível (prata) e as telas de admin deixam de quebrar quando a API responde coleções vazias.
- **Verificação visual permanente**: um spec Playwright com API simulada (sem dotnet nem banco) captura as 31 telas e estados do Stitch em 375 px e gera imagens lado a lado com a referência. Essas imagens servem para revisão humana sob demanda, ficam fora do git e não falham o CI por diferença de pixel.

## Capabilities

### New Capabilities
- `visual-fidelity-review`: captura determinística de todas as rotas e estados do app com API simulada, pareada com as telas do Stitch, como evidência visual gerada sob demanda.

### Modified Capabilities
- `app-navigation`: posição do logotipo; subpáginas com cabeçalho próprio e sem barra inferior; ordem trilha → título → chips no admin; "Partida" ativo em todo `/admin*`.
- `ui-design-system`: variantes do card em destaque, StatCard, selo de papel, linha de ranking em contêiner, par de botões sem quebra, controles de formulário estilizados e textos fixos copiados do Stitch.
- `rankings-ui`: filtros Mês/Ano em `select`, abas em chips que quebram linha, cores com borda da cor do time.
- `registration-openings`: tela Aberturas com cabeçalho de subpágina, selos clicáveis no lugar dos interruptores, ações fixas embaixo.
- `match-registration-ui`: Reordenar fila como subpágina com horário de entrada por linha; o detalhe da partida passa a devolver o horário de entrada de cada inscrição (campo aditivo).

## Impact

- **Código**: `apps/web/src/components/AppShell.tsx`, `TabRail.tsx`, `admin/AdminShell.tsx`, `admin/AdminTabs.tsx` e `ui/*` (Card, Chip, StatusBadge, RankRow, Button), além das páginas em `apps/web/src/app/**` e dos componentes de admin, pix, live e notificações. Também `apps/web/e2e/` (novo spec de capturas e fixtures de mock) e os testes Vitest e E2E que dependem de textos ou estrutura.
- **API**: só um campo aditivo no contrato de inscrição do detalhe da partida (horário de entrada), sem migração, porque a entidade já guarda os instantes. Nenhuma outra mudança de contrato.
- **Referência visual**: `references/stitch-export-2026-12/` (31 telas `code.html` e `design_system_futebol_atemporal.md`) e o relatório de revisão de 05/12/2026, resumido no design.md.

## Fora de escopo

- Mudanças de API (exceto o horário de entrada na inscrição), domínio ou migrações. Os desvios funcionais já decididos continuam como estão.
- Novas telas ou fluxos que não existem no Stitch.
- Tema claro, versão desktop específica, animações novas além das que o Stitch e `ui-motion` já definem.
- Teste de regressão por pixel (`toHaveScreenshot`) no CI.
- Atualização das screenshots do README. Ela pode ser feita depois, reaproveitando o novo spec.
