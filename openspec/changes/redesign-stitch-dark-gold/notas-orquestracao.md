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

## Pendências (passo F.3)
1. `dotnet test` da API com o SDK 10.
2. Resumo das delegações a partir de `.agents/orquestracao.log`.
3. Revisão do Codex FEITA (ctx_eb9791eeecac). Achados abertos abaixo: corrigir, ou o Lucas decidir quais ficam.
4. 1 retain no Hindsight (bank eng-futebolatemporal, até 2.500 caracteres).
5. PR com as capturas anexadas.

## Workers em andamento
- Nenhum. Run sem mensagens.

## Achados da revisão do Codex (nenhum corrigido ainda; API não roda aqui, SDK 9)
- P1 RegistrationService.cs:59-63 e :350-353: com promoção automática desligada, a saída deixa vaga e um novo inscrito entra confirmado à frente da fila.
- P2 PixPaymentService.cs:900-909: KPIs gerais ignoram CancellationFines pagas/pendentes.
- P2 PixPaymentService.cs:449-463: simulate-expire deixa o dono da cobrança agir; simulate-approve exige admin (design pede a mesma guarda). O teste atual aceita o acesso do membro.
- P2 RegistrationSchedulePolicy.cs:42-50: LastBefore remapeia abertura posterior ao jogo para a semana anterior; jogo quinta 20h com mensalistas sexta 10h/avulsos sábado 10h é aceito, mas o cenário exige rejeição.
- P2 web/admin/fila/page.tsx:56-78: Salvar ordem faz vários POSTs sequenciais; conflito no 2º persiste o 1º e recarrega ordem parcial.
- Não revisado: estilo fino, execução da API, PostgreSQL real, Pix externo, cada um dos 263 arquivos.
