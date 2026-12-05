# Notas de orquestração: fidelidade-stitch-telas
Sessão 1 | Claude (Opus 5.5) | 2026-12-05 | ADE: Orca run_c805f3df981b | branch: LucasKohler/feat/review-design
Lote 1 fechado (1.1, 1.2, 1.3, 1.4 aceitas; 3/3 de código vindas de worker, 1ª tentativa).
Próxima tarefa: 7.1 verificação final (orquestrador); depois revisão cruzada.

## Decisões (com o porquê)
- Workers só têm shell `npm --prefix apps/web*` e git: playwright via `npm --prefix apps/web exec -- playwright ...`.
- Simulação: `e2e/fixtures/mock-api.ts`, presets `createState({ stage: registration-open|match-day|round-closed|overdue; live: none|in-progress|check|closed; rankingPosition })`.
- Capturas (em apps/web): `STITCH_REVIEW_DIR=stitch-review E2E_BASE_URL=http://127.0.0.1:<porta> npx playwright test stitch-review --project=mobile-375` e `npm run stitch:pairs -- stitch-review`. Subir um `next dev` próprio em porta livre (a 3100 pode estar ocupada por outro worktree e servir outro código).
- Linha de base "antes": 31 pares em `antes/` desta pasta, fora do git (5,7 MB; `antes/.gitignore`). Anexar ao PR junto com os "depois".
- Lotes 2 e 3 em paralelo por arquivo: 2.1 (AppShell/shell.ts), 2.2 (AdminShell/AdminTabs), 3.1 (components/ui) juntos; 2.3 após 2.1; 3.2 após 3.1 (mesmos arquivos de ui).
- 6.4: coluna nova WaitlistedAt (decisão do Lucas, design 7 atualizado); migração RegistrationWaitlistedAt nas duas pastas; EnteredAt no fim do record.
- 6.4 (API, dotnet) fica com o orquestrador, como na proposta.

## Preferências e correções do Lucas
- Usar a orquestração do Orca (Run, task-create, worker-start new-child com --base-branch).
- Seguir todos os lotes nesta conversa, sem parar na virada, até a revisão cruzada.

## Tentativas rejeitadas (tarefa: motivo)
- nenhuma (2.2: script `worker:done` no package.json descartado no aceite; regra acrescentada ao common.md)

## Pendências e dúvidas abertas
- Na captura fullPage a barra inferior fixa aparece no meio da imagem (ex.: pares 10 e 16b). Avaliar no lote 2 (AppShell) ou no spec de capturas, escondendo elementos fixos ou capturando com a barra no fim.
- Revisão: `homeStage.feeDueText` troca 00:00 por "23:59" (fim do dia anterior); conferir se é aceitável. 4.1: P2 sem cards "Seu time/Partida #3" (MatchDetail não traz sorteio/placar).
- 4.3: filtros Mês/Ano aparecem em Cores e Prêmios (spec exige, Stitch 21/22 não mostra); 05b com valores fora de ordem por causa da simulação.
- 6.3: E2E de integração (admin, registration, payments) trocaram switch por button+aria-pressed; rodar a suíte integrada na 7.1. Dias abreviados no Select.
- 4.4: card Avisos do Perfil ainda usa o PushToggle antigo (texto e botão primário); 07d mantém aviso de modo de teste.
- 5.2: AdminShell mostra todos os chips de módulos acima do segmentado financeiro; Notificações mantém extras (3º lembrete, aviso iOS, 30 min, 'Ao tocar, abrir').
- 6.2: Desfazer da Súmula agora remove o último gol da partida (antes: o último do lado); seletor Dia da pelada extra. E2E integração matchday alterado.
- 2.3: linha da seção com rótulo à esquerda e contador à direita (Stitch invertido); seção "Anteriores" extra.
- Recall no Hindsight da sessão 1 foi interrompido (sem resultado).

## Workers em andamento (dispatch: tarefa)
- (5.3 aceita)
- (6.2 aceita) — todas as tarefas de código aceitas
- (6.1 aceita)
- (5.2 aceita; celular compacto no Elenco corrigido por mim, 8d0af50)
- Briefings em %TEMP%/fst (common.md + tNN.md)
- 3.1: ScreenTitle com `highlightBrand` opt-in; novos RankList, RoleBadge, ButtonPair, Button secondary-compact. 3.2: Select, TimeField, ToggleBadge, formatPhone em lib/phone.ts.
