# Design

## Context

### Mapa de contexto

| Área | Arquivos | Estado observado (revisão de 05/12/2026, 375 px) | Referência Stitch |
|---|---|---|---|
| Moldura | `components/AppShell.tsx`, `lib/shell.ts` | `justify-between` centraliza o logotipo. `bottomNavIndex` devolve "Início" para `/admin` e `/admin/elenco|mensalistas|notificacoes`. Toda rota autenticada usa a mesma moldura. | Logotipo à esquerda. Subpáginas `20`, `nova_*` sem moldura. `08`–`18b` com "Partida" ativo. |
| Shell do admin | `components/admin/AdminShell.tsx`, `AdminTabs.tsx`, `components/TabRail.tsx` | Trilha → trilha de abas com ícone e rolagem → título. | Trilha → título → descrição → chips sem ícone que quebram linha. A Central (`08`) não tem trilha nem chips. |
| Base UI | `components/ui/{Card,Chip,StatusBadge,RankRow,Button}.tsx` | Destaque com borda clara. `ScreenTitle` com `highlight` usado onde o Stitch não destaca. StatCard com o valor em cima. Linhas de ranking soltas. | `design_system_futebol_atemporal.md` e cada `code.html`. |
| Telas | `app/**/page.tsx` e `components/{admin,live,pix,notifications}/**` | Divergências por tela listadas na tabela B abaixo. Mensalidades, Notificações admin, Súmula e Partida (admin) não renderizam com a simulação atual. | 31 pastas em `references/stitch-export-2026-12/` |
| Capturas | `e2e/readme-screenshots.spec.ts` | Simulação em memória com `page.route`, 9 telas, só no viewport. | Todas as 31 telas, página inteira. |
| API | `Application/Matches/MatchContracts.cs` (`RegistrationPlayerDto`), entidade `MatchRegistration` | O DTO não tem horário. A entidade tem `CreatedAt`, `ConfirmedAt` e `UpdatedAt`. | `nova_reordenar_fila`: "entrou às 12:08". |

### Divergências por tela (resumo da revisão)

- **Home (03)**: borda do Hero, stat tiles alinhados à esquerda e separados por divisórias, selo de papel com contorno, título da partida em texto normal, selo de vagas.
- **Partida (04s/04a)**: "PRÓXIMA PELADA" toda branca, estilo dos selos.
- **Rankings (05/05b/21–23)**: filtros em `select`, abas em chips, borda da cor do time, totais do Histórico centralizados, "GERAL · HISTÓRICO".
- **Perfil (06)**: StatCard e selo.
- **Pagamentos (07/07d)**: card da diária com o selo no canto e o valor na mesma linha do vencimento.
- **Avisos (20)**: subpágina, CTA primário, ponto de não lido.
- **Central (08)**: sem trilha e sem abas, KPIs com rótulo em cima, pares de botões em uma linha, textos do Stitch, sem emoji.
- **Elenco (09)**: celular com máscara.
- **Sorteio (15)**: barra do Preto em prata, trilha de etapa com selo, pares de botões.
- **Aberturas e Reordenar fila**: subpáginas com ações fixas no rodapé. Em Aberturas, selos clicáveis, controles do tema e os bugs de "undefined" e do limite.

## Goals / Non-Goals

**Goals:**
- Cada tela, ao lado da sua referência, mostra a mesma estrutura, hierarquia, componentes, cores e textos fixos. Os dados podem ser diferentes.
- Corrigir nos componentes base antes das telas, para que cada tela herde a correção.

**Non-Goals:**
- Igualdade de pixel com o Stitch: fontes, quebras de linha e dados de exemplo podem variar.
- Reescrever a lógica das telas. A estrutura de dados e os hooks continuam como estão.

## Decisions

1. **Base antes das telas.** O lote 2 corrige os componentes compartilhados (moldura, AdminShell, Card em destaque, StatCard, selo de papel, RankRow em contêiner, par de botões, `Select` e `TimeField` do tema, máscara de celular), com testes de componente. As telas só consomem os componentes. *Alternativa descartada*: corrigir tela a tela, que deixaria o mesmo erro espalhado e geraria diffs conflitantes entre workers.
2. **Subpágina como variante da moldura.** `AppShell` ganha o modo `subpage` (voltar, título, slot à direita) e deixa de mostrar o cabeçalho e a barra nesse modo. As rotas `/avisos`, `/admin/aberturas` e `/admin/fila` usam esse modo. O voltar usa `router.back()` quando existe histórico do app e cai na rota pai fixa (Gerenciar lista ou Início). *Alternativa*: um layout separado por rota, que duplicaria o Toast, o banner offline e o tratamento do `?n=`.
3. **`bottomNavIndex`: todo `/admin*` → Partida.** É uma regra simples e já coberta por teste unitário existente, que só precisa de casos novos.
4. **AdminShell no padrão do Stitch.** Ordem: trilha → título → descrição → chips. Os chips vêm do registro de módulos atual e quebram linha. A prop `hideNav` atende a Central, e a prop `stage` atende a trilha de etapa ("← Admin / ETAPA n DE 4 · X" + selo). O `TabRail` com ícones continua só onde o Stitch tem segmentado (Súmula: "Ao vivo / Checagem / Fim").
5. **Selo clicável (`ToggleBadge`).** É um botão com `aria-pressed` e a aparência do selo de status: verde "Ativa"/"Ativo" ligado, neutro "Inativa"/"Inativo" desligado. Tem alvo de 44 px por padding e funciona por teclado. Substitui os interruptores em Aberturas. *Alternativa*: manter o interruptor, descartada por decisão do Lucas.
6. **Textos fixos.** Cada worker copia os textos fixos da `code.html` da sua tela. Módulos que não existem no Stitch (Aberturas, Reordenar fila na Central) ganham descrição curta no mesmo tom ("Abertura automática, vagas e multa"). Os testes Vitest e E2E que dependem de texto são atualizados no mesmo lote.
7. **Horário de entrada na API.** `RegistrationPlayerDto` ganha `EnteredAt` (UTC), um campo aditivo e opcional no cliente: `ConfirmedAt` para confirmados e `WaitlistedAt` para quem está na fila (com `CreatedAt` como reserva para linhas antigas). A reentrada reaproveita a linha e o `Renumber` reescreve `UpdatedAt` a cada mudança de posição, então `UpdatedAt` não serve. Decisão do Lucas (05/12/2026): coluna anulável nova `MatchRegistrations.WaitlistedAt`, gravada em `WaitlistLogic.SetPosition` só quando a inscrição entra na fila (reordenar não muda). Migração aditiva `RegistrationWaitlistedAt` em SQLite e Postgres. Os workers não rodam dotnet, então essa tarefa fica com o orquestrador.
8. **Spec de capturas.** Novo `e2e/stitch-review.spec.ts`, que só roda com `STITCH_REVIEW_DIR`. Os dados de exemplo e a simulação ficam em `e2e/fixtures/mock-api.ts`, extraídos do spec do README, que passa a importar de lá. Cada tela do Stitch é um passo nomeado com a pasta do Stitch. Um script `scripts/stitch-pairs.mjs` renderiza as `code.html` e gera os pares, usando o Playwright já instalado. As imagens vão para uma pasta ignorada pelo git e ficam disponíveis para revisão local (o Lucas decidiu não anexá-las ao PR). *Alternativa*: `toHaveScreenshot`, descartada por decisão do Lucas.
9. **Telas que quebram com coleção vazia.** A causa observada é a simulação devolver `{}`. A correção tem duas partes: a simulação devolve o formato real, e as telas tratam `null` e lista vazia com o estado vazio previsto ("list.filter is not a function" na Súmula indica falta de defesa). Cada tela ganha um teste Vitest de lista vazia.

## Risks / Trade-offs

- [Textos mudam e quebram o E2E e o Vitest] → Seletores por papel e rótulo, atualizados no mesmo lote da tela. O gate roda a suíte inteira.
- [Subpágina sem barra inferior dificulta a navegação] → O voltar é sempre visível e cai na rota pai quando não há histórico (link direto ou push).
- [O Stitch tem só um estado por tela e alguns estados do app não têm referência] → Estados sem referência seguem os componentes base, e o revisor aponta o que destoar.
- [O `select` estilizado perde a aparência nativa no iOS] → Mantém o `<select>` nativo, troca só a aparência (`appearance: none`, seta do tema) e preserva o seletor do sistema e a acessibilidade.
- [Workers paralelos editando os mesmos componentes] → A base é o lote 2, sequencial. Os lotes de tela só tocam em `app/<rota>` e nos componentes exclusivos daquela tela.

## Migration Plan

Migração aditiva única (`RegistrationWaitlistedAt`: coluna anulável, sem preenchimento). O deploy é normal da web e da API, e o campo novo é aditivo: um cliente antigo ignora o campo e um cliente novo trata a ausência. O rollback é um revert do PR.
