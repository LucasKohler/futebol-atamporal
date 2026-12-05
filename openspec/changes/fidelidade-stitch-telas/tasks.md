# Tasks

Validador web: `npm --prefix apps/web ci` (worktree novo) e depois `cd apps/web && npm run lint && npm run typecheck && npm test && npm run build`. Validador API: `dotnet test apps/api/FutebolAtemporal.slnx` (Docker `mcr.microsoft.com/dotnet/sdk:10.0` se o .NET local falhar). REF visual: `references/stitch-export-2026-12/<tela>/code.html`, sempre em 375 px. Gate de tela: rodar o spec de capturas (2.2) e anexar os pares da tela ao lote.

## 1. Lote 1: capturas e simulação

- [x] 1.1 [opencode] Extrair a simulação e os dados de exemplo de `e2e/readme-screenshots.spec.ts` para `e2e/fixtures/mock-api.ts`, sem mudar o resultado do spec do README. Completar a simulação com o formato real das respostas de Mensalidades, Diárias, Transações Pix, Notificações do admin, Súmula ou registro do dia e Partida do admin; os tipos vêm de `src/lib/api.ts`, e nenhuma rota pode devolver `{}` onde o cliente espera lista. ALVOS: `e2e/fixtures/mock-api.ts`, `e2e/readme-screenshots.spec.ts`. VALIDADOR: web + `npx playwright test readme-screenshots --list`.
- [x] 1.2 [opencode] Criar `e2e/stitch-review.spec.ts` (só roda com `STITCH_REVIEW_DIR` e no projeto `mobile-375`), com um passo por pasta de `references/stitch-export-2026-12/`. Cada passo leva a simulação ao estado da tela (P1–P4 da Home, 05b com o jogador em 2º, folha Pix 07d aberta, 16b ao vivo, 17 checagem, 18b fim e melhores etc.) e grava `<pasta>.png` em página inteira. Criar `scripts/stitch-pairs.mjs`, que renderiza cada `code.html` em 375 px e gera `pairs/<pasta>.png` (Stitch à esquerda, app à direita). Ignorar a pasta de saída no git. REF: spec `visual-fidelity-review`. VALIDADOR: web + execução com `E2E_BASE_URL` de um `next dev` na porta 3100, gerando 31 capturas e 31 pares.
- [x] 1.3 [opencode] Tratar coleções vazias ou nulas nas telas que quebram: `app/admin/mensalistas`, `app/admin/notificacoes`, `app/admin/registro` ("list.filter is not a function") e `app/partida` como admin, mostrando o estado vazio previsto. TESTES: um caso Vitest de lista vazia por tela. ALVOS: as páginas e os componentes que elas usam. VALIDADOR: web.
- [x] 1.4 [claude] Verificar o lote: rodar 1.2 e confirmar 31 capturas sem "Application error"; guardar os pares como linha de base "antes" na pasta de notas da orquestração.

## 2. Lote 2: moldura e navegação

- [x] 2.1 [opencode] `AppShell`: logotipo alinhado à esquerda, logo após o avatar, e modo `subpage` (voltar redondo, título display, slot à direita, sem cabeçalho do app e sem barra inferior), com voltar por `router.back()` e rota pai de fallback. `lib/shell.ts`: todo `/admin*` → índice 1 (Partida). TESTES: cenários "Logotipo à esquerda", "Central do admin ativa Partida", "Sem barra inferior" e "Voltar da subpágina" do spec `app-navigation`. ALVOS: `components/AppShell.tsx`, `lib/shell.ts` e testes. VALIDADOR: web.
- [x] 2.2 [opencode] `AdminShell`: ordem trilha → título → descrição → chips sem ícone que quebram linha (a partir do registro de módulos), prop `hideNav` para a Central e prop `stage` para "← Admin / ETAPA n DE 4 · X" com selo à direita. O `TabRail` com ícone fica só nos segmentados que o Stitch mostra (Súmula). REF: `09`, `10`, `14`, `15`, `16b`. TESTES: cenários "Chips depois do título" e "Etapa do dia na trilha". ALVOS: `components/admin/AdminShell.tsx`, `AdminTabs.tsx`. VALIDADOR: web.
- [x] 2.3 [opencode] Central de avisos como subpágina: "Marcar lidas" no cabeçalho, "Ativar notificações" primário, não lido com borda dourada, ícone em círculo contornado e ponto dourado à direita, "N NÃO LIDOS" na linha de "Últimas 24 horas", e textos fixos de `20`. TESTES: cenários "Destaque de não lido" e "Push desativado". ALVOS: `app/avisos/page.tsx`, `components/notifications/*`. VALIDADOR: web + par `20` gerado.

## 3. Lote 3: componentes base

- [x] 3.1 [opencode] Ajustar os componentes base aos cenários do spec `ui-design-system`:
  - card em destaque com borda `gold-700` e brilho;
  - StatCard com rótulo em cima e borda;
  - RankRow em contêiner `surface-subtle` com divisórias e posição em Barlow itálico;
  - par de botões secundários em uma linha (ícone de 18 px, sem quebra);
  - selo de papel com contorno e ponto;
  - `ScreenTitle` sem `highlight` por padrão.

  TESTES: um caso Vitest por cenário em `components/ui/ui.test.tsx`. ALVOS: `components/ui/*`. VALIDADOR: web.
- [x] 3.2 [opencode] Criar `Select` e `TimeField` com a aparência do tema (`appearance: none`, seta e relógio do tema, raio 12), `ToggleBadge` (botão com `aria-pressed`, verde ligado e neutro desligado, alvo de 44 px) e `formatPhone` ("(11) 98888-0000" e "11 99999-9999"). Nenhum campo deve renderizar "undefined" ou "null". TESTES: cenários "Select sem seta nativa", "Valor ausente", "Selo clicável alterna estado" e "Celular no Elenco". ALVOS: `components/ui/*`, `lib/format*.ts`. VALIDADOR: web.

## 4. Lote 4: telas do jogador

- [x] 4.1 [opencode] Home P1–P4: Hero, card de próxima ação e atalho Pix iguais a `03_p1`–`03_p4` (stat tiles alinhados à esquerda com divisórias, título da partida em texto normal, selo de vagas e textos fixos). ALVOS: `app/page.tsx`, `lib/homeStage.ts` (só apresentação). TESTES: Vitest atualizado para os textos novos. VALIDADOR: web + pares `03_*`.
- [x] 4.2 [opencode] Partida do jogador (`04s`): "PRÓXIMA PELADA" toda em `text-primary`, selos e card no padrão do Stitch, e estado ao vivo com times e tabela. ALVOS: `app/partida/page.tsx` (ramo do jogador), `components/live/*`. VALIDADOR: web + par `04s`.
- [x] 4.3 [opencode] Rankings (`05`, `05b`, `21`–`23`):
  - filtros Mês e Ano em `Select` lado a lado nas abas Artilharia, Cores e Prêmios, ausentes no Histórico;
  - abas em chips que quebram linha;
  - Cores com borda da cor do time e sem barra;
  - totais do Histórico centralizados, só o 1º em dourado;
  - "GERAL · HISTÓRICO".

  TESTES: cenários do spec `rankings-ui` ("Link direto" continua passando). ALVOS: `app/rankings/page.tsx`. VALIDADOR: web + pares.
- [x] 4.4 [opencode] Perfil (`06`) e Pagamentos (`07`, `07d`): StatCard e selo de papel; card da diária com o selo no canto superior direito e o valor na mesma linha do vencimento; folha Pix igual a `07d`; textos fixos do Stitch. ALVOS: `app/perfil/page.tsx`, `app/pagamentos/page.tsx`, `components/pix/*`. VALIDADOR: web + pares.
- [x] 4.5 [opencode] Login, Cadastro, Configuração inicial e Esqueci a senha (`01`, `02`, `24`, `24b`): espaçamentos, subtítulo do grupo com local, "ADMIN" sem destaque e textos fixos. Mantém "28 dias". ALVOS: `app/login`, `app/cadastro`, `app/configuracao-inicial`. VALIDADOR: web + pares.

## 5. Lote 5: telas do admin (gestão)

- [x] 5.1 [opencode] Central do admin (`08`): sem trilha e sem chips, KPIs com StatCard, stepper, par de botões em uma linha, descrições dos módulos do Stitch sem emoji (Aberturas: "Abertura automática, vagas e multa"; Reordenar fila: "Ordem da fila de espera e promoções"), sem o chip "Modo simulador" no topo. TESTES: cenário "Descrição de módulo da Central". ALVOS: `app/admin/page.tsx`. VALIDADOR: web + par `08`.
- [x] 5.2 [opencode] Elenco (`09`) com celular mascarado. Mensalidades, Diárias e Transações Pix (`10`, `11`, `12`) com chips "Cobranças mensais / Diárias / Pix / Vínculos" e cards do Stitch. Notificações do admin (`14`). ALVOS: `app/admin/elenco`, `app/admin/mensalistas`, `components/admin/pix/*`, `app/admin/notificacoes`. VALIDADOR: web + pares.
- [x] 5.3 [opencode] Gerenciar lista (`04a`): contadores, atalhos Aberturas e Reordenar fila, linhas com função e vínculo, e menu "⋯". ALVOS: `app/partida/page.tsx` (ramo do admin), `components/admin/RegistrationControls.tsx`. VALIDADOR: web + par `04a`.

## 6. Lote 6: dia de jogo e subpáginas do admin

- [x] 6.1 [opencode] Sorteio (`15`): trilha de etapa com selo "Confirmado", barra do Preto em prata (`silver-300`), par "Copiar lista / Refazer" em uma linha e card "Equilíbrio da linha". TESTES: teste da cor da barra por time. ALVOS: `app/admin/sorteio/page.tsx`. VALIDADOR: web + par `15`.
- [x] 6.2 [opencode] Súmula ao vivo, Checagem do dia e Fim e melhores (`16b`, `17`, `18b`): trilha de etapa com "Fora: <cor>", segmentado "Ao vivo / Checagem / Fim", placar, chips de quem marcou, pênaltis e primário fixo. ALVOS: `app/admin/registro/page.tsx`, `components/admin/live/*`. VALIDADOR: web + pares.
- [x] 6.3 [opencode] Aberturas da lista (`nova_configurar_aberturas_da_lista`): subpágina com selo "Admin", `ToggleBadge` no lugar dos interruptores, `Select` e `TimeField` do tema, limite visível entre −/+, multa sem "undefined" e "Salvar configuração" fixo no rodapé. Mantém mensalistas, avulsos, partida e local. TESTES: cenários do spec `registration-openings`. ALVOS: `app/admin/aberturas/page.tsx`. VALIDADOR: web + par.
- [x] 6.4 [claude] API: acrescentar `EnteredAt` (UTC) a `RegistrationPlayerDto`, preenchido conforme design.md, decisão 7 (confirmar antes se a reentrada reaproveita a linha). Cobrir com teste de integração os cenários "Campo presente na fila" e "Reentrada na fila". Exceção à delegação: os workers não rodam dotnet. ALVOS: `Application/Matches/MatchContracts.cs` e o mapeamento. VALIDADOR: API.
- [x] 6.5 [opencode] Reordenar fila (`nova_reordenar_fila_e_ajustes`): subpágina com selo "<n> na fila", caixa de instrução com ícone, título "Ordem atual da fila" com o nome da pelada, lista com divisórias, ordinal em Barlow itálico, "Avulso · entrou às HH:mm" no fuso do grupo a partir de `enteredAt` (sem o campo, mostra só o vínculo) e ações fixas no rodapé. TESTES: cenários do spec `match-registration-ui`, incluindo os já existentes. ALVOS: `app/admin/fila/page.tsx`, `src/lib/api.ts` (tipo). Depende de 6.4. VALIDADOR: web + par.

## 7. Verificação final

- [x] 7.1 [claude] Rodar o spec de capturas completo e revisar os 31 pares contra o Stitch. Checar que nenhuma rota tem `scrollWidth` maior que a janela em 320 px. Rodar os validadores web e API e o E2E `jornada-principal`. Verificar: 31 pares gerados localmente (revisão sob demanda, sem anexar ao PR, por decisão do Lucas) e validadores verdes.

## Workflow follow-up

- Revisão cruzada do diff pelo Codex (`~/eng-home/REVIEW.md`), com o PR em rascunho e OK do Lucas.
- Atualizar as screenshots do README com o spec do README depois do merge (opcional).
- Retain no Hindsight e arquivar o change.
