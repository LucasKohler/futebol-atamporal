# Notas de orquestração: redesign-stitch-dark-gold
Sessão 3 | Claude (Sonnet 5.5) | 2026-12-04 | ADE: Orca run_38a619901589 | branch: LucasKohler/feat/ui-ux-redesign
Próxima tarefa: nenhuma (48/48). Falta o fechamento do change (passo F.3).

## Decisões (com o porquê)
- 15.3: comparei os 7 pares (login, home, partida, rankings, perfil, pagamentos, avisos). A estrutura bate; as diferenças são de dados da fixture (nomes, valores, 28 dias de sessão por spec x 14 no Stitch) e do indicador "N" do next dev.
- Único desvio visual real: cabeçalho do AppShell. Ajustado: avatar com anel dourado e fundo escuro, sino em botão circular com borda, linha inferior no cabeçalho (AppShell.tsx, NotificationBell.tsx; só tokens).
- Rankings: a aba "Histórico" fica fora da tela no TabRail rolável (com máscara de fade), enquanto o Stitch quebra em chips. Mantido: é o comportamento do TabRail. Se o Lucas preferir, trocar por quebra de linha.
- Capturas regeneradas em scratchpad/capturas (vão para o PR, não para o repo). Servidor 3100 encerrado.

## Verificado na sessão 3
- web: lint, typecheck, test (639), build e Playwright (375 px e reducedMotion: 5 passaram, 1 pulado) verdes; sem rolagem horizontal em 320 px.
- API: NÃO verificado nesta máquina. SDK 9.0.101 não lê .slnx nem mira .NET 10 (NETSDK1045). Rodar `dotnet test apps/api/FutebolAtemporal.slnx` com o SDK 10.

## Workers em andamento
- Nenhum. Run sem mensagens.

## Achados da revisão do Codex: TODOS corrigidos (workers opencode, sessão 3)
- P1 fila furada (RegistrationService): 8f6f072.
- P2 KPIs com multas + simulate-expire só admin (PixPaymentService): 45c4667.
- P2 salvar ordem da fila no web (menos POSTs via LCS + aviso de falha parcial): 08386d7. API só tem move individual.
- P2 agenda (RegistrationSchedulePolicy): 2de7d00. Regra heurística: abertura 5-6 dias antes do jogo é recusada (corte MaxOpeningDaysBeforeMatch = 4). Para jogo de quinta bate com o spec ("depois do início da partida da mesma semana"); para outros dias da semana é aproximação (ex.: sábado para jogo de segunda continua aceito). Confirmar com o Lucas se quer a regra por semana de calendário.
- NENHUMA correção de API foi executada (SDK 9 local, NETSDK1045). Só o web rodou (lint, typecheck, 642 testes).
- Não revisado pelo Codex: estilo fino, execução da API, PostgreSQL real, Pix externo, cada um dos 263 arquivos. As correções acima NÃO foram revisadas de novo.

## Pendências restantes (passo F.3)
1. `dotnet test apps/api/FutebolAtemporal.slnx` com o SDK 10 (obrigatório: 4 correções de API sem execução).
2. Resumo das delegações (log) e 1 retain no Hindsight (bank eng-futebolatemporal).
3. PR com as capturas anexadas.

## Segunda revisão do Codex (ctx_30ad82dd9920) e decisões do Lucas
- Fila, KPIs de multas e LCS: resolvidos.
- simulate-expire: DECISÃO DO LUCAS: dono OU admin, só em modo simulado (cenário do spec payments-pix-ui: "o jogador toca Simular expiração"). A guarda admin-only de 45c4667 foi revertida em 2045624 (código e teste antigos). O ajuste do fixf (botão só para admin) foi descartado.
- Agenda (2de7d00 reprovado: corte de 4 dias): refeita por semana de calendário segunda→domingo, abertura estritamente antes do início, mensalistas estritamente antes dos avulsos (commit seguinte). Se o Lucas preferir semana domingo→sábado, ajustar IsoDay.
- Ressalva conhecida, sem correção (pré-existente): KPI de pagamentos filtrado por matchId ainda soma mensalidades globais (PixPaymentService ~875-882).
- Após estas correções ainda não houve 3ª revisão. API segue sem execução local (SDK 9).

## Fechamento (sessão 3, Claude Opus 5.5)
- SDK 10.0.404 instalado só no usuário (~/.dotnet, via dotnet-install.ps1; o do sistema segue 9.0.101). Para rodar: DOTNET_ROOT=~/.dotnet, PATH com ele primeiro, DOTNET_MULTILEVEL_LOOKUP=0.
- `dotnet test apps/api/FutebolAtemporal.slnx` VERDE na HEAD 5e07702: Domain 226, Api 147.
- 3ª revisão do Codex (2045624 e 5e07702): ok, ctx_97fc001f6e1a. Só cobertura baixa: falta teste de mensalistas = avulsos, de Next em sábado/segunda, e o teste PixSimulateExpire:55 não verifica a nova cobrança que o nome promete.
- Retain no Hindsight: NÃO feito, servidor fora do ar (ECONNREFUSED). Fazer quando voltar.
- Resumo do log: 33 assumidas pelo orquestrador, 17 aceitas de workers, 2 aceitas na 2ª tentativa, 1 rejeitada (fixf, por decisão do Lucas).
