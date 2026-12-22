# visual-fidelity-review Specification

## Purpose
Garante que toda tela do app possa ser comparada lado a lado com a tela de referência do Google Stitch, com capturas determinísticas sem API real, para que divergências visuais possam ser revisadas sob demanda.

## Requirements

### Requirement: Captura determinística de todas as telas do Stitch
O projeto SHALL ter um spec Playwright, executado só quando uma variável de ambiente de destino estiver definida, que abre cada rota e estado correspondente às 31 telas de `references/stitch-export-2026-12/` em 375 px com a API simulada em memória (sem dotnet e sem banco) e grava uma captura de página inteira por tela, nomeada pelo identificador da tela do Stitch.

#### Scenario: Todas as telas capturadas
- **WHEN** o spec roda com o diretório de destino definido no projeto `mobile-375`
- **THEN** existe uma captura para cada uma das 31 pastas de tela do Stitch, com o mesmo nome da pasta

#### Scenario: Sem destino, não roda
- **WHEN** a suíte E2E roda sem a variável de destino
- **THEN** o spec de capturas é pulado e não afeta o resultado da suíte

### Requirement: Telas sem erro com a API simulada
Cada captura SHALL mostrar a tela renderizada com dados de exemplo e MUST NOT mostrar erro de aplicação, mensagem de exceção ou estado de erro causado por dado simulado ausente.

#### Scenario: Tela de admin com coleções vazias
- **WHEN** a simulação devolve listas vazias para uma tela de admin
- **THEN** a tela mostra o estado vazio previsto, sem "Application error" nem texto de exceção

### Requirement: Imagem lado a lado com a referência
O spec SHALL gerar, para cada tela, uma imagem com a referência do Stitch renderizada em 375 px à esquerda e a captura do app à direita, gerada localmente para revisão visual sob demanda (fora do git, sem anexo obrigatório no PR).

#### Scenario: Par gerado
- **WHEN** o spec termina
- **THEN** cada tela tem uma imagem pareada com a referência e a captura do app na mesma largura

### Requirement: Prova visual lado a lado em 390×844 para protótipos da change
O projeto SHALL ter um spec Playwright dedicado em viewport `390×844`, com dados determinísticos iguais aos protótipos (sem API real), capturando as 4 telas novas (`04s-G`, `04s-H`, `04a-G`, `09-G`) e as 4 telas do `board-seletores` e gerando uma imagem lado a lado (protótipo à esquerda, implementação à direita) por tela para revisão no PR.

#### Scenario: Todas as 8 provas visuais geradas em 390×844
- **WHEN** o spec de fidelidade visual da change roda com diretório de saída definido
- **THEN** são geradas capturas implementadas e imagens lado a lado em 390×844 para `04s-G`, `04s-H`, `04a-G`, `09-G` e as 4 telas do `board-seletores` (incluindo vazio, preenchido, foco, chips e busca sem resultado)

#### Scenario: Nenhuma diferença não justificada na revisão
- **WHEN** o PR da fatia de UI é submetido à revisão cruzada
- **THEN** o PR inclui as imagens lado a lado e um checklist de diferenças por tela (justificando apenas divergências aprovadas pelo Lucas, como contadores reais na `04a-G` e texto de apoio da regra de linha na `09-G`)
