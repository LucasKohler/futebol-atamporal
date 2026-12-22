## ADDED Requirements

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
