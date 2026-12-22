## ADDED Requirements

### Requirement: Prova visual lado a lado em 390×844 para protótipos da change
O projeto SHALL ter um spec Playwright dedicado em viewport `390×844`, com dados determinísticos iguais aos protótipos (sem API real), capturando as 4 telas novas (`04s-G`, `04s-H`, `04a-G`, `09-G`) e as 4 telas do `board-seletores` e gerando uma imagem lado a lado (protótipo à esquerda, implementação à direita) por tela para revisão no PR.

#### Scenario: Todas as 8 provas visuais geradas em 390×844
- **WHEN** o spec de fidelidade visual da change roda com diretório de saída definido
- **THEN** são geradas capturas implementadas e imagens lado a lado em 390×844 para `04s-G`, `04s-H`, `04a-G`, `09-G` e as 4 telas do `board-seletores` (incluindo vazio, preenchido, foco, chips e busca sem resultado)

#### Scenario: Nenhuma diferença não justificada na revisão
- **WHEN** o PR da fatia de UI é submetido à revisão cruzada
- **THEN** o PR inclui as imagens lado a lado e um checklist de diferenças por tela (justificando apenas divergências aprovadas pelo Lucas, como contadores reais na `04a-G` e texto de apoio da regra de linha na `09-G`)
