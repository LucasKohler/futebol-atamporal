# Notas de orquestração: cold-load-lento-primeiro-acesso
Sessão 5 | agy (gemini-4-neon, medium) | 2026-12-19 | ADE: Orca (MODO ORCA) | branch: LucasKohler/cold-load-lento-primeiro-acesso
Próxima tarefa: Nenhuma (change concluído e arquivado)

## Decisões (com o porquê)
- Trilha Curta, Revisor Codex (gpt-6.2-sol, medium), Run run_23024eb3452e.
- Fatia 1 (API GET /api/home/bootstrap): PR #36 MERGED em 7c178a3b, CI dev 50527920928 verde, conferir_dev ok.
- Fatia 2 (Web bootstrap pre-hydration, SWR e fontes): PR #39 MERGED em 0992d255 (gate_95682e6d2ae9 resolvido: invalidar bootstrapGeneration no timeout), CI dev 50528725438 verde, conferir_dev ok.
- Paralelismo: 1,0 worker/vez no Run (Fatia 2 dependia da Fatia 1, sem onda paralela possível).
- Change arquivado em openspec/changes/archive/2026-12-19-cold-load-lento-primeiro-acesso.

## Preferências e correções do Lucas
- Não mergear na main; PRs sempre para dev via merge_seguro.

## Tentativas rejeitadas (tarefa: motivo)
- Nenhuma tarefa rejeitada no gate 3; correções de revisão R1/R2 aplicadas pelos workers via send/retry.

## Pendências e dúvidas abertas
- Medição manual pós-deploy em produção (https://futebol-atemporal.vercel.app) de cold load autenticado e anônimo.

## Workers em andamento (dispatch: tarefa)
