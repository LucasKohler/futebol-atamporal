## MODIFIED Requirements

### Requirement: Elenco & notas
A tela SHALL seguir fielmente `prototipos/novas/09-G-elenco-notas-funcao-principal.html`, com busca, filtros em chips (`Todos`, `Goleiros aptos`, `Mensalistas`) e cards por jogador. Cards fechados SHALL mostrar o selo `"Goleiro"` (função principal goleiro) ou `"Apto p/ gol"` (linha apto ao gol). Na edição, dentro de `"NOTAS (0 A 10)"`, o editor SHALL oferecer `"Função principal: Linha | Goleiro"`, exigindo `"Apto para o gol"` ativo e permitindo escolher a linha.

#### Scenario: Marcar jogador como função principal Goleiro ativa aptidão ao gol
- **WHEN** o admin edita um jogador em Elenco & Notas e seleciona `"Goleiro"` em `"Função principal"`
- **THEN** o checkbox `"Apto para o gol"` fica obrigatoriamente marcado e, ao salvar, o card fechado exibe o selo dourado `"Goleiro"`

#### Scenario: Desmarcar Apto para o gol redefine função principal para Linha
- **WHEN** o admin desmarca `"Apto para o gol"` em um jogador com função principal `"Goleiro"`
- **THEN** a função principal volta para `"Linha"` (ou a API recusa salvar `PrimaryRole = Goalkeeper` com `CanPlayGoalkeeper = false`)

#### Scenario: Card fechado diferencia Goleiro principal de Apto p/ gol
- **WHEN** o elenco tem um jogador com `PrimaryRole = Goalkeeper` (`LABUBÔNICO`) e outro com `PrimaryRole = Line` e `CanPlayGoalkeeper = true` (`CARECA`)
- **THEN** o card fechado de `LABUBÔNICO` exibe o selo `"Goleiro"` e o card fechado de `CARECA` exibe o selo `"Apto p/ gol"`

#### Scenario: Filtro de goleiros
- **WHEN** o admin escolhe `"Goleiros aptos (3)"`
- **THEN** só os 3 jogadores marcados como aptos para o gol aparecem

#### Scenario: Busca sem resultado
- **WHEN** a busca não encontra ninguém
- **THEN** aparece o estado vazio com o termo buscado
