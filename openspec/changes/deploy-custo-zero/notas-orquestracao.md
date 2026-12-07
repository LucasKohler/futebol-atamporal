# Notas de orquestração: deploy-custo-zero
Sessão 1 | Codex | 2026-12-07 | ADE: Orca run_2fed8e10d2ed | branch: LucasKohler/Deploy-Futebol
Próxima tarefa: validar as entregas de testes 1.1, 3.1, 4.1 e 5.1 antes das implementações.

## Decisões
- A proposta é o único change ativo no worktree. Baseline 37d64d1. OpenSpec spec-driven, 0/16, validação estrita aprovada.
- A proposta está local e não rastreada. Os briefings referenciam o caminho absoluto para leitura, de modo que cada worker altere somente seus próprios arquivos.
- Preparação e validações locais. Os passos operacionais M1–M9 ficam com Lucas, conforme a proposta.

## Tentativas rejeitadas
- Nenhuma.

## Pendências
- Gates dos testes iniciais, implementação, gates completos e revisão Gemini.

## Workers em andamento
- ctx_215b2438d3d8: 1.1, testes do endpoint (sched-tests).
- ctx_e69fa9ceee34: 3.1, testes de configuração Mercado Pago (mp-tests).
- ctx_d23e677bda74: 4.1, contratos do provisionamento (provision-tests).
- ctx_ed2d6146abe7: 5.1, contratos do workflow (deploy-tests).

## Resultados
- 3.1 aceita. Commit do worker df9369f, .NET 10.0.404 em C:/Users/lucas/.dotnet/dotnet.exe. O gate reproduziu 13 falhas esperadas da funcionalidade ausente e 43 testes verdes.
- OpenCode bloqueia shell de orca e dotnet neste projeto. O coordenador executa o gate e registra a conclusão após verificar o commit e a saída final do worker.
