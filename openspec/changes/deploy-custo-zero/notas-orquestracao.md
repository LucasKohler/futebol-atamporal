# Notas de orquestração: deploy-custo-zero
Sessão 1 | Codex | 2026-12-07 | ADE: Orca run_2fed8e10d2ed | branch: LucasKohler/Deploy-Futebol
Próxima tarefa: verificar 1.2, 4.2 e 5.1 quando entregues.

## Decisões
- A proposta é o único change ativo no worktree. Baseline 37d64d1. OpenSpec spec-driven, 0/16, validação estrita aprovada.
- A proposta está local e não rastreada. Os briefings referenciam o caminho absoluto para leitura, de modo que cada worker altere somente seus próprios arquivos.
- Preparação e validações locais. Os passos operacionais M1–M9 ficam com Lucas, conforme a proposta.

## Tentativas rejeitadas
- Nenhuma.

## Pendências
- Gates dos testes iniciais, implementação, gates completos e revisão Gemini.

## Workers em andamento
- ctx_ee3c5f250f85: 1.2, implementação do POST e ciclo compartilhado (sched-trigger).



- ctx_ed2d6146abe7: 5.1, contratos do workflow (deploy-tests).

## Resultados
- 3.1 aceita. Commit do worker df9369f, .NET 10.0.404 em C:/Users/lucas/.dotnet/dotnet.exe. O gate reproduziu 13 falhas esperadas da funcionalidade ausente e 43 testes verdes.
- OpenCode bloqueia shell de orca e dotnet neste projeto. O coordenador executa o gate e registra a conclusão após verificar o commit e a saída final do worker.
- 1.1 aceita. Commit do worker 32ffb72, gate local com 8 falhas esperadas por ausência do endpoint e 29 casos verdes.
- 3.2 aceita: dda0bfd, com correção pequena 0147753 para omitir nomes de campos desconhecidos nas exceções. Suite MercadoPago/Pix: 56 casos verdes após a correção.
- 4.1 aceita: 442c786, bash -n verde e harness offline confirmou a distinção entre NOT_FOUND e PERMISSION_DENIED. Exit 2 esperado pela ausência do script da tarefa 4.2. Os 14 contratos serão executados com o script presente.
