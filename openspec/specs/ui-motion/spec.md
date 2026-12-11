# ui-motion Specification

## Purpose

Define como o app se move: tokens de duração e curva, regras que nunca podem ser quebradas, os momentos de assinatura e o comportamento com menos movimento, conforme `references/stitch-export-2026-12/anima_es_movimento_revis_o.md`.

## Requirements

### Requirement: Tokens de movimento
O app SHALL expor as durações `instant` 80 ms, `fast` 120 ms, `base` 200 ms, `slow` 280 ms, `exit` 160 ms, `celebrate` 480 ms, `ambient` 2400 ms, `shimmer` 1400 ms, `stagger` 40 ms e as curvas `standard`, `enter`, `exit` e `emphasis` com os valores do design system. `emphasis` MUST ser usada só em durações ≥ 200 ms.

#### Scenario: Tokens disponíveis como variáveis
- **WHEN** a página carrega
- **THEN** `--duration-ambient`, `--duration-shimmer` e `--duration-stagger` existem no `:root` com 2400ms, 1400ms e 40ms

### Requirement: O dado muda antes da animação
Nenhuma animação SHALL bloquear toque ou atrasar a exibição de um dado. O estado novo MUST estar no DOM no mesmo frame da resposta; a animação apenas acompanha.

#### Scenario: Gol registrado durante animação
- **WHEN** o admin toca em dois jogadores seguidos em menos de 100 ms na súmula
- **THEN** os dois gols são enviados e o placar final mostra os dois, sem toque ignorado

### Requirement: Teto de 300 ms na súmula
Na súmula ao vivo, nenhuma transição SHALL durar mais de 300 ms somando atraso e duração, e `celebrate` MUST NOT ser usada ali.

#### Scenario: Animação do placar dentro do teto
- **WHEN** um gol é lançado
- **THEN** a animação do dígito e o flash do card terminam em até 280 ms

### Requirement: Saída mais rápida que a entrada
Folhas, menus, toasts e diálogos SHALL sair em `exit` (160 ms) ou menos, sempre mais rápido que a entrada correspondente.

#### Scenario: Folha do Pix fecha mais rápido
- **WHEN** a folha do Pix abre e depois é fechada
- **THEN** a abertura usa 280 ms `enter` e o fechamento 160 ms `exit`

### Requirement: Menos movimento
Com `prefers-reduced-motion: reduce`, o app SHALL remover deslocamento, escala, pulso, brilho, cascata e loops, trocando tudo por fade de opacidade de 120 ms; skeleton fica estático e a luz do estádio fixa em 0,28.

#### Scenario: Sorteio com menos movimento
- **WHEN** o sistema pede menos movimento e o admin sorteia os times
- **THEN** os 3 times aparecem juntos com fade de 120 ms, sem `transform`

### Requirement: Itens proibidos de animar
O app MUST NOT animar números de ranking/artilharia ao trocar filtro, a contagem regressiva do Pix e linhas de listas longas (18+ jogadores) com escala ou cascata.

#### Scenario: Filtro de ranking troca números instantaneamente
- **WHEN** o jogador troca de "Novembro" para "Outubro" em Artilharia
- **THEN** os números são substituídos sem transição de contagem ou escala

#### Scenario: Timer do Pix só muda de cor
- **WHEN** faltam menos de 60 s para o Pix expirar
- **THEN** o timer muda para cor de atenção/erro sem pulsar nem girar

### Requirement: Feedback de toque e hover
Botões e alvos de toque SHALL responder com `scale(0.97)` em 120 ms ao pressionar; em ponteiro fino, hover SHALL clarear a borda e realçar o brilho do primário em 80 ms. Com menos movimento, só cor/borda muda.

#### Scenario: Hover só em ponteiro fino
- **WHEN** a mídia `(hover: hover)` não se aplica
- **THEN** nenhum estilo de hover é aplicado aos botões

### Requirement: Momentos de assinatura
O app SHALL implementar, quadro a quadro conforme a referência: (1) entrada do Hero e luz do estádio, (2) placar eletrônico com flash na cor do time, (3) revelação das 3 camisas em cascata de 40 ms, (4) cápsula dourada deslizante na barra inferior em 200 ms, (5) celebração de 480 ms com anel e ícone só em Pix confirmado e Concluir dia.

#### Scenario: Hero anima só na primeira abertura da sessão
- **WHEN** o jogador abre a Home, vai para Rankings e volta para a Home
- **THEN** o Hero anima a entrada só na primeira vez; na volta aparece sem animação

#### Scenario: Hero anima ao mudar de etapa
- **WHEN** a Home passa de "Inscrições abertas" para "Dia de jogo"
- **THEN** o card de etapa troca com crossfade e deslocamento de 8 px em 280 ms

### Requirement: Estados do sistema
O app SHALL mostrar skeleton com varredura `shimmer` (1400 ms) em `#27272C` durante carregamento, inclusive no admin, no formato do conteúdo final; estado vazio com ícone e texto em fade de 200 ms; erro de validação com borda `#F87171` e tremor de ±4 px em 160 ms; e faixa fixa de offline no topo com ícone `wifi_off` deslizando em 200 ms. Com menos movimento, o skeleton SHALL ficar estático.

#### Scenario: Faixa offline
- **WHEN** o navegador dispara o evento `offline`
- **THEN** a faixa "Sem conexão" aparece no topo e some ao voltar `online`

#### Scenario: Campo inválido treme
- **WHEN** o login é enviado com celular vazio
- **THEN** o campo recebe borda de erro, mensagem associada por `aria-describedby` e a animação de tremor (ou só a borda com menos movimento)

#### Scenario: Skeleton sem movimento
- **WHEN** o sistema pede menos movimento e uma tela está carregando
- **THEN** o skeleton aparece em `#27272C` sem a varredura `shimmer`

### Requirement: Toasts e menus
Toasts SHALL entrar deslizando 8 px em 200 ms e sair 4 px em 160 ms, um por tela; menus "⋯" SHALL nascer do canto de origem com `scale(0.94 → 1)` em 120 ms e fechar em 80 ms.

#### Scenario: Segundo toast substitui o primeiro
- **WHEN** duas mensagens de confirmação são disparadas em sequência
- **THEN** só a mais recente fica visível

### Requirement: Vibração opcional
Vibração SHALL ser opcional e acompanhar sempre um feedback visual equivalente.

#### Scenario: Navegador sem vibração
- **WHEN** `navigator.vibrate` não existe e um gol é lançado
- **THEN** o flash visual e o placar atualizam normalmente sem erro
