# app-performance Specification

## Purpose

Garantir que o app responda como nativo no celular mesmo com a API em Cloud Run escalando a zero: navegação sem remontar o shell, carregamento com skeleton, dados revisitados exibidos na hora, chamadas paralelas, resiliência a cold start e ausência de saltos de layout.

## Requirements

### Requirement: Shell persistente entre telas
O cabeçalho, o sino e a barra inferior SHALL viver num layout compartilhado que não remonta ao navegar entre telas do jogador ou do admin. O contador de não lidos SHALL manter o último valor conhecido durante a navegação, e a cápsula dourada da barra inferior SHALL deslizar do item anterior para o novo em 200 ms (instantânea com menos movimento).

#### Scenario: Sino não pisca ao trocar de tela
- **WHEN** o jogador tem 3 avisos não lidos e navega da Home para Rankings
- **THEN** o sino mostra "3" em todos os frames da transição, sem voltar a zero

#### Scenario: Cápsula desliza
- **WHEN** o jogador toca em Perfil estando na Home
- **THEN** o mesmo elemento da cápsula muda de posição com transição de 200 ms, sem ser recriado

### Requirement: Skeleton em vez de texto de carregamento
Toda tela que busca dados SHALL mostrar, já no primeiro frame, o shell e um skeleton com `shimmer` no formato do conteúdo final (hero, cards, listas). O texto "Carregando…" isolado e o spinner de tela cheia do admin MUST NOT aparecer. O skeleton SHALL ter `aria-busy="true"` e um rótulo acessível.

#### Scenario: Partida sem "Carregando…"
- **WHEN** o jogador abre a Partida com a API respondendo em 2 s
- **THEN** a tela mostra cabeçalho, barra inferior e skeleton dos cards até os dados chegarem, sem o texto "Carregando…"

#### Scenario: Admin com skeleton
- **WHEN** o admin abre Elenco & Notas antes da sessão resolver
- **THEN** aparecem a trilha, o título e linhas skeleton, sem spinner centralizado

### Requirement: Cache de sessão com revalidação
Leituras GET da API SHALL passar por um cache em memória por aba, com chave por rota e parâmetros. Tela revisitada SHALL renderizar na hora com o dado em cache e revalidar em segundo plano. Requisições idênticas simultâneas SHALL ser deduplicadas. Toda escrita bem-sucedida SHALL invalidar as chaves afetadas, e o logout SHALL limpar o cache inteiro.

#### Scenario: Volta para a Home instantânea
- **WHEN** o jogador sai da Home para Rankings e volta
- **THEN** a Home aparece com os dados anteriores sem skeleton e uma nova busca corre em segundo plano

#### Scenario: Escrita invalida
- **WHEN** o jogador confirma presença na lista
- **THEN** as chaves da partida atual e da home são invalidadas e a próxima leitura vai à API

#### Scenario: Logout limpa
- **WHEN** o usuário sai da conta
- **THEN** nenhuma leitura seguinte usa dado do usuário anterior

### Requirement: Sessão e grupo em paralelo
O carregamento da sessão SHALL buscar o usuário atual e o grupo atual em paralelo, e não em sequência. Se o usuário não estiver autenticado, o resultado do grupo SHALL ser descartado.

#### Scenario: Chamadas simultâneas
- **WHEN** o app abre com sessão válida
- **THEN** as requisições de usuário e de grupo saem antes de qualquer uma delas responder

### Requirement: Timeout, nova tentativa e aquecimento da API
Toda chamada à API SHALL ter timeout de 15 s. GETs SHALL ter uma nova tentativa automática após falha de rede ou 502/503/504; escritas MUST NOT ser repetidas automaticamente. Ao abrir o app, um GET a `/api/health` SHALL ser disparado sem bloquear a interface para acordar a API.

#### Scenario: Cold start em GET
- **WHEN** o primeiro GET da Home recebe 503
- **THEN** o app repete a chamada uma vez e mostra os dados sem tela de erro

#### Scenario: Escrita não repete
- **WHEN** a confirmação de presença recebe 503
- **THEN** a chamada não é repetida e a mensagem de erro aparece

#### Scenario: Timeout
- **WHEN** a API não responde em 15 s
- **THEN** a chamada é abortada e a tela mostra o estado de erro com "Tentar de novo"

### Requirement: Layout estável
Cards que dependem de dado assíncrono (diária pendente, função do jogador, estatísticas, banner de instalar, avisos no celular) SHALL reservar o espaço final ou aparecer sem empurrar o conteúdo já visível. A função do jogador MUST NOT trocar de "Linha" para "Goleiro" depois de exibida.

#### Scenario: Diária não empurra a home
- **WHEN** a diária pendente chega depois do hero
- **THEN** o hero e o card de próxima ação não mudam de posição vertical

#### Scenario: Função sem troca
- **WHEN** a Home carrega para um goleiro
- **THEN** a função aparece como skeleton até o dado chegar e então mostra "Goleiro", sem exibir "Linha" antes
