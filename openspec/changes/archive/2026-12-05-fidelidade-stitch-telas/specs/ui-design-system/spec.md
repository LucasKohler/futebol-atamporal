# Spec Delta

## MODIFIED Requirements

### Requirement: Componentes base do design system
O app SHALL oferecer componentes reutilizáveis para: botão (primário pílula com `glow-primary`, secundário com contorno, fantasma, perigo só em confirmação; altura mínima 44 px), chip/filtro (ativo dourado com `glow-active`, pode quebrar linha), selo de status (raio 8, fundo tingido), card, StatCard, linha de lista/ranking (líder com faixa dourada à esquerda), tabela com primeira coluna fixa e rolagem horizontal, folha inferior e diálogo.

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
- **THEN** o rótulo aparece acima do valor, o card tem borda `border-subtle` e o valor usa Barlow

#### Scenario: Linhas de ranking em contêiner
- **WHEN** um ranking com 4 jogadores é exibido
- **THEN** as linhas ficam num contêiner interno de fundo `surface-subtle` com divisórias entre elas, e a posição aparece em Barlow itálico ("1º")

#### Scenario: Par de botões secundários em uma linha
- **WHEN** dois botões secundários ficam lado a lado em 375 px ("Copiar resumo" e "Editar partida")
- **THEN** cada rótulo cabe em uma linha, com ícone de 18 px, sem quebra de texto

## ADDED Requirements

### Requirement: Selo de papel do jogador
O selo de papel ("Jogador · Linha", "Jogador · Goleiro", "Admin") SHALL ter contorno dourado, fundo dourado tingido e ponto dourado antes do texto.

#### Scenario: Selo no Perfil
- **WHEN** o Perfil de um jogador de linha é exibido
- **THEN** o selo "Jogador · Linha" aparece com contorno dourado e ponto à esquerda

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
