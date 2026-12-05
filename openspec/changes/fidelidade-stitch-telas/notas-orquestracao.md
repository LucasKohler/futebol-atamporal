# Notas de orquestração: fidelidade-stitch-telas
Sessão 1 | Claude (Opus 5.5) | 2026-12-05 | ADE: Orca run_c805f3df981b | branch: LucasKohler/feat/review-design
Próxima tarefa: conferir 1.1 e 1.3 (gate 3); depois lançar 1.2 (task_e472990620ca, dep. de 1.1).

## Decisões (com o porquê)
- Lote 1 = 1.1, 1.2, 1.3 por worker; 1.4 é verificação do orquestrador.
- 1.1 e 1.3 em paralelo: arquivos não se cruzam (e2e/ vs src/app).
- Workers só têm shell `npm --prefix apps/web*` e git: playwright via `npm --prefix apps/web exec -- playwright ...`.
- 1.1 deixa o estado da simulação configurável (overrides) para os estados P1–P4, ao vivo, checagem, fim, 2º no ranking usados em 1.2.
- 6.4 (API, dotnet) fica com o orquestrador, como na proposta.

## Preferências e correções do Lucas
- Usar a orquestração do Orca (lembrete na sessão 1).

## Tentativas rejeitadas (tarefa: motivo)

## Pendências e dúvidas abertas
- Recall no Hindsight da sessão 1 foi interrompido (sem resultado).

## Workers em andamento (dispatch: tarefa)
- ctx_4e2ca6ff59c3: 1.1 (task_a127fafac477), worktree fst-1-1-mock-api
- (1.3 aceita, commit trazido e worker liberado)
- 1.2: task_e472990620ca pendente (deps 1.1); iniciar com worker-start após aceitar 1.1
