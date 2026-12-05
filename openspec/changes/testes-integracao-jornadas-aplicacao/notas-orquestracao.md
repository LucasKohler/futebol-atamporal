# Notas de orquestração: testes-integracao-jornadas-aplicacao
Sessão 1 | Codex | 2026-12-04 | ADE: Orca run_483e68f34e28 | branch: LucasKohler/feat/aplication-simulation-test
Estado: implementação pausada a pedido do Lucas após aceitar a tarefa 2.2. Ao retomar, seguir pela tarefa 2.1 no OpenSpec.

## Decisões (com o porquê)
- Aplicação autorizada pelo Lucas após revisão da proposta; a linha de aprovação prévia em `tasks.md` foi atualizada.
- Orquestração no Orca com workers DeepSeek em worktrees filhos. Cinco tarefas delegáveis: 2.2, 2.5, 3.1, 3.3, 4.3. As demais ficam com Codex pelo contrato, arquitetura, autenticação, concorrência, dinheiro ou integração espalhada.
- Executor e fixtures prontos; iniciar workers um por vez porque todos editam `coverage.md`.
- A suíte integrada usa web + API reais e SQLite exclusivo; Pix/push nos simuladores. `page.route('**/api/**')` fica apenas na suíte de apresentação.
- 1.1 aceita: matriz com 132 cenários das 14 specs e 4 invariantes de domínio, mais mapa de rotas, controllers e testes de API. As linhas começam como Planejado/Apresentação; só mudam para Validado após execução real.
- 1.2 aceita: executor sobe API .NET 10 em Docker (SDK local 9), web Next e SQLite temporário, espera `/health/ready`, encerra processos/container e apaga diretório temporário. Dois smoke tests web+API passaram em duas execuções; timeout forçado retornou exit 1 e não deixou container.
- 1.3 aceita: fixtures preparam admin/jogador/partida por APIs reais. Teste `INT-FIXTURE-01` confirmou login na UI, recarga e nova sessão com dados persistidos. A primeira tentativa recebeu 403 por omitir `groupId` na consulta; corrigido sem alterar produto.
- 1.4 aceita: config e comando `test:integration` separados de `test:e2e`, README documentado; suíte inicial com 3/3 testes verdes. O timeout forçado no executor comprovou falha fechada sem API.

## Preferências e correções do Lucas
- Lucas pediu pausar após o worker da tarefa 2.2 concluir. Conferir e registrar a entrega, sem iniciar outra tarefa ou tentativa, até Lucas pedir retomada.
- Confirmou integração web + API + banco de teste com dados fictícios.
- Pediu pull da `main`; feito por fast-forward até `e90ced6` antes da aplicação.

## Tentativas rejeitadas (tarefa: motivo)
- Nenhuma.

## Pendências e dúvidas abertas
- `dotnet` local é 9.0.101; Docker 29.9.3 está disponível. Usar container SDK 10 para validações da API.
- PLAYER-PROFILE-UI-02 segue pendente para 4.2 (ativação com push simulado e API real).

## Workers em andamento (dispatch: tarefa)
- Nenhum.

## Tarefas criadas no Run (a iniciar após 1.2–1.4)
- 2.2: task_e7dfc7f3ecfe; 2.5: task_4c6098a73534; 3.1: task_de0bf4dda5fe; 3.3: task_753ed1fbd8b4; 4.3: task_4083f8ea0e5c.
