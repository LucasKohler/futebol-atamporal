# team-colors Specification

## Purpose

Fixa as três cores de time do grupo (Laranja, Preto e Verde) no domínio, nos dados históricos e na apresentação; cores de time são dado, nunca status.

## Requirements

### Requirement: Cores do sorteio
O domínio SHALL disponibilizar 4 cores de colete: "Vermelho", "Verde", "Laranja" e "Preto". Cada grupo SHALL configurar 3 cores ativas dentre essas 4 (padrão: "Vermelho", "Verde" e "Laranja"). A criação ou sorteio de times SHALL gerar "Time 1", "Time 2" e "Time 3", permitindo atribuir ou trocar a cor de cada time separadamente dentre as 4 cores disponíveis, sem repetir cor na mesma rodada.

#### Scenario: Sorteio novo
- **WHEN** o admin sorteia 3 times
- **THEN** os times retornados pela API se chamam Time 1, Time 2 e Time 3 e podem receber cores dentre as 4 disponíveis sem repetição

#### Scenario: Cores padrão do grupo
- **WHEN** um grupo não tem cores personalizadas salvas nas configurações
- **THEN** o sistema usa as 3 cores ativas padrão: Vermelho, Verde e Laranja

#### Scenario: Alterar cores ativas do grupo
- **WHEN** o admin configura as 3 cores ativas do grupo como Preto, Verde e Laranja
- **THEN** as novas configurações são salvas e passam a ser a sugestão padrão para as próximas rodadas

#### Scenario: Configuração inválida de cores
- **WHEN** o admin tenta salvar menos ou mais de 3 cores, cor repetida ou cor fora do catálogo das 4 cores
- **THEN** a API recusa a operação com erro de validação sem alterar a configuração atual

### Requirement: Migração do histórico
A evolução do esquema SHALL adicionar apenas a coluna opcional `Color` (nullable) em `MatchTeams` e MUST NOT alterar nem reescrever registros históricos já salvos em sorteios, times, jogos, súmulas ou estatísticas existentes.

#### Scenario: Ranking de cores após migração
- **WHEN** a migração aditiva da coluna `Color` roda sobre um banco com rodadas históricas salvas como "Preto", "Laranja" ou "Verde"
- **THEN** todos os registros históricos permanecem inalterados e o ranking de cores continua contabilizando cada rodada na sua cor original salva

#### Scenario: Migração idempotente
- **WHEN** a migração roda duas vezes
- **THEN** o resultado é igual ao de uma execução e nenhum registro existente é modificado

### Requirement: Compatibilidade de leitura
A API SHALL preservar exatamente a leitura histórica atual para times sem coluna `Color` preenchida (`Color == null`): `"Vermelho"` legado lê como `"Laranja"`, `"Laranja"`, `"Preto"` e `"Verde"` leem literalmente, e outros nomes ("Time 1"/"Time 2"/"Time 3"/"Time A"/"Time B") retornam `null`. Para novas atribuições com `Color` preenchida, a API SHALL ler todas as 4 cores ("Vermelho", "Verde", "Laranja" e "Preto") de forma independente, sem aliases.

#### Scenario: Linha legada não migrada
- **WHEN** um time histórico está salvo com `Color` nulo e `Name` igual a "Vermelho"
- **THEN** a API e o ranking de cores continuam lendo e contabilizando esse registro como "Laranja", preservando o histórico atual

#### Scenario: Registro histórico Preto preservado
- **WHEN** um time histórico está salvo com `Color` nulo e `Name` igual a "Preto"
- **THEN** a API e o ranking de cores continuam lendo esse registro como "Preto"

#### Scenario: Novas atribuições Vermelho e Preto coexistem na leitura
- **WHEN** uma nova rodada tem um time com `Color = "Vermelho"` e outra tem um time com `Color = "Preto"`
- **THEN** a API e o ranking de cores retornam "Vermelho" e "Preto" como cores distintas, sem interferir nos registros históricos

#### Scenario: Time sem cor atribuída
- **WHEN** um time foi criado como "Time 1" com `Color` nulo
- **THEN** a API retorna `name: "Time 1"` e `color: null`

### Requirement: Apresentação das cores
O app SHALL desenhar Vermelho (`--team-red`, texto `--team-red-text`), Verde (`--team-green`, texto `--team-green-text`), Laranja (`--team-orange`, texto `--team-orange-text`) e Preto (`--team-black` como círculo com contorno claro) com contraste WCAG AA. Times sem cor atribuída ("Time 1", "Time 2", "Time 3" ou "Time A"/"Time B") SHALL usar estilo neutro com o nome original.

#### Scenario: Time Preto visível no fundo escuro
- **WHEN** o time Preto é exibido sobre `surface`
- **THEN** o marcador tem contorno claro visível e o rótulo acessível "Preto"

#### Scenario: Sorteio legado
- **WHEN** a rodada tem times "Time A" e "Time B" sem cor
- **THEN** os times aparecem com marcador neutro e o nome original

#### Scenario: Quatro cores visíveis no fundo escuro
- **WHEN** os marcadores de Vermelho, Verde, Laranja e Preto são exibidos sobre `surface`
- **THEN** cada cor usa seu token semântico próprio e todos atendem contraste WCAG AA

#### Scenario: Time sem cor atribuída na interface
- **WHEN** a rodada tem "Time 1", "Time 2" e "Time 3" ainda sem colete definido
- **THEN** os times aparecem com marcador neutro e os rótulos "Time 1", "Time 2" e "Time 3"
