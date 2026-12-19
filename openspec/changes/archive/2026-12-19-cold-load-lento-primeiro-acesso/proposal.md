# cold-load-lento-primeiro-acesso
Trilha: Curta
Orquestrador: agy · Revisor: Codex
## Contrato
Problema: Na primeira abertura do app após algumas horas ou com cache limpo (cold load), o carregamento autenticado dispara um waterfall de 2 rodadas sequenciais e até 8 requisições HTTP (`/api/health`, `/api/auth/me`, `/api/groups/current` e, só depois, `upcoming`, `my-payments`, `season`, `playerHistory` e `notifications`), que só começam após o download e a hidratação de 14 chunks JS e 7 fontes WOFF2 (~175 KB). Com Cloud Run (`min-instances=0`) e Neon Postgres (scale-to-zero) frios, além do cache em memória da aba nascer vazio (e expirar tudo em 60 s), o primeiro carregamento fica excessivamente lento.
Cenários:
1. WHEN um usuário autenticado abre a Home em cold load (cache limpo / primeira abertura do dia) THEN o navegador inicia `GET /api/home/bootstrap` antes da hidratação do React e, com 1 única resposta HTTP, a sessão e todos os dados da Home (`user`, `group`, `upcoming`, `myPayments`, `season`, `playerHistory`, `notifications`) são hidratados no cache por aba e pintados sem uma segunda rodada de requisições.
2. WHEN o usuário navega entre páginas/abas (`Início`, `Partida`, `Rankings`, `Perfil`, `Avisos`) após o carregamento inicial THEN os snapshots populados pelo bootstrap e pelo cache stale-while-revalidate continuam respondendo imediatamente sem regressão na fluidez da navegação, inclusive após 60 s de aba aberta (revalidando em segundo plano sem voltar ao skeleton).
3. WHEN um usuário não autenticado (401) acessa o app em cold load THEN `GET /api/home/bootstrap` responde 401 sem vazar dados, nada entra no cache e o app redireciona normalmente para `/login`.
4. WHEN o usuário faz logout ou troca de conta THEN o cache em memória é totalmente limpo (inclusive qualquer resposta de bootstrap em voo) e nenhum dado da conta anterior é exibido.
5. WHEN `/api/home/bootstrap` não existe (404 em deploy escalonado) ou falha por erro transitório/timeout THEN o frontend faz fallback transparente para o fluxo atual (`/api/auth/me` + `/api/groups/current` + leituras individuais) ou exibe a recuperação ("Tentar de novo") sem quebrar o app.
6. WHEN a Home carrega em cold load THEN as fontes não críticas do primeiro frame (`Permanent Marker` e `Roboto Mono`) não entram no preload do `<head>`, reduzindo o peso bloqueante inicial sem alterar o visual.
Fora de escopo: Alterar `min-instances` no Cloud Run ou plano do Neon, adicionar cache offline no Service Worker (`sw.js`), persistir dados autenticados em `localStorage` entre sessões/aparelhos, ou alterar o contrato dos endpoints existentes.
Risco e como desfazer: Baixo. O endpoint `GET /api/home/bootstrap` é estritamente aditivo e o frontend mantém fallback para os endpoints atuais. `git revert` dos PRs desfaz completamente a mudança.
Dependências novas: nenhuma
Migração: nenhuma
Fatias:
1. Backend (`apps/api`): endpoint aditivo `GET /api/home/bootstrap` reutilizando os serviços existentes + testes de integração.
2. Frontend (`apps/web`): disparo pre-hydration do bootstrap, hidratação do cache SWR por aba (corrigindo `clearApiCache()` na 1ª carga e separando revalidação de descarte do snapshot), remoção do preload de fontes não críticas + testes.
## Notas técnicas
- Diagnóstico em produção (`https://futebol-atemporal.vercel.app`, 19/12/2026): no carregamento frio anônimo, HTML + 7 fontes WOFF2 (175 KB) + CSS + 14 chunks JS levaram ~1.076 ms antes de disparar o primeiro request de API; cada RTT Vercel -> Cloud Run -> Neon quente levou ~266–286 ms (`/health/ready`: 286 ms). Em cold load autenticado com Cloud Run + Neon frios, o atraso de hidratação + 2 rodadas sequenciais de RTT + 8 requisições (incluindo `/api/health` que não acorda o Neon e `clearApiCache()` em `useSession.tsx:98` descartando `/api/groups/current`) explicam a lentidão severa.
- O endpoint `GET /api/home/bootstrap` usa os mesmos serviços de Application (`IAuthService`, `IGroupQueryService`, `IMatchService`, `IPixPaymentService`, `IRoundResultService`, `IStatsService`, `INotificationService`) para garantir paridade exata de DTOs e regras de autorização; o cálculo do período da temporada usa o `timeZoneId` do grupo atual.
- Verificação em produção pós-deploy (manual/assistida): medir antes/depois limpando cache no navegador (cold load autenticado e anônimo) em `https://futebol-atemporal.vercel.app` para confirmar a eliminação da 2ª rodada de requests e a redução do tempo até o primeiro conteúdo útil.
