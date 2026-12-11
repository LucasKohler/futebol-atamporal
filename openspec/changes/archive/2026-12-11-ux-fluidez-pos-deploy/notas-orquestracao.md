# Notas de orquestração: ux-fluidez-pos-deploy
Sessão 6 | Codex | 2026-12-11 | ADE: Orca run_05df3dd9b455 | branch: LucasKohler/Correções-fluidez/design
Próxima tarefa: aguardar o OK de Lucas para push e PR em rascunho. Os seis achados de UX estão corrigidos e validados localmente. O gate 6.5 foi concluído.
Change parte de 19/19 em 4dd4eb8. O histórico completo dos lotes 1 a 5 está nesse commit.

## Decisões
- Lucas pediu corrigir os seis achados da rodada 2 antes de decidir sobre push e PR em rascunho. O push e o PR continuam aguardando esse OK.
- Vale a tabela atual de AGENTS.md: Codex gpt-6.2-sol medium orquestra, Pi usa a configuração padrão de modelo e esforço, OpenCode é reserva se o Pi falhar. Gemini 5.5 já encerrou as duas rodadas previstas.
- Sessão e grupo preservam disparo inicial em paralelo. Uma identidade ainda sem confirmação não pode reaproveitar grupo de uma tentativa anterior. A recuperação de uma rota protegida usa a moldura comum fora da Home; a Home já tem ação própria.
- Preservar validação de credenciais do Login, grupo ausente legítimo, redirect em 401 confirmado e guards de geração para logout e troca de conta.
- Sem instalação na filha. Validadores rodam na worktree principal. Baseline: 847 Vitest, 452 .NET e 44 Playwright a 375 px. Para .NET usar ~/.dotnet/dotnet.exe (10.0.404).

## Revisão Gemini 5.5
- Intervalo das duas frentes: a8ff23674f8b965e3cc76df323996a02642d25d0..50ffe634f5f37aecc96dd00d88d8584da5cb4e31.
- 5.5A telas e identidade: task_9d08df6c59e8 / ctx_e264ca0e1e43, relatório revisao-5.5A-telas-identidade-rodada-2.md.
- 5.5B fluidez e dados: task_78d82ca11b2f / ctx_6ff371d253f1, relatório review-5.5B-fluidez-dados-r2.md.
- Alta: timeout de /me deixa Avisos, Rankings, Aberturas, Reordenar fila e Partida sem nova tentativa. Reproduzido em Chromium com API simulada.
- Médias: falha de grupo após login pode travar loading ou deixar grupo vazio sem erro. Após timeout de /me e antigo grupo em cache, retry confirmou nova conta e pediu pagamentos com ID do grupo anterior. Segundo cenário reproduzido com API simulada.
- Baixas: Partida oculta falha de listar partidas do admin sem partida aberta, banner pré-hidratação do iOS traz instrução de Chromium e recuperação da fila mantém aviso de recarga antigo.

## Entregas do Lote 6
- 6.1 aceita: task_9e262310ebe4 / ctx_479ca12a25aa. Lint e typecheck limpos. 851 testes passaram, incluindo 847 do baseline, e 5 falharam pelos motivos previstos (duas rotas sem recuperação, duas falhas de applyUser e grupo antigo reaproveitado). Logs 6.1-gate-*.log.
- 6.2 sessão: task_c770b065d5cc / ctx_bbc9694d787c, filha 6.2-Sessao-Recuperacao, base dd1d012, dependência task_9e262310ebe4, briefing 6.2-sessao-recuperacao.md. Aceita: as cinco regressões de 6.1 passaram. Acesso direto recuperou nas cinco rotas, 401 seguiu para Login, login exigiu um POST e a troca de conta descartou grupo anterior em cache e em voo.
- 6.3 banner iOS: tentativa 1 task_be0acb42069e / ctx_7b9b62393e0e devolvida após Playwright medir o hero ainda em movimento (24 px). Tentativa 2 task_723a8e4875ff / ctx_24a3370a4361 aceita: sete testes de layout, texto correto e 16 px após confirmar sessão. Logs 6.3-gate-playwright.log e gate-screens-playwright.log.
- 6.4 Partida e fila: tentativa 1 task_74022ffe77a0 / ctx_0fb17d48882b, 26 testes focados verdes; gate de diff devolveu retry sem guarda de grupo e limpeza de recarga por parsing da mensagem. Tentativa 2 task_ffa96945ed46 / ctx_0d340666faf2 aceita. Histórico repete só seu GET e ignora respostas antigas; fila aguarda a rede, preserva aviso de gravação, mostra a ordem do servidor e não duplica POST. Logs gate-screens-rede.log.
- Três filhos Pi iniciados no mesmo Run, base 092047b.
- 6.5 gate integrado aceito, task_cc013e465980. Lint e typecheck limpos, 862/862 Vitest em 73 arquivos, build Next.js concluído, 45/45 Playwright a 375 px, 11 cenários dirigidos de rede e 5 cenários de regressão B4 verdes. Regeradas 21 capturas e 15 pares de 5.1. Logs gate-all-*.log, gate-network-rede.log e pasta capturas-375-6-final.
- API 452/452 após a correção de teste em 962eb5a. O cenário de multa antes fixava o vencimento em 11/12/2026 às 02:59:59 UTC, enquanto a consulta de pagamentos verificava a hora real. A partida agora cai numa quinta futura, e a asserção continua exigindo `Pending`, vencimento às 23h59min59s em São Paulo e pagamento por Pix. Logs gate-api-multa-repeticao.log e gate-api-multa-corrigido.log. OpenSpec em 24/24.

## Pendências
- A conferência em aparelhos reais Android e iOS segue pós-deploy. O cenário automatizado do banner usou Chromium com UA de Safari iOS a 375 px.

## Artefatos
- Relatórios Gemini, capturas 5.4, rede-5.5-sessao.cjs e gate-5.5-sessao-rede.log em C:/Users/lucas/AppData/Local/Temp/ux-fluidez-lote-4-gate/.
- Briefings, gates e comparativo-lote-6.png em C:/Users/lucas/AppData/Local/Temp/ux-fluidez-lote-6-gate/.
