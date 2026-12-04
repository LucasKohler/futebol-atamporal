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
3. Revisão do diff pelo Codex (skill `tarefa`, passo 6).
4. 1 retain no Hindsight (bank eng-futebolatemporal, até 2.500 caracteres).
5. PR com as capturas anexadas.

## Workers em andamento
- Nenhum. Run sem mensagens.
