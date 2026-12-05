# Futebol Atemporal — Arquitetura de Animações & Movimento (Revisão)

> Revisão completa de motion e microinterações baseada no `ANIMACOES.md`, `DESIGN.md` e `JORNADA_DO_USUARIO.md`.  
> **Personalidade:** transmissão esportiva à noite — luz de estádio, placar eletrônico, resposta imediata ao toque e dourado `#FFC20E` guiando o olhar, sem nunca atrasar a leitura ou a ação.

---

## 0. Regras Invioláveis & Tokens

### Regras do sistema
1. **O dado muda na hora; a animação só acompanha.** Nenhum toque é bloqueado e nenhuma informação espera a transição terminar.
2. **Súmula ao vivo (`16b`): teto absoluto de `300 ms`.** O admin está em pé na beira do campo lançando gols com uma mão.
3. **`celebrate` (`480 ms`) só fora da Súmula.** Reservado para marcos de encerramento ou confirmação financeira (Pix confirmado, Concluir dia).
4. **Saída sempre mais rápida que entrada** (`160 ms` vs. `200–280 ms`).
5. **Menos movimento (`prefers-reduced-motion: reduce`):** remove deslocamento, escala, pulso, brilho e cascata; substitui por **fade de opacidade de `120 ms` (`duration/fast`)**.
6. **Vibração (`haptic`) é opcional** e nunca a única confirmação visual.
7. **Proibido animar:** números de ranking/artilharia ao trocar filtro, contagem regressiva do Pix e rolagem de listas longas.

### Tokens base (mantidos) + 3 tokens propostos para loops e cascata

| Token | Valor | Curva / Uso | Status |
| --- | --- | --- | --- |
| `duration/instant` | `80 ms` | `ease/standard` — resposta imediata ao toque, hover, foco | Mantido |
| `duration/fast` | `120 ms` | `ease/standard` — clique em botão, chips, fade de *menos movimento* | Mantido |
| `duration/base` | `200 ms` | `ease/standard` / `ease/enter` — placar, cápsula da barra, pódio | Mantido |
| `duration/slow` | `280 ms` | `ease/enter` / `ease/emphasis` — folha do Pix abrindo, troca de etapa | Mantido |
| `duration/exit` | `160 ms` | `ease/exit` — saída de folhas, toasts, menus e modais | Mantido |
| `duration/celebrate` | `480 ms` | `ease/emphasis` — Pix confirmado, encerramento da rodada (fora da Súmula) | Mantido |
| `duration/ambient` | `2400 ms` | `ease-in-out` — ciclo contínuo da luz do estádio no Hero *(formaliza o 2,4s já usado no CSS)* | **Proposto** |
| `duration/shimmer` | `1400 ms` | `linear` — varredura de esqueleto de carregamento sem competir com transições de UI | **Proposto** |
| `duration/stagger` | `40 ms` | Intervalo entre linhas do pódio ou revelação dos 3 times no sorteio | **Proposto** |

**Curvas:**
- `ease/standard`: `cubic-bezier(0.2, 0, 0, 1)`
- `ease/enter`: `cubic-bezier(0, 0, 0, 1)`
- `ease/exit`: `cubic-bezier(0.3, 0, 1, 1)`
- `ease/emphasis`: `cubic-bezier(0.34, 1.56, 0.64, 1)` *(somente em durações ≥ `200 ms`)*

---

## 1. Tabela de Achados por Tela e Momento

| Tela / Momento | Situação Atual | Problema | Proposta de Movimento | Tokens (Duração + Curva) | Versão "Menos Movimento" | Prioridade |
| --- | --- | --- | --- | --- | --- | --- |
| **16b · Súmula ao vivo**<br>Lançar gol | Placar faz `scale(1.15)` e botão pisca sem coreografia clara | Risco de parecer lento ou sem vínculo claro entre jogador tocado e placar | Flash da cor do time no card de `56 px` do jogador + placar sobe o dígito anterior e entra o novo (efeito placar eletrônico) dentro de `200 ms`; total ≤ `280 ms` | `fast` (`120 ms` `standard`) no card + `base` (`200 ms` `enter`) no dígito | Troca imediata do número com fade de `120 ms` e borda estática de destaque | **Alta** |
| **16b · Súmula ao vivo**<br>Desfazer gol | Sem animação definida | Admin precisa ter certeza visual imediata de que o gol foi revertido | Placar desce o dígito no sentido inverso (de cima para baixo) + badge `Desfeito` aparece em toast discreto no topo | `fast` (`120 ms` `exit`) no dígito + `base` (`200 ms` `enter`) no toast | Fade de `120 ms` no dígito e no toast | **Alta** |
| **16b · Súmula ao vivo**<br>Empate e pênaltis | Sem transição de estado | Mudança brusca de layout pode desorientar na beira do campo | Painel de pênaltis expande em altura com `opacity` + `translateY(8px → 0)` abaixo do placar; toques nas cobranças respondem em `80 ms` | `base` (`200 ms` `enter`) painel; `instant` (`80 ms` `standard`) cobrança | Fade de `120 ms` exibindo o bloco de pênaltis | **Alta** |
| **03 · Home**<br>Confirmar presença / Entrar na fila | Só o botão primário tem `:active` | Falta confirmação de que a vaga ou posição na fila foi garantida | Botão faz `scale(0.97)` no toque, troca rótulo para estado ativo e o selo de vagas/fila (`Lista cheia · 2 na fila`) pulsa uma vez (`1 → 1.06 → 1`) | `fast` (`120 ms` `standard`) botão + `base` (`200 ms` `emphasis`) selo | Troca de estado e texto com fade de `120 ms` | **Alta** |
| **03 · Home**<br>Promovido da fila | Sem feedback | Jogador não percebe visualmente que subiu da fila para a lista confirmada | Card de Próxima Ação recebe brilho dourado transitório na borda + selo muda de âmbar (`Na fila`) para verde (`Confirmado`) | `slow` (`280 ms` `emphasis`) | Fade de `120 ms` para o selo verde `Confirmado` | **Alta** |
| **07d · Folha do Pix**<br>Abrir, verificar e confirmar | Abre/fecha folha; sem estados de verificação, sucesso ou expirado | Usuário fica sem saber se o polling de 5 s está rodando ou se o pagamento fechou | **Abre:** sobe `280 ms` + scrim `0 → 64%`. **Verificando:** ponto âmbar respira suave no selo. **Confirmado:** anel dourado/verde expande e ícone check encaixa (`celebrate`). **Expirado:** código esmaece para 40% e botão `Gerar novo Pix` entra | Abre `slow` (`280 ms` `enter`); Fecha `exit` (`160 ms` `exit`); Confirmado `celebrate` (`480 ms` `emphasis`); Expirado `base` (`200 ms` `standard`) | Folha abre/fecha por fade `120 ms`; estados trocam por fade `120 ms` sem anel expansivo | **Alta** |
| **15 · Sorteio 3 Cores**<br>Sortear / embaralhar times | Sem animação | Sorteio instantâneo parece "travado" ou sem emoção de pelada | Os 3 cards de time (Laranja `#FF6A13`, Preto `#0A0A0A`, Verde `#22C55E`) entram em cascata horizontal/vertical de `40 ms` cada com leve `emphasis` | `base` (`200 ms` `emphasis`) + `stagger` (`40 ms`) por time | Os 3 blocos aparecem juntos em fade de `120 ms` | **Alta** |
| **Global · Navegação Inferior**<br>Troca de aba | Cápsula dourada desliza | Bom conceito, mas precisa garantir que rótulo e ícone não "pisquem" | Cápsula `#FFC20E` desliza horizontalmente entre os 4 itens (`Início`, `Partida`, `Rankings`, `Perfil`) enquanto o ícone ativo muda de cinza para `#050506` no meio do trajeto | `base` (`200 ms` `standard`) | Sem deslize; a cápsula aparece na nova aba em fade `120 ms` | **Alta** |
| **03 · Home**<br>Troca de etapa + Hero | Hero sempre anima na entrada; troca de etapa em `280 ms` | **Excesso:** animar entrada do Hero toda vez que volta para a Home cansa; só deve ocorrer na abertura do app ou mudança de etapa | Hero anima apenas no primeiro mount da sessão; luz do estádio pulsa sutilmente (`0.24 ↔ 0.34`). Troca de etapa (`Inscrição → Dia de jogo → Rodada fechada`) usa crossfade + slide curto de `8 px` | `base` (`200 ms` `enter`) na 1ª carga; `ambient` (`2400 ms`) luz; `slow` (`280 ms` `emphasis`) etapa | Luz do estádio fixa em `0.28`; troca de etapa em fade `120 ms` | **Média** |
| **18b · Fim e Melhores**<br>Fechar rodada (`Concluir dia`) | Sem animação | Ação crítica (libera diária de R$ 25,00) precisa de fechamento claro | Ao confirmar no diálogo, card resumo exibe selo `Rodada concluída` com expansão curta do ícone de troféu e transição suave para o resumo final | `celebrate` (`480 ms` `emphasis`) | Fade de `120 ms` exibindo o selo `Rodada concluída` | **Média** |
| **05 / 21 / 22 / 23 · Rankings**<br>Pódio + troca de abas e chips | Pódio entra em cascata; abas/chips sem movimento | Falta feedback tátil nos chips e continuidade na troca de aba (sem animar números!) | **Pódio:** 1º, 2º e 3º entram em cascata (`40 ms`) com brilho sutil na faixa dourada do líder. **Chips:** fundo `#FFC20E` surge com `scale(0.96 → 1)` no toque. **Números:** trocam instantaneamente (regra) | Pódio `base` (`200 ms` `enter` + `stagger` `40 ms`); Chips `fast` (`120 ms` `standard`) | Pódio e chips trocam por fade `120 ms`; faixa do líder estática | **Média** |
| **Global · Botões & Hover**<br>Desktop e toque mobile | Apenas `:active` no primário | No desktop (e PWA), botões secundários, cards interativos e ícones de olho não têm resposta de hover/focus | **Toque:** `scale(0.97)` + brilho reduzido. **Hover (pointer fine):** elevação sutil de borda (`border-control` clareia) e brilho dourado +10% no primário em `80 ms` | `instant` (`80 ms` `standard`) hover/foco; `fast` (`120 ms` `standard`) press | Sem `scale`; apenas mudança de cor/borda em `120 ms` | **Média** |
| **Global · Menu "⋯" e Seletores** | Sem animação | Abertura seca quebra a hierarquia de `elevation-3` | Menu nasce do ponto de origem (`transform-origin: top right`) com `scale(0.94 → 1)` + `opacity`; fecha mais rápido | Abre `fast` (`120 ms` `enter`); Fecha `instant` (`80 ms` `exit`) | Fade de `120 ms` sem escala | **Baixa** |
| **Global · Toasts**<br>(1 por tela) | Sem animação | Mensagens de confirmação/erro surgem e somem de golpe | Entra deslizando `8 px` de cima/baixo com `opacity`; sai deslizando `4 px` mais rápido | Entra `base` (`200 ms` `enter`); Sai `exit` (`160 ms` `exit`) | Fade de `120 ms` na entrada e saída | **Baixa** |
| **Global · Pull-to-refresh** | Sem animação | Usuário não sabe se a lista da pelada está atualizando | Ícone de bola/refresh gira proporcionalmente ao puxar; ao soltar, gira contínuo até os dados chegarem e recolhe em `160 ms` | `fast` (`120 ms` `standard`) recolhimento | Indicador estático `"Atualizando..."` com fade `120 ms` | **Baixa** |
| **Global · Estados (Skeleton, Vazio, Erro, Offline)** | Sem especificação | Telas parecem quebradas em rede 4G de campo/vestiário | **Skeleton:** varredura `shimmer` discreta em `#27272C`. **Vazio:** ícone + texto em fade `200 ms`. **Erro:** tremor horizontal curto (`±4 px`, `160 ms`) no campo/card. **Offline:** faixa fixa no topo desliza `200 ms` | `shimmer` (`1400 ms` `linear`); Vazio `base` (`200 ms`); Erro `exit` (`160 ms`) | Skeleton estático (`#27272C`); erro destaca borda vermelha em `120 ms` sem tremor | **Média** |

---

## 2. Os 5 Momentos de Assinatura (Quadro a Quadro)

Estes são os 5 comportamentos que dão ao **Futebol Atemporal** a cara de transmissão esportiva noturna:

### 1. Luz do Estádio & Hero (Home `03-P1..P4`)
- **`0 ms`:** Card do Hero inicia em `opacity: 0` e `translateY(12px)` (apenas na primeira abertura da sessão). O feixe radial dourado no topo direito está em `opacity: 0.24`.
- **`100 ms`:** Hero atinge ~75% da posição final com desaceleração suave (`ease/enter`); número gigante da camisa surge em marca d'água.
- **`200 ms`:** Hero estabiliza em `translateY(0)` e `opacity: 1`. A partir daqui, o feixe dourado inicia o ciclo contínuo `ambient` (`2400 ms`), respirando entre `0.24` e `0.34`.
- **Menos movimento:** Hero entra em fade de `120 ms`; luz do estádio permanece estática em `0.28`.

### 2. Placar Eletrônico & Gol na Cor do Time (Súmula `16b`) — teto `280 ms`
- **`0 ms` (toque no jogador `56 px`):** O dado do gol já é registrado na hora. O botão do jogador responde em `80 ms` com `scale(0.97)` e recebe um flash translúcido na cor do time (Laranja `#FF6A13`, Preto `#0A0A0A` com anel claro, ou Verde `#22C55E`).
- **`120 ms`:** O dígito antigo do placar (`Barlow Condensed 47px`) desliza `-10 px` para cima e apaga (`opacity: 0`), enquanto o novo dígito entra de `+10 px` abaixo com `scale(1.12)`.
- **`200–280 ms`:** O novo dígito assenta em `scale(1)` (`ease/standard`) e o flash no card do jogador se dissipa. O botão **Desfazer** permanece visível sem bloqueio.
- **Menos movimento:** Dígito e borda de confirmação trocam por fade de `120 ms`, sem rolagem vertical nem escala.

### 3. Revelação das 3 Camisas (Sorteio 3 Cores `15`)
- **`0 ms` (toque em "Sortear times"):** O primeiro bloco (**Time Laranja**) inicia em `opacity: 0`, `translateY(10px)` e `scale(0.97)`.
- **`40 ms` / `80 ms`:** Entram em cascata o **Time Preto** (`40 ms` de atraso) e o **Time Verde** (`80 ms` de atraso), cada um usando `base` (`200 ms` `ease/emphasis`).
- **`280 ms`:** Todos os três times estão assentados e prontos para ajuste manual ou início da súmula.
- **Menos movimento:** Os 3 times aparecem simultaneamente com fade de `120 ms`.

### 4. Cápsula Dourada Deslizante (Navegação Inferior Global)
- **`0 ms` (toque na aba):** A cápsula dourada (`#FFC20E` com `glow-active`) inicia o deslocamento horizontal a partir da aba anterior; o rótulo da nova aba já muda para `#FFC20E`.
- **`100 ms`:** A cápsula cruza metade do trajeto (`ease/standard`), mantendo a barra com `backdrop-blur` (`elevation-bar`) estável.
- **`200 ms`:** A cápsula encaixa sob o novo ícone (`#050506`), concluindo a transição sem recarregar a barra.
- **Menos movimento:** A cápsula aparece diretamente na aba selecionada com fade de `120 ms`.

### 5. Apito Final & Pix Confirmado (`celebrate` `480 ms`)
- **`0 ms`:** Ocorre **somente fora da Súmula** (ex.: Pix confirmado em `07d` ou `Concluir dia` em `18b`). Um anel radial dourado/verde parte do centro do ícone de confirmação (`scale(0.6)`, `opacity: 0.9`).
- **`240 ms`:** O ícone principal (`check_circle` ou `emoji_events`) atinge `scale(1.12)` usando `ease/emphasis`, enquanto o anel expande até `scale(1.5)` e perde opacidade.
- **`480 ms`:** O ícone assenta em `scale(1)` e o anel desaparece (`opacity: 0`), deixando o card estático em seu estado final de sucesso.
- **Menos movimento:** O estado de sucesso e o selo verde surgem em fade de `120 ms`, sem anel expansivo nem escala.

---

## 3. Análise de Excessos (O que evitar ou simplificar)

1. **Reentrada repetida do Hero na Home:** animar `hero-in` (`12 px`) sempre que o jogador volta de *Rankings* ou *Perfil* torna a navegação pesada. Aplicar apenas na primeira carga da sessão ou quando a etapa da Home muda.
2. **Escala em linhas de listas longas:** não aplicar `transform: scale()` ou `stagger` nas listas de 18+ jogadores (`PartidaJogador`, `ElencoENotas`, `DiariasRodadaAdmin`), pois pesa na rolagem e compete com o scroll nativo.
3. **Animação de números ao filtrar Rankings:** ao alternar entre *Mês*, *Ano* ou *Geral*, os números devem atualizar instantaneamente para permitir comparação visual rápida.
4. **Contagem regressiva do Pix:** o timer em `Roboto Mono` nunca deve pulsar ou girar por segundo — apenas altera a cor para âmbar/vermelho nos últimos 60 segundos.

---

## 4. Matriz de Estados do Sistema

| Estado | Comportamento Visual e de Movimento | Duração / Curva | Menos Movimento |
| --- | --- | --- | --- |
| **Carregando (Skeleton)** | Blocos em `#27272C` com varredura diagonal suave em `#3A3A41` | `shimmer` (`1400 ms` `linear` loop) | Blocos estáticos em `#27272C` sem varredura |
| **Sucesso** | Selo verde (`#0D2617` / `#4ADE80`) + toast deslizando `8 px` (ou `celebrate` no Pix/Fechamento) | `base` (`200 ms` `enter`) / `celebrate` (`480 ms`) | Fade de `120 ms` |
| **Erro de validação** | Campo destaca borda `#F87171` + micro-tremor horizontal (`0 → -4 → +4 → 0 px`) | `exit` (`160 ms` `standard`) | Borda `#F87171` + mensagem em fade `120 ms` |
| **Sem conexão (Offline)** | Faixa fixa no topo (`surface-raised` + ícone `wifi_off`) desliza de `-100%` para `0` | `base` (`200 ms` `enter`) | Aparece no topo em fade `120 ms` |

---

## 5. Base CSS Atualizada (Pronta para Protótipos)

```css
:root {
  --duration-instant: 80ms;
  --duration-fast: 120ms;
  --duration-base: 200ms;
  --duration-slow: 280ms;
  --duration-exit: 160ms;
  --duration-celebrate: 480ms;
  --duration-ambient: 2400ms;
  --duration-shimmer: 1400ms;
  --duration-stagger: 40ms;

  --ease-standard: cubic-bezier(0.2, 0, 0, 1);
  --ease-enter:    cubic-bezier(0, 0, 0, 1);
  --ease-exit:     cubic-bezier(0.3, 0, 1, 1);
  --ease-emphasis: cubic-bezier(0.34, 1.56, 0.64, 1);
}

/* Botões e alvos interativos */
.btn-primary,
.btn-secondary,
.tap-target {
  transition:
    transform var(--duration-fast) var(--ease-standard),
    box-shadow var(--duration-fast) var(--ease-standard),
    border-color var(--duration-instant) var(--ease-standard),
    background-color var(--duration-instant) var(--ease-standard);
}
.btn-primary:active,
.tap-target:active {
  transform: scale(0.97);
}
@media (hover: hover) {
  .btn-primary:hover { filter: brightness(1.05); }
  .btn-secondary:hover { border-color: #C8C8D0; }
}

/* Placar eletrônico na Súmula (<= 300ms) */
@keyframes score-digit-in {
  from { opacity: 0; transform: translateY(10px) scale(1.12); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
.score-digit.is-updated {
  animation: score-digit-in var(--duration-base) var(--ease-enter);
}

/* Flash na cor do time ao lançar gol */
@keyframes team-goal-flash {
  0%   { transform: scale(0.97); }
  40%  { transform: scale(1); filter: brightness(1.18); }
  100% { transform: scale(1); filter: none; }
}
.player-goal-btn.is-scoring {
  animation: team-goal-flash 280ms var(--ease-standard);
}

/* Cascata do sorteio de 3 cores e pódio */
@keyframes card-cascade-in {
  from { opacity: 0; transform: translateY(10px) scale(0.97); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
.cascade-item {
  animation: card-cascade-in var(--duration-base) var(--ease-emphasis) both;
}
.cascade-item:nth-child(2) { animation-delay: calc(var(--duration-stagger) * 1); }
.cascade-item:nth-child(3) { animation-delay: calc(var(--duration-stagger) * 2); }

/* Celebração fora da Súmula (Pix confirmado / Rodada concluída) */
@keyframes celebrate-pop {
  0%   { opacity: 0; transform: scale(0.75); }
  60%  { opacity: 1; transform: scale(1.1); }
  100% { opacity: 1; transform: scale(1); }
}
.is-celebrating {
  animation: celebrate-pop var(--duration-celebrate) var(--ease-emphasis) both;
}

/* Erro de validação curto */
@keyframes field-shake {
  0%, 100% { transform: translateX(0); }
  30%      { transform: translateX(-4px); }
  70%      { transform: translateX(4px); }
}
.is-error {
  animation: field-shake var(--duration-exit) var(--ease-standard);
}

/* Menos movimento: desliga deslocamento, escala, pulso e cascata */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation: none !important;
    transition-property: opacity, color, background-color, border-color !important;
    transition-duration: var(--duration-fast) !important;
    transition-timing-function: var(--ease-standard) !important;
  }
}
```

---

## 6. Próxima Etapa — Telas Prioritárias para Protótipo Interativo

Seguindo a ordem de maior impacto na jornada (uma tela por vez, mantendo layout, conteúdo e `DESIGN.md`):

1. **`16b · Súmula ao vivo`** — placar eletrônico, toque de gol por time (Laranja, Preto, Verde), desfazer e expansão de pênaltis (teto `300 ms`).
2. **`03-P1..P3 · Home do Jogador`** — confirmar presença / entrar na fila, luz do estádio e cápsula dourada na barra inferior.
3. **`07d · Folha do Pix`** — abertura/fechamento da folha, estado verificando, celebração de confirmado (`480 ms`) e estado expirado.
4. **`15 · Sorteio 3 Cores`** — cascata de sorteio dos 3 times (`40 ms` entre Laranja, Preto e Verde).
