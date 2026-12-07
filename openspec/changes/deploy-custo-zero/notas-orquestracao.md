# Notas de orquestração: deploy-custo-zero
Sessão 1 | Codex | 2026-12-07 | ADE: Orca run_2fed8e10d2ed | branch: LucasKohler/Deploy-Futebol
Estado final: implementação local concluída. Etapas operacionais M1–M9 permanecem no guia.

## Decisões
- A proposta é o único change ativo no worktree. Baseline 37d64d1. OpenSpec spec-driven, 0/16, validação estrita aprovada.
- A proposta começou local e foi registrada no commit 0620dfa. Os briefings apontam para os artefatos na worktree do orquestrador.
- Preparação e validações locais. Os passos operacionais M1–M9 ficam com Lucas, conforme a proposta.

## Tentativas rejeitadas
- Nenhuma.

## Pendências
- Gates dos testes iniciais, implementação, gates completos e revisão Gemini.

## Workers em andamento

## Resultados
- 3.1 aceita. Commit do worker df9369f, .NET 10.0.404 em C:/Users/lucas/.dotnet/dotnet.exe. O gate reproduziu 13 falhas esperadas da funcionalidade ausente e 43 testes verdes.
- OpenCode bloqueia shell de orca e dotnet neste projeto. O coordenador executa o gate e registra a conclusão após verificar o commit e a saída final do worker.
- 1.1 aceita. Commit do worker 32ffb72, gate local com 8 falhas esperadas por ausência do endpoint e 29 casos verdes.
- 3.2 aceita: dda0bfd, com correção pequena 0147753 para omitir nomes de campos desconhecidos nas exceções. Suite MercadoPago/Pix: 56 casos verdes após a correção.
- 4.1 aceita: 442c786, bash -n verde e harness offline confirmou a distinção entre NOT_FOUND e PERMISSION_DENIED. Exit 2 esperado pela ausência do script da tarefa 4.2. Os 14 contratos serão executados com o script presente.
- 5.1 aceita: 8cbfd25, 5 autotestes verdes e 29 falhas de contrato esperadas pelos dois arquivos de produção ausentes. Execução local sem GCP nem GitHub.

## Correções solicitadas no primeiro gate
- 1.2 (7186af3): 124 verdes, 5 falhas HTTP por overload que descarta IResult. Solicitada correção ao worker.
- 4.2 (13f3c66): 12/14 contratos; IAM e WIF são de 4.3. O flag --paused não existe na CLI documentada. Solicitada pausa por comando separado, recuperação e correção do simulador.
- 5.2 (83fb60a): actionlint e Docker build linux/amd64 verdes; harness 21/34, com as 13 falhas de tarefas futuras. Solicitada correção do repositório vazio e da medição antes do push.
- 1.2 aceita na segunda tentativa: 7186af3 + 71f18a7, teste de agenda/notificação/inscrição com 129 casos verdes.
- 5.2, segunda tentativa (6bbfa7f): actionlint verde e 21/34 contratos como antes. Pendentes reuso antes do preflight, publicação do mesmo OCI medido e bloqueio de push sem quota. Correção direcionada ao mesmo worker.
- 4.2 segunda tentativa: 15/17, duas falhas de IAM/WIF previstas. Solicitado corrigir comandos da política de limpeza e preservar a revisão servida na reexecução; ajuste de min/max e prazo do Scheduler no worktree filho.
- 5.2 aceita: c809587 com ajuste 941f039 para metadata.imageSizeBytes da CLI. Actionlint, build linux/amd64 local e 24 contratos verdes. As 13 falhas restantes são de 5.3 e 5.4. Nenhum push real.
- 4.2 aceita na terceira tentativa: 8c02a3c + 8972d6a, bash -n e 15/17 contratos. Duas falhas são os casos IAM e WIF de 4.3. No re-run, alterações de escala são no serviço, sem criar revisão.
- 5.3: 40dd4d5 passou actionlint, harness 17/37 com CRLF e divergência da sintaxe oficial de referências. Solicitado ao worker alinhar checkout, matriz, escala e ordem de ingress.
- 4.3 aceita: 7c99ff6 e 157f9cf. Correção pequena df4e8fe remove flag não documentada do binding do Job e esclarece pool dedicado, imagens de bootstrap pré-existentes e escopo do get do Scheduler. Bash -n e 17/17 contratos offline verdes.
- 2.1 aceita: 9dc46ef. Filtro RegistrationSchedule: 37 aprovados, um caso PostgreSQL opt-in, 11 falhas esperadas antes da integração. PostgreSQL 17 descartável obrigatório executado em separado: inicializou dois hosts e falhou no PATCH ausente, como previsto.
- 5.3 aceita na segunda tentativa. Actionlint verde, 30/37 contratos, sete falhas previstas de smoke/resumo. Ajustes pequenos: limites do serviço explícitos na candidata e SEED_ADMIN_PHONE como GitHub Actions secret para mascarar logs, sem consumir quota do Secret Manager.
- 2.2 (23f47db): 49 aprovados no filtro incluindo um opt-in não exercitado; 11 falhas HTTP esperadas. Solicitado alinhar elegibilidade de partidas persistidas com NotifyDueOpeningsAsync e testar agenda desativada com janela já gravada e partida manual.
- 2.2 aceita: 52 testes verdes.
- 5.4 aceita: actionlint e 37/37 contratos; ajuste 6c8ae92 exige corpo Healthy completo.
- 2.3 em execução no dispatch ctx_bc8bdd7b2250.
- Validação web antecipada no f64b06f: npm ci, lint, typecheck, 733 testes e build aprovados. Manifesto confirma rewrites /api e /health para o origin sintético. Lockfile e código web iguais ao baseline 37d64d1.
- npm audit apontou cross-spawn transitivo no lockfile existente. Registrar a evidência no gate final; nenhuma dependência foi modificada.
- 2.3: Orca alertou timeout do provedor OpenCode. Worktree limpo e dispatch vivo ao verificar; mantido em execução para a retentativa automática.
- 2.3 (83a1146/17e8fe9): corrigidos dois usings locais para rodar o gate. Passaram 156 testes com PostgreSQL obrigatório, actionlint e 37/37 contratos de deploy. Solicitada correção da ordem commit/PATCH, caminho desabilitado e máscaras de retorno.
- 2.3 aceita: e653024 confirma configuração antes da reconciliação serializada e limita campos das respostas. A suíte .NET completa passou 430/430 com PostgreSQL 17 descartável obrigatório.
- 6.1 em execução no dispatch ctx_2158cd66def3, DeepSeek com esforço max.
- 6.1 aceita: guia 46f8917, validações de rewrite e provisionamento com 17/17. Correção de fixture 9a7109f fixa LF em arquivos .claims, sem alterar o contrato WIF.
- 6.2 em execução. Revisão Gemini iniciada sobre 37d64d1...9a7109f, API ctx_9f74272a3495 e infraestrutura ctx_765e60c769fd, somente leitura.
- Gates locais de 6.2 em 9a7109f (web terminou em 0938884, que só registra acompanhamento): 430 testes .NET com PostgreSQL obrigatório, lint/typecheck/build e 733 testes da web, rewrites confirmados no manifesto, actionlint, 17 contratos de provisionamento, 37 de deploy, OpenSpec strict. Revisão Gemini dessa mesma árvore de código ainda pendente.
- Complemento documental de 6.1 integrado em ae70103 e encaminhado à revisão de infraestrutura. A árvore de código continua a mesma dos gates de 9a7109f.
- Gemini API rodada 1 (37d64d1...9a7109f): 2 altas, 4 médias, 1 baixa. Bloqueios: cron pode passar antes da confirmação externa e pendência em SettingsJson causa perda de atualizações concorrentes.
- Correções da API delegadas a DeepSeek max em ctx_7e859b548408. Cobrem também concorrência de Match.Version, criação/fechamento, agenda legada inválida, cancelamento e cache de token. Repetir PostgreSQL e pedir segunda rodada no intervalo novo.
- Gemini infraestrutura rodada 1 (37d64d1...9a7109f + guia ae70103): 8 achados, 4 altos. Confirmados na documentação: cloudscheduler.jobs.enable, --issuer-uri e Project Number no caminho qualificado de segredo.
- Correções de infraestrutura delegadas a DeepSeek max em ctx_438764b9c06f. Corrigir classificação de ausência, referências e fases, ordem do cutover, guarda antes de push e link de rollback. Repetir harnesses e actionlint antes da segunda rodada Gemini.
- Infra primeira revisão: integrado até 748f57a. Actionlint, 47 contratos de deploy, 23 de provisionamento e OpenSpec strict verdes. Segunda rodada Gemini ctx_3a5dde5d30cc, intervalo 9a7109f..748f57a.
- API e88c84a: 443 verdes e duas falhas com PostgreSQL obrigatório. Solicitadas correções de fixtures e da corrida em que uma sincronização antiga limpa a pendência de outra requisição cancelada.
- API integrada até 4c07ce3. A suíte .NET passou 446/446 com PostgreSQL obrigatório, incluindo regressão da geração concorrente e migração do estado legado. Árvore apps/api idêntica à validada em d4cc9c3. Segunda rodada Gemini ctx_c4a94ff2a427, intervalo 9a7109f..4c07ce3.
- Gemini infraestrutura rodada 2 (9a7109f..748f57a, ctx_3a5dde5d30cc): aprovado com ressalvas, 6/8 achados resolvidos, 0 alta, 2 médias e 2 baixas. Restam guarda após exportação OCI, detecção de serviço ausente antes de migrar e precisão de diagnóstico de 403 e NOT_FOUND.
- Ajustes remanescentes de infraestrutura em ctx_cc4b51ff30f3 (DeepSeek max). Validar pelo gate local após retorno.
- Gemini API rodada 2 (9a7109f..4c07ce3, ctx_c4a94ff2a427): 1 alta, 1 média, 3 baixas. Os testes PostgreSQL verdes não exercitaram gravação/limpeza de pendência após falha externa; a leitura estática identificou Generation ambígua no UPSERT PostgreSQL.
- Correções finais de API em ctx_d3910175c6c3 (DeepSeek max). Exigir regressão PostgreSQL real de pending, pós-commit e pontos de fechamento/sorteio, consistência do aviso e BuildTargetModel das duas migrações.
- Ressalvas finais de infraestrutura integradas em 168ef76. Bash -n, actionlint, 55 contratos de deploy e 25 de provisionamento verdes. Conferidos os quatro cenários da rodada 2.
- API gate final (até 79dbc5c): removidos atributos duplicados nas migrações e corrigido identificador do fixture para rodar. A regressão PostgreSQL de pendência passou, build Docker linux/amd64 passou, mas houve 449 verdes e uma falha de duplicidade de partidas na reentrega concorrente. Correção no mesmo worktree, dispatch ctx_2dec0a13c764.
- 6.2 concluída em 6b50af6. As duas rodadas Gemini ocorreram; os ajustes posteriores às últimas ressalvas foram conferidos pelo orquestrador com regressões. Sem terceira rodada.
- API: 450 testes .NET, com PostgreSQL 17 obrigatório e SQLite, e 8 execuções adicionais verdes do teste concorrente. UPSERT PostgreSQL, geração, pendência e recuperação exercitados. Correção local de compilação preservada em c5a212c. Árvore apps/api idêntica ao f61dc63 testado.
- Infra: bash -n, actionlint, 55 contratos de deploy e 25 de provisionamento; árvore idêntica a 47361bb. Web: npm ci, lint, typecheck, 733 testes, build e rewrites com origin sintético; árvore web idêntica à do gate anterior.
- Auditoria npm apontou cross-spawn crítico transitivo no lockfile preexistente. O trabalho foi validado localmente, sem push, PR ou execução em GCP, Neon ou Vercel.
