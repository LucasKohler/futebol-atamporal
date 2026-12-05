# Notas de orquestração: fidelidade-stitch-telas
Sessão 1 | Claude (Opus 5.5) | 2026-12-05 | ADE: Orca run_c805f3df981b | branch: LucasKohler/feat/review-design
Todas as tarefas aceitas, 7.1 verde (integração 74/74 após 7.1a).
Próxima tarefa: tratar achados da revisão rodada 2 (Codex ctx_906f42bebf56, intervalo acd4503..bf30538). Rodada 1 resolvida.

## Estado da 7.1
- ok: 31 pares, 320 px, jornada, web (708), API, integração 74/74. 7.1a: selo Expirado/Cancelado restaurado na folha Pix; vencimento com data e horário real.
- Integração local sob carga tem instabilidade de navegação no next dev (cliques da Home); rodando o spec sozinho passa; a rodada final completa passou 74/74.

## Decisões (com o porquê)
- Workers só têm shell `npm --prefix apps/web*` e git: playwright via `npm --prefix apps/web exec -- playwright ...`; integração via `npm --prefix apps/web run test:integration` (API em Docker).
- Simulação: `e2e/fixtures/mock-api.ts`, presets `createState({ stage, live, rankingPosition, authenticated })`.
- Capturas (em apps/web): `STITCH_REVIEW_DIR=stitch-review E2E_BASE_URL=http://127.0.0.1:<porta> npx playwright test stitch-review --project=mobile-375` e `npm run stitch:pairs -- stitch-review`, com `next dev` próprio em porta livre.
- Linha de base "antes": 31 pares em `antes/` (fora do git). "Depois" em apps/web/stitch-review/pairs (fora do git). Anexar ao PR.
- 6.4: coluna nova WaitlistedAt (decisão do Lucas, design 7 atualizado); migração RegistrationWaitlistedAt em SQLite e Postgres.
- 5.2: celular do Elenco em formato compacto "11 99999-1012" (spec); correção minha (8d0af50) porque o briefing da 3.2 tinha lido o spec errado.

## Preferências e correções do Lucas
- Usar a orquestração do Orca (Run, task-create, worker-start new-child com --base-branch).
- Seguir todos os lotes nesta conversa, sem parar na virada, até a revisão cruzada.

## Tentativas rejeitadas (tarefa: motivo)
- nenhuma rejeição (2.2: script `worker:done` no package.json descartado no aceite).

## Pendências para a revisão cruzada (divergências aceitas)
- 6.2: "Desfazer" da Súmula remove o último gol da partida (antes: o último do lado), como no Stitch 16b.
- 4.1: P2 sem cards "Seu time/Partida #3" (MatchDetail não traz sorteio/placar).
- 4.3: filtros Mês/Ano em Cores e Prêmios (spec exige); 05b fora de ordem pela simulação.
- 4.4: card Avisos do Perfil usa o PushToggle; 07d mantém aviso de modo de teste.
- 5.2: chips de módulos acima do segmentado financeiro; extras em Notificações.
- 2.3: contador à direita (Stitch invertido); seção "Anteriores" extra.
- 6.3: dias abreviados no Select.
- Recall no Hindsight da sessão 1 foi interrompido (sem resultado).

## Revisão cruzada (rodada 1, commit revisado acd4503)
- api (ctx_61673a607e62): sem defeito. Achado 1 (move não coberto) corrigido por mim no teste. Achado 2 (nome da coluna no Up do Postgres) justificado: migração gerada pelo EF e teste compara modelo × snapshot nos dois provedores.
- web-e2e (ctx_2b1946dda874): 5 achados procedentes, delegados (ctx_894d78e3361f, fst-rev-e2e).
- web-src (ctx_1c84ad94f5f1): 4 achados procedentes (ALTA: multa 1.250,50 vira 0 ao salvar em Aberturas; Voltar com histórico externo; ícone como QR sem qrCodeBase64; dados do estado confirmado do Pix) + cobertura do Desfazer. Área sensível: testes (task_25dac1245bbf, ctx_6b8fcd0b63b3) e depois implementação (task_0636ae7d4c9d, iniciar após aceitar os testes).

- Rodada 1 resolvida: web-src implementado (530f518) + ponto decimal na multa por mim; e2e (3ad487b); api (teste). Validação: web 719, integração 74/74, 31 pares, jornada.
- Ressalva conhecida: a marca de navegação interna (sessionStorage) vale para a aba inteira; sair do app e voltar por link direto na mesma aba ainda usa router.back().

## Workers em andamento (dispatch: tarefa)
- ctx_906f42bebf56: revisão Codex rodada 2 (só leitura), commit revisado bf30538
- PR em rascunho: #10. Pares antes/depois a anexar manualmente.
