# Notas de orquestração: fidelidade-stitch-telas
Sessão 1 | Claude (Opus 5.5) | 2026-12-05 | ADE: Orca run_c805f3df981b | branch: LucasKohler/feat/review-design | PR #10 (pronto para revisão)
Change implementado e verificado; revisão cruzada concluída (2 rodadas, Codex).
Próxima tarefa: merge do PR #10 (pronto para revisão, feito pelo Lucas); depois arquivar o change.

## Resumo das delegações
- Aceitas vindas de worker: 26 (1.1-1.3, 2.1-2.3, 3.1-3.2, 4.1-4.5, 5.1-5.3, 6.1-6.3, 6.5, 7.1a, correções e2e r1, testes e implementação web-src r1, testes e implementação r3). Todas na 1ª tentativa; nenhuma rejeitada.
- Assumidas: 7 (6.4 API sem acesso a dotnet; correções pequenas: celular do Elenco, teste de reordenar EnteredAt, ponto decimal na multa, milhar malformado + PNG antigo de par, Voltar após link externo + relógio do Pix simulado, E2E da multa negativa).
- Verificações do orquestrador: 1.4, 7.1. % vinda de worker: 79%.

## Verificação final
- Web: lint, typecheck, 733 testes, build. API: dotnet test (Docker sdk:10.0) 226+148.
- E2E: integração 74/74 (+2 recovery), jornada-principal, 31 capturas e 31 pares, sem rolagem horizontal em 320 px.
- Integração local sob carga às vezes falha cliques da Home (next dev); rodando o spec sozinho passa.

## Decisões (com o porquê)
- 6.4: coluna nova WaitlistedAt (decisão do Lucas; design 7 atualizado); migração RegistrationWaitlistedAt em SQLite e Postgres.
- Celular do Elenco "11 99999-1012" (spec); demais telas "(11) 98888-0000".
- Multa em Aberturas: aceita "1250,50", "1.250,50" (milhar em grupos de 3, sem zero à esquerda) e "15.50"; negativo e o resto bloqueiam o salvar, com erro ligado ao campo (aria-invalid/aria-describedby).
- Voltar da subpágina: router.back() só com navegação interna; a marca fica em memória e na aba, mas numa carga nova só vale em recarga/voltar do navegador ou vindo do próprio app (link externo, push e favorito caem no backHref). Opção "só memória" descartada: recarregar (puxar para atualizar) perdia o voltar.
- Desfazer da Súmula remove o último gol da partida (Stitch 16b).
- Pares Stitch × app não são anexados ao PR (decisão do Lucas: revisão local sob demanda); spec visual-fidelity-review, proposal, design e 7.1 ajustados.
- Capturas com relógio fixo 04/12/2026; pares abortam se o CDN/fontes falharem.

## Revisão cruzada
- Rodada 1 (acd4503): api sem defeito (1 teste acrescentado; nome da coluna no Up do Postgres justificado: migração gerada pelo EF + teste modelo×snapshot); e2e 5 achados corrigidos; web-src 4 achados corrigidos (testes primeiro, depois implementação).
- Rodada 2 (acd4503..bf30538): 4 achados; 2 corrigidos por mim (63931f1); os outros 2 o Lucas decidiu corrigir (opções recomendadas):
  1. Voltar: Home → site externo → link direto para subpágina na mesma aba ainda usa router.back() (a marca vale para a aba).
  2. mock-api: aprovação simulada do Pix usa a data real, não o relógio fixo da simulação (só afeta capturas).

- Rodada 3 (agy/Gemini, pedido do Lucas, bf30538..ca6dee2): 6 achados procedentes. ALTA: multa "0.500" vira R$ 500 (milhar com zero à esquerda); médias: multa negativa passa no cliente, campo da multa sem aria-invalid/aria-describedby e erro que não limpa, marca do Voltar ressuscita após chegada externa + recarga; baixas: referrer por prefixo, PNG antigo quando falta captura. Resolvidos: testes de reprodução (9) e implementação aceitos; E2E de pagamentos ajustado (multa negativa barrada na tela; API coberta por CancellationFineApiTests/PolicyTests).

## Preferências e correções do Lucas
- Usar a orquestração do Orca. Seguir todos os lotes na mesma conversa até a revisão cruzada.

## Divergências aceitas em relação ao Stitch
- 4.1 P2 sem cards "Seu time/Partida #3"; 4.3 filtros em Cores/Prêmios (spec); 4.4 card Avisos do Perfil com PushToggle e aviso de modo de teste no 07d; 5.2 chips de módulos acima do segmentado financeiro e extras em Notificações; 2.3 contador à direita e seção "Anteriores"; 6.3 dias abreviados; 6.2 seletor Dia da pelada.

## Workers em andamento
- nenhum. Linha de base "antes" em `antes/` e "depois" em apps/web/stitch-review/pairs (fora do git).
