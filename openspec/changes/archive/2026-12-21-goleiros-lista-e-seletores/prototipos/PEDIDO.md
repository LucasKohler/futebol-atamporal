# Pedido — Lista de goleiros, função principal goleiro e seletores customizados

Projeto: Futebol Atemporal (`LucasKohler/futebol-atamporal`). Pedido do Lucas em 21/12/2026.

> Palavras do Lucas: "envie para a fábrica o pedido dessa mudança, junto da modificação da tela. Quero junto dessa change os novos dropdowns e multiselects. Preciso que foque de forma extremamente forte na fidelidade visual com os protótipos, pois nossos implementadores têm a fama de fugir do que foi projetado de interface."

## 1. O que entra nesta change

### A. Lista e fila de goleiros
- A lista de goleiros abre junto com a lista normal da partida, mas aparece separada: é uma seção própria, "LISTA DE GOLEIROS", com a sua "Fila de goleiros".
- Só entra nela quem está marcado como apto para o gol (`CanPlayGoalkeeper` / "Apto para o gol" no admin).
- Quem não é apto vê o botão "Entrar na lista de goleiros" bloqueado e o aviso com a explicação (tela 04s-H).
- O admin vê e gerencia as duas listas com abas "Linha" e "Goleiros" (tela 04a-G).

### B. Goleiro como função principal
- No card de edição do jogador em Elenco & Notas, dentro de "Notas (0 a 10)", entra o controle "Função principal: Linha | Goleiro" (tela 09-G).
- Exemplo real: o Lucas (LABUBÔNICO) tem goleiro como função principal.
- Os cards fechados do elenco mostram os selos "Goleiro" e "Apto p/ gol".

### C. Seletores customizados (dropdown e multi-select)
- Substituem o `<select>` nativo, conforme o board "Futebol Atemporal — Seletores customizados":
  - Tela 1: escolha única em folha inferior, com busca e agrupamento por time (ex.: "Autor do gol").
  - Tela 2: multi-select com limite e contador (ex.: "Melhores da partida", até 3, botão "Confirmar (n)").
  - Tela 3: multi-select de goleiros (ex.: "Melhores goleiros", até 2).
  - Tela 4: estados do componente (vazio, preenchido, com foco, chips do multi-select, busca sem resultado).
- Onde há `<select>` hoje (origin/dev 30bb618): `components/ui/Select.tsx`; `admin/notificacoes/page.tsx` (3); `admin/registro/page.tsx`; `admin/sorteio/page.tsx` (2); `partida/page.tsx`; `components/admin/RegistrationControls.tsx` (2); `components/admin/live/DayCheckTab.tsx`, `GameEditor.tsx` e `LiveTab.tsx` (2). Quais deles migram é decisão da spec: se tiver dúvida, pergunte ao Lucas.

## 2. Protótipos (fonte da verdade visual)

Pasta local: `C:/Users/lucas/stitch-exports/futebol-goleiros-seletores/`. Cada tela tem `.html` (exportado do Stitch, é o que vale) e `.png` (renderizado em 390px, só para conferência rápida).

| Arquivo | Tela no Stitch |
|---|---|
| `novas/04s-G-partida-jogador-lista-goleiros` | projeto 5860415870409383742, `node_10058311754909615296` |
| `novas/04s-H-jogador-sem-aptidao-gol` | projeto 5860415870409383742, `node_12897575889565299467` |
| `novas/09-G-elenco-notas-funcao-principal` | projeto 5860415870409383742, `node_13712252592011476129` |
| `novas/04a-G-partida-admin-lista-goleiros` | projeto 5860415870409383742, `node_1199605117610192251` |
| `antes/04s`, `antes/04a`, `antes/09` | telas atuais de referência (mesmo projeto) |
| `seletores/board-seletores` | projeto 18402809461993918489, `node_5618183953175703147` |

Copie esta pasta para `openspec/changes/<change>/prototipos/`, que é a convenção do repositório (o semgrep já ignora esses HTML).

Para baixar de novo pelo Stitch: `stitch download screen <node> --project <projeto> -f html` (CLI `@google/stitch`, com a `STITCH_API_KEY` do ambiente).

Detalhe conhecido para corrigir na implementação, sem inventar: na 04a-G, os contadores do topo ("14 confirmados · 3 livres · 3 na fila") não batem com a aba "Linha 12/14 · fila 2". Use os números reais da partida.

## 3. Fidelidade visual — regra forte desta change

O Lucas pediu ênfase máxima. O protótipo é o contrato da interface: a implementação tem que ficar igual a ele, não "parecida".

1. **Antes de codar cada tela**, abra o `.html` do protótipo e copie dele a estrutura, a ordem dos blocos, os textos exatos (acentos e maiúsculas inclusive), os ícones (nome do Material Symbol), as cores, os raios, os espaçamentos e os tamanhos de fonte. Mapeie cada classe do protótipo para o token equivalente do tema (`docs/DESIGN.md`). Só crie token novo se não existir equivalente, e registre isso.
2. **Proibido "adaptar" por conta própria**: trocar componente, reordenar seção, mudar texto, trocar ícone, juntar ou separar cards, mudar cor de selo, tirar estado. Se algo do protótipo não couber nas regras do app, pare e peça a decisão do Lucas, mostrando os dois lados.
3. **Prova visual obrigatória por tela**: um teste Playwright em 390×844 que tira print da tela implementada com dados iguais aos do protótipo (LABUBÔNICO, CARECA, ZÉ DA LUVA, NETINHO, 12/14, 2/3…). Junte ao PR, lado a lado, o print do protótipo e o print implementado. Faça isso para as 4 telas novas e para as 4 telas do board de seletores, incluindo os estados da tela 4.
4. **Checklist de diferenças no PR**: para cada tela, a lista do que difere do protótipo e por quê. "Nenhuma diferença" só vale com a prova lado a lado.
5. **Revisão**: o revisor compara os prints lado a lado antes do código. Diferença visual não justificada reprova o PR, como se fosse um bug.
6. Os seletores entram como componente único reutilizável (escolha única e múltipla), seguindo exatamente o board, e cada `<select>` migrado usa esse componente. Acessibilidade: role combobox/listbox, teclado, foco visível igual ao estado "Campo com foco", e alvo de toque de no mínimo 44 px.

## 4. Regras atuais para manter (lidas na `main` e8adf59)

- `PlayerLimit` padrão 14; `WaitlistLogic.Place` confirma até o limite e depois põe na fila numerada de 1 a N; `Rebalance` promove na ordem da fila.
- Mensalista/Avulso (`PriorityClass`) têm janelas de abertura separadas e não mudam a ordem da fila.
- Jogador: `CanPlayGoalkeeper` ("Apto para o gol") e `GoalkeeperRating` (0 a 10; nulo = "sem nota"), editados no `PlayerEditor`.
- O sorteio de 3 times escolhe um goleiro apto por time e avisa "{cor} sem goleiro apto".
- Textos atuais: "Entrar na lista", "Sair da lista", "Confirmados (n)", "Fila de espera (n)", "n/14 vagas · fila n".

## 5. Decisões de produto em aberto (perguntar ao Lucas na spec; os protótipos usam a resposta provisória entre parênteses)

1. Quantas vagas de goleiro existem, e se elas contam dentro das 14 ou são a mais (3, uma por time).
2. Quando a lista de goleiros enche: fila própria de goleiros, e se quem está nela pode estar também na lista de linha (fila própria; uma lista por vez).
3. Goleiro principal: entra automático ou opcional na lista de goleiros, se fica proibido de jogar na linha, e se exige "Apto para o gol" (entra direto, vai para o gol no sorteio, exige apto).
4. Se os mensalistas também abrem antes na lista de goleiros.
5. Se faltar goleiro, se o sorteio pode puxar um apto da lista de linha, como faz hoje.
