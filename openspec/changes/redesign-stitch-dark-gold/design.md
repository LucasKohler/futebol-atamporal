# Design

## Context

### Mapa de contexto

| Área | Estado atual | Referência Stitch | Diferença |
|---|---|---|---|
| Tokens (`apps/web/src/app/globals.css`, `tailwind.config.ts`) | Tema claro: `bg-page #f8f9ff`, primário verde `#065f46`, info azul, `scrim` azul-marinho; aliases Material 3 (`on-surface`, `surface-container*`, `pitch-green-container`) e literais (`#d3e4fe`, `#ffdad6`, `#707974`) | Tema escuro: `ink-*`, `gold-*`, semânticos novos, `surface-raised`, `podium-*`, elevações com brilho | Trocar valores, criar tokens que faltam, remover aliases e literais |
| Tipografia (`layout.tsx`) | Só Inter; escala `display/headline/body/label` | Barlow Condensed, Inter, Permanent Marker, Roboto Mono; 19 estilos | Adicionar fontes e escala nova |
| Ícones | `NavIcon`/`AdminIcon` próprios + emoji de time (`lib/teams.ts`) | Material Symbols Outlined; sem emoji de UI | Fonte de ícones única, remover emoji |
| Motion (`lib/motion.ts`, keyframes `fa-*`) | Tokens 80–480 ms, `score-in`, `team-pulse`, `sheet-in`, `check-draw`, `dot-pulse` | + `ambient`, `shimmer`, `stagger`; 5 momentos; estados; menos movimento | Completar e coreografar |
| Navegação (`AppShell`, `AdminShell`, `AdminDrawer`, `TabRail`) | Barra de 4 itens (já igual); admin com drawer/abas próprias | Cabeçalho com avatar/logotipo/sino; admin usa a mesma barra + trilha e abas | Unificar shell, cápsula deslizante |
| Home (`app/page.tsx`, `lib/homeStage.ts`) | Estágios `none/confirm/closed/play/other`, sem Hero | Hero + 4 estados P1–P4 | Hero novo, estados de diária pendente/atrasada |
| Partida/admin (`app/partida`, `components/admin/*`) | Lista, fila, sorteio, súmula, checagem e fechamento já existem | `04a/04s/15/16b/17/18b` + telas novas Aberturas e Reordenar fila | Reskin + 2 telas novas |
| Rankings (`app/rankings`) | Abas Artilharia e Cores e rodadas | 4 abas, filtros Mês/Ano, pódio | Abas Prêmios e Histórico |
| Pix (`components/pix/*`, `PixAdmin`) | Folha, polling, `simulate-approve` | Estados verificando/confirmado/expirado; simular expiração | Estados visuais + endpoint |
| API (`apps/api`) | `ThreeColorDraw.Colors = ["Vermelho","Preto","Verde"]`; janelas por partida (`MonthlyRegistrationOpensAt`/`CasualRegistrationOpensAt`); sem agenda, sem multa, sem job de abertura | Laranja; agenda semanal; multa; promoção configurável | Domínio + migrações |

### Dependências e riscos já visíveis
- Cores de time são strings persistidas (sorteio, times, jogos, súmula, possivelmente JSON). Renomear exige migração de dados em SQLite e PostgreSQL.
- Deploy em Cloud Run escala a zero: um timer em processo não garante disparo no horário exato.
- `jornada-principal.spec.ts` e testes Vitest usam textos e classes que vão mudar.

## Goals / Non-Goals

**Goals**
- Paridade visual e de comportamento com as 31 telas e os 3 documentos de `references/stitch-export-2026-12/`.
- Base de tokens e componentes que impeça regressão (testes estáticos de tokens, contraste e alvo de toque).
- Back-end mínimo para as telas novas: agenda de aberturas, multa, promoção configurável, cor Laranja e simulação de expiração.

**Non-Goals**
- Tema claro, layout desktop dedicado, troca de provedor Pix, mudança na duração da sessão (28 dias).

## Decisions

1. **Trocar os valores dos tokens, não os nomes usados nas telas.** Os nomes semânticos (`page`, `card`, `fg-*`, `line-*`, `action-*`) já existem no Tailwind; o tema muda em `globals.css`. Depois, os aliases Material 3 e literais são removidos tela a tela com um teste estático que falha se reaparecerem. Alternativa descartada: reescrever todas as classes de uma vez (diff gigante, difícil de revisar).
2. **Fontes via `next/font/google`** (Barlow Condensed 700/800 normal+itálico, Inter, Permanent Marker, Roboto Mono) e **Material Symbols Outlined por `next/font/google`** com `display: block` e subconjunto por eixo fixo, evitando CDN em runtime. Um componente `<Icon name>` substitui `NavIcon`/`AdminIcon`.
3. **Motion em CSS puro** (variáveis + keyframes + classes utilitárias) e um hook `useReducedMotion` só onde o JS decide a coreografia (placar, cascata, Hero de primeira sessão via `sessionStorage`). Sem biblioteca de animação.
4. **Shell único.** `AppShell` ganha cabeçalho e cápsula deslizante; `AdminShell` passa a ser só trilha + abas dentro do mesmo shell; `AdminDrawer` é removido.
5. **Home derivada de estado puro.** `homePlan()` passa a devolver `{ hero, cards[] }` com os 4 estados P1–P4 e prioridade (diária atrasada > dia de jogo > inscrição > encerrada). Estatísticas do Hero vêm do endpoint de temporada (mês corrente) + histórico do jogador, sem endpoint novo.
6. **Cor Laranja no domínio** (decisão do usuário). Migração EF Core com `UPDATE ... SET color = 'Laranja' WHERE color = 'Vermelho'` nas colunas de cor e `replace()` nos campos JSON que guardam cor; `ThreeColorDraw.ColorOf` normaliza "Vermelho" → "Laranja" na leitura (a cor só é persistida em `MatchTeam.Name`; súmulas referenciam times por id, então não há JSON a migrar).
7. **Agenda de aberturas no `GroupSettings`** (JSON já existente do grupo: `RegistrationSchedule` com ativo, dia/hora da partida, local, título, limite, dia/hora de mensalistas e de avulsos; `AutoPromoteWaitlist` ao lado). Sem entidade nova; a política pura `RegistrationSchedulePolicy` valida e calcula a próxima ocorrência. A tela do Stitch mostra um só horário; o domínio já separa mensalistas e avulsos, então a tela mostra as duas linhas. Partidas continuam guardando as janelas por partida, calculadas da agenda; o limite por partida segue no `PUT /api/matches/{id}` existente.
8. **Materialização preguiçosa + verificador periódico.** A próxima partida é criada (idempotente, com índice único por grupo + data local) ao ler `matches/upcoming` (o que cobre a rodada recém-concluída) e por um `BackgroundService` com `PeriodicTimer` de 1 min que também dispara o aviso "Lista da pelada liberada" (marcado como enviado na partida). Funciona com Cloud Run escalado a zero porque a leitura também materializa; o aviso pode atrasar até a próxima requisição/instância — aceito.
9. **Multa como nova cobrança** (`CancellationFine`) ao lado das diárias, reaproveitando o fluxo Pix (`api/payments/multas/{id}/pix`) e a auditoria. A regra fica numa política de domínio pura (`CancellationFinePolicy`) testada isoladamente. Mensalistas também são multados (multa é penalidade, não diária); pode ser revisto sem migração.
10. **`simulate-expire`** espelha `simulate-approve`: mesma guarda de modo simulado, 404 fora dele.
11. **Histórico geral** pede agregado de todo o período: o endpoint de temporada ganha `all=true` (sem ano/mês); totais de rodadas, gols e atletas são somados no cliente.

## Risks / Trade-offs

- [Migração de cor falha em JSON aninhado] → testes de migração com banco SQLite semeado com sorteios antigos; script de verificação conta "Vermelho" restante = 0.
- [Contraste do dourado em textos pequenos] → teste de contraste dos pares de tokens; `text-brand` só em títulos ≥ 18 px ou negrito.
- [Fonte de ícones pesada] → subconjunto do Material Symbols e `font-display: block` com largura reservada para evitar texto do ligature aparecendo.
- [Aviso de abertura atrasado no Cloud Run] → documentado; opção futura de Cloud Scheduler chamando um endpoint interno.
- [Regressão do E2E] → cada grupo de telas atualiza seus seletores no mesmo PR; seletores por papel/rótulo acessível em vez de classe.
- [Multa contestada pelos jogadores] → dispensa pelo admin com motivo e aviso antes de confirmar a saída.

## Migration Plan

1. Tokens e fontes entram primeiro com os nomes atuais, o app inteiro fica escuro de uma vez (sem estado misto claro/escuro).
2. Migração de cor roda no deploy da API antes do front que espera "Laranja"; o front aceita os dois nomes até o fim da mudança.
3. Agenda e multa nascem desativadas; o admin ativa pela tela nova.
4. Rollback: front volta pela versão anterior; a migração de cor tem `Down` que não reverte (Laranja permanece) — aceitável porque a leitura do front antigo exibe a cor por fallback neutro com o nome.

## Open Questions

Nenhuma bloqueante. Decisões tomadas com o usuário em 04/12/2026: Laranja no domínio com migração; aberturas recorrentes, multa e promoção configurável nesta mudança; sessão continua 28 dias; incluir `simulate-expire`.
