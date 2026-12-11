## ADDED Requirements

### Requirement: Nome da pelada
O card "Abertura automática" SHALL ter o campo "Nome da pelada" (até 120 caracteres), com o apoio "Se ficar vazio, usamos Pelada de <dia do jogo>." (protótipo C). O valor SHALL ser salvo como título da abertura e herdado pelas partidas criadas por ela. Sem título, o app SHALL exibir "Pelada de <dia da semana da partida>" calculado em America/Sao_Paulo, e nenhuma tela MUST NOT usar "Pelada de quinta" fixo.

#### Scenario: Nome personalizado
- **WHEN** o admin preenche "Pelada dos Amigos" e salva a configuração
- **THEN** a próxima partida aberta automaticamente se chama "Pelada dos Amigos" na home, na fila e na Central

#### Scenario: Nome padrão pelo dia
- **WHEN** o título está vazio e a partida é num sábado
- **THEN** home, fila e Central mostram "Pelada de sábado"

#### Scenario: Espaços viram vazio
- **WHEN** o admin salva o nome só com espaços
- **THEN** a abertura fica sem título e o app usa o nome padrão pelo dia

#### Scenario: Apoio mostra o dia configurado
- **WHEN** o dia da partida configurado é sábado e o campo está vazio
- **THEN** o texto de apoio diz "Se ficar vazio, usamos Pelada de sábado."
