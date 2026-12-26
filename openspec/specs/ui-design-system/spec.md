# ui-design-system Specification

## Purpose

Define a identidade visual do app (tema escuro com acento dourado), seus tokens e as regras de composição que toda tela MUST seguir, conforme `references/stitch-export-2026-12/design_system_futebol_atemporal.md`.

## Requirements

### Requirement: Tokens semânticos do tema escuro
O app SHALL expor as cores apenas por tokens semânticos (`bg-page`, `surface`, `surface-subtle`, `surface-raised`, `surface-selected`, `text-*`, `border-*`, `action-*`, `success/warning/danger/info-*`, `team-*` incluindo `team-red`, `team-red-text`, `team-green`, `team-green-text`, `team-orange`, `team-orange-text` e `team-black`, `podium-*`, `scrim`) com os valores do design system. Telas MUST NOT usar valores hexadecimais literais nem os aliases Material 3 antigos.

#### Scenario: Fundo e card usam os valores do design system
- **WHEN** qualquer tela autenticada é renderizada
- **THEN** o `body` tem fundo `#0A0A0B` e os cards têm fundo `#1C1C20` com borda `#3A3A41` e raio 16 px

#### Scenario: Nenhum literal de cor nas telas
- **WHEN** o teste estático varre `apps/web/src/app` e `apps/web/src/components`
- **THEN** não encontra classes com cor arbitrária (`bg-[#...]`, `text-[#...]`) nem nomes de alias Material 3 (`on-surface`, `surface-container*`, `pitch-green-container`)

#### Scenario: Tokens do time Vermelho com contraste AA
- **WHEN** elementos do time Vermelho usam `bg-team-red` e `text-team-red-text` sobre `surface`
- **THEN** o texto atende contraste WCAG AA e os tokens estão registrados em `globals.css` e `tailwind.config.ts`

### Requirement: Contraste mínimo dos pares de texto
Todo par texto/fundo definido pelos tokens SHALL ter contraste WCAG AA (4,5:1 para texto normal, 3:1 para texto ≥ 18 px ou negrito ≥ 14 px).

#### Scenario: Pares de status passam em AA
- **WHEN** o teste calcula o contraste de `success-text/success-bg`, `warning-text/warning-bg`, `danger-text/danger-bg`, `info-text/info-bg`, `text-on-brand/action-primary` e `text-muted/surface`
- **THEN** todos atingem pelo menos 4,5:1

### Requirement: Famílias tipográficas por papel
O app SHALL usar Barlow Condensed para títulos de tela, placar, números de estatística e logotipo; Inter para a interface; Permanent Marker só em pinceladas de marca; Roboto Mono só para códigos Pix. As escalas `display-*`, `title*`, `subtitle`, `body*`, `button`, `label`, `caption`, `overline` e `code` SHALL existir como utilitários.

#### Scenario: Título de tela em Barlow
- **WHEN** a tela Rankings é aberta
- **THEN** o título "RANKINGS" usa Barlow Condensed 800, 33 px, maiúsculas

#### Scenario: Código Pix em mono
- **WHEN** a folha do Pix exibe o código copia e cola
- **THEN** o código usa Roboto Mono 14/20

### Requirement: Ícones de linha, sem emoji como ícone de UI
Ícones de interface SHALL ser Material Symbols Outlined. Emoji MAY aparecer só como conteúdo (prêmios, medalhas) e MUST NOT ser o único rótulo de um controle ou de uma cor de time.

#### Scenario: Times sem emoji
- **WHEN** a lista de times da rodada é exibida
- **THEN** cada time aparece com um ponto/círculo na cor e o nome escrito, sem emoji

### Requirement: Um único CTA dourado por tela
Cada tela SHALL ter no máximo um botão primário dourado visível por vez, apontando a ação principal da etapa. Ações destrutivas MUST ficar em menu ou atrás de diálogo de confirmação.

#### Scenario: Home com um primário
- **WHEN** a Home está no estado "Inscrições abertas" e o jogador está confirmado
- **THEN** há exatamente um botão com estilo primário na tela e "Sair da lista" é um botão secundário que abre confirmação

### Requirement: Componentes base do design system
O app SHALL oferecer componentes reutilizáveis para: botão (primário pílula com `glow-primary`, secundário com contorno, fantasma, perigo só em confirmação; altura mínima 44 px), chip/filtro (ativo com contorno e fundo dourado tingido, em uma linha com rolagem horizontal), trilho de abas segmentado (aba ativa em placa `surface-raised` com texto dourado), selo de status (raio 8, fundo tingido), card, título de seção, grade de estatísticas, barra de proporção, lista de pessoas, linha de lista/ranking (líder com faixa dourada à esquerda), tabela com primeira coluna fixa e rolagem horizontal, folha inferior e diálogo.

#### Scenario: Botão abaixo do alvo mínimo é rejeitado
- **WHEN** o teste de componentes renderiza cada variante de botão
- **THEN** todas têm altura mínima de 44 px e foco visível com anel `#FFDF5E`

#### Scenario: Tabela estreita rola mantendo a primeira coluna
- **WHEN** a tabela de cores é exibida em 320 px de largura
- **THEN** a tabela rola na horizontal e a coluna "Cor" permanece fixa

#### Scenario: Card em destaque com borda dourada
- **WHEN** um card em destaque é exibido (Hero da Home, Artilheiro do mês, Craques do mês, diária a pagar, partida da Central)
- **THEN** a borda usa o tom dourado escuro do tema com brilho dourado e nunca branco ou `text-primary`

#### Scenario: StatCard com rótulo em cima
- **WHEN** um StatCard de grade é exibido (Perfil, Central do admin, Notificações do admin)
- **THEN** o rótulo aparece acima do valor, o valor usa Barlow e as células ficam num card só, com borda e divisórias `border-subtle`

#### Scenario: Linhas de ranking em contêiner
- **WHEN** um ranking com 4 jogadores é exibido
- **THEN** as linhas ficam num card só, com divisórias entre elas, e a posição aparece em Barlow itálico ("1º")

#### Scenario: Par de botões secundários em uma linha
- **WHEN** dois botões secundários ficam lado a lado em 375 px ("Copiar resumo" e "Editar partida")
- **THEN** cada rótulo cabe em uma linha, com ícone de 18 px, sem quebra de texto

### Requirement: Textos sem corte e em pt-BR
Rótulos, subtítulos e nomes SHALL quebrar linha em vez de truncar com reticências. Valores SHALL seguir pt-BR: "R$ 25,00", "Hoje · 20:00", "há 4 h", vírgula decimal.

#### Scenario: Nome longo quebra linha
- **WHEN** um jogador tem apelido de 30 caracteres na lista da partida em 375 px
- **THEN** o nome aparece inteiro em duas linhas, sem `text-overflow: ellipsis`

### Requirement: Layout mobile first
As telas SHALL ser desenhadas para 375 px com margem lateral de 24 px, padding de card 16 px, 20 px entre cards e 32 px entre seções; em telas largas a coluna SHALL ficar centralizada sem rolagem horizontal da página.

#### Scenario: Sem rolagem horizontal
- **WHEN** qualquer rota é aberta em 320 px de largura
- **THEN** `document.documentElement.scrollWidth` não excede a largura da janela

### Requirement: Papel do jogador
O papel ("Jogador · Linha", "Jogador · Goleiro") SHALL aparecer como texto curto logo abaixo do nome na Home e no Perfil, e só depois que o papel real estiver carregado.

#### Scenario: Papel no Perfil
- **WHEN** o Perfil de um jogador de linha termina de carregar
- **THEN** "Jogador · Linha" aparece abaixo do nome, em dourado, e nunca mostra outro papel antes

### Requirement: Controles de formulário com aparência do tema
Campos `select` e de horário SHALL usar a aparência do tema (fundo `surface-subtle`, borda `border-control`, raio 12, seta e ícone de relógio do tema). Valor numérico ou textual ausente SHALL aparecer como campo vazio com placeholder e MUST NOT aparecer como "undefined" ou "null".

#### Scenario: Select sem seta nativa
- **WHEN** a tela Aberturas da lista é exibida no Chromium
- **THEN** os `select` de dia mostram a seta do tema e não a aparência nativa do navegador

#### Scenario: Valor ausente
- **WHEN** o grupo não tem valor de multa configurado
- **THEN** o campo "Multa (R$)" fica vazio com o placeholder "0,00"

### Requirement: Textos fixos iguais ao Stitch
Os textos fixos das telas (títulos, sobretítulos, descrições, rótulos, estados vazios e ajudas) SHALL ser iguais aos da tela correspondente em `references/stitch-export-2026-12/`. Textos que vêm de dados (nome do grupo, local, nomes, valores) SHALL continuar vindo da API. Telas e módulos que existem no app e não no Stitch SHALL seguir o mesmo tom e tamanho dos textos do Stitch.

#### Scenario: Descrição de módulo da Central
- **WHEN** a Central do admin lista o módulo Súmula do dia
- **THEN** a descrição é "Placar ao vivo, pênaltis e fechamento", sem emoji

#### Scenario: Título de tela sem destaque indevido
- **WHEN** a Partida do jogador é exibida
- **THEN** o título "PRÓXIMA PELADA" aparece inteiro em `text-primary`, como no Stitch

### Requirement: Telefone com máscara
Números de celular exibidos SHALL ter máscara, nunca dígitos crus: "(11) 98888-0000" no Perfil e "11 99999-9999" nas linhas do Elenco, como nas telas do Stitch.

#### Scenario: Celular no Elenco
- **WHEN** o Elenco mostra o jogador com celular `11999991012`
- **THEN** a linha mostra "11 99999-1012"

### Requirement: Menu de linha em portal sem corte por overflow
O componente `RowMenu` ("⋯") SHALL renderizar seu popover em um portal no `document.body` com posicionamento fixo relativo ao botão acionador e camada de empilhamento acima de cards e listas (`z-index` elevado), invertendo a abertura para cima automaticamente quando não houver espaço suficiente abaixo na viewport.

#### Scenario: Menu da última linha em lista com overflow-hidden
- **WHEN** o admin abre o menu "⋯" do último mensalista na lista de Admin > Mensalistas (container com `overflow-hidden`)
- **THEN** todas as opções do menu (ex.: "Gerar Pix" e ação de cancelar abaixo) ficam totalmente visíveis e clicáveis, sem corte pelo container

#### Scenario: Fechamento acessível do menu em portal
- **WHEN** o menu "⋯" está aberto e o usuário pressiona Escape ou clica fora do menu
- **THEN** o menu fecha e, ao pressionar Escape, o foco retorna ao botão acionador

### Requirement: Seletor de jogador estilizado (single e multi)
O Design System SHALL oferecer o componente reutilizável `PlayerSelect` (modos `single` e `multi`) estilizado no tema escuro, exibindo para cada opção o avatar do jogador (foto ou iniciais), o nome, a bolinha da cor do time (com rótulo `sr-only`, sem texto redundante como "(Verde)"), subtítulo opcional de estatísticas e estado de seleção claro, operável por toque e teclado.

#### Scenario: Seleção única (Autor do gol)
- **WHEN** o componente `PlayerSelect` é usado em modo `single` e o usuário escolhe um jogador
- **THEN** o valor selecionado exibe avatar, nome e bolinha da cor do time no gatilho e o painel fecha automaticamente

#### Scenario: Seleção múltipla (Melhores da partida e Melhores goleiros)
- **WHEN** o componente `PlayerSelect` é usado em modo `multi` e o usuário marca dois jogadores
- **THEN** ambos ficam destacados com estado selecionado claro no painel e exibidos no resumo/chips do controle, permitindo desmarcar qualquer um deles ou deixar vazio ("Sem prêmio")

### Requirement: Seletor customizado em folha inferior (único e múltiplo)
O Design System SHALL fornecer um componente reutilizável de seletor customizado em folha inferior fiel a `prototipos/seletores/board-seletores.html`, com escolha única (busca e agrupamento opcional) e multi-select (limite `maxSelections`, contador `n/max`, chips removíveis e botão `"Confirmar (n)"`). O componente SHALL cumprir `role="combobox"`/`listbox`, navegação por teclado, anel de foco do estado `"Campo com foco"` e alvo de toque mínimo de 44 px.

#### Scenario: Estados visuais do gatilho e da busca
- **WHEN** o componente é renderizado nos estados vazio, preenchido, com foco, com chips no multi-select e busca sem resultado
- **THEN** cada estado corresponde exatamente à Tela 4 de `prototipos/seletores/board-seletores.html`, usando apenas tokens semânticos do tema

#### Scenario: Escolha única com busca e agrupamento
- **WHEN** o usuário abre um seletor de escolha única com opções agrupadas por time e filtra na busca
- **THEN** os grupos e opções são filtrados em tempo real, o item selecionado aparece com fundo `surface-selected`, borda dourada e check dourado, e tocar em uma opção confirma e fecha a folha

#### Scenario: Multi-select respeita limite e confirma explicitamente
- **WHEN** o usuário seleciona opções até atingir `maxSelections`
- **THEN** o contador exibe `<max>/<max>`, novas opções ficam bloqueadas até desmarcar alguma, e a alteração só é aplicada ao tocar `"Confirmar (n)"` (fechar sem confirmar descarta a edição)

#### Scenario: Acessibilidade e teclado
- **WHEN** o usuário navega o seletor por teclado (`Enter`/`Space`, setas, `Escape`)
- **THEN** o foco fica visível com o contorno dourado do estado `"Campo com foco"`, `Escape` fecha devolvendo foco ao gatilho, e todos os botões/opções mantêm altura mínima de 44 px

#### Scenario: Nenhum select nativo restante no app
- **WHEN** o app é inspecionado (incluindo `Select.tsx`, `GameEditor`, `CloseDayTab`, `DayCheckTab`, `LiveTab`, `admin/notificacoes`, `admin/registro`, `admin/sorteio`, `admin/aberturas`, `admin/mensalistas`, `rankings`, `PixAdmin`, `partida` e `RegistrationControls`)
- **THEN** nenhum deles renderiza `<select>` nativo do navegador e todos usam o componente customizado único do Design System
