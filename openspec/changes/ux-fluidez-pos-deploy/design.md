# Design

## Context

### Mapa de contexto

| Área | Arquivos | Estado observado (09/12/2026, produção) | Referência |
|---|---|---|---|
| Moldura | `components/AppShell.tsx`, `components/notifications/NotificationBell.tsx`, `lib/shell.ts` | Cada página renderiza seu próprio `AppShell`; trocar de aba desmonta a moldura, o sino volta a `unread=0` e pisca. | Telas originais do Stitch `8916079698125719557` |
| Sessão e dados | `lib/useSession.ts`, `lib/api.ts` (`send()` em ~662) | Sessão e grupo buscados em sequência; nenhum cache entre telas; `send()` sem timeout nem nova tentativa; Cloud Run com min-instances 0 gera partida a frio. | — |
| Carregamento | `app/partida`, `app/perfil`, `app/rankings`, `components/admin/AdminLoading` | "Carregando…" solto e spinner no admin; conteúdo pula ao chegar (Linha→Goleiro). | `ui-motion` (skeleton `shimmer`) |
| Push | `components/pwa/PushToggle.tsx` (estado inicial null em ~49/125), `app/avisos` | Card aparece vazio e depois muda; a API já responde 503 `push_not_configured` quando o push está desligado, mas o app trata como erro genérico. | Protótipo D |
| Identidade PWA | `app/manifest.ts`, `app/layout.tsx`, `public/icons/*`, SW | `theme_color #065f46` e `background_color #002d1f` deixam a barra do Android verde; ícones antigos. | Protótipo A |
| Banner | `components/pwa/*` (banner de instalação), `app/page.tsx` | Banner encostado no card do jogador. | Protótipo B |
| Nome da pelada | `app/page.tsx:391`, `app/admin/fila/page.tsx:153`, `app/login/page.tsx:90`, `app/admin/aberturas`, `RegistrationScheduleService.cs:54,164` | "Pelada de quinta" fixo; a API já guarda `Title` (null se vazio) e o copia para a partida. | Protótipo C |
| Navegação admin | `components/admin/AdminShell.tsx`, `AdminTabs.tsx`, `AdminModuleNav`, `app/admin/page.tsx:298` | Chips com todos os módulos em cada tela ("balões"), fora do Stitch. | Protótipo E (Central) e protótipos F (`F-admin-elenco-antes`/`-depois`, `F-admin-mensalidades`; telas 09–12 do Stitch) |

Riscos principais: refatorar a moldura para um layout compartilhado mexe em todas as rotas; cache em memória pode mostrar dado velho se uma escrita esquecer de invalidar; trocar ícones exige reinstalar o PWA em alguns aparelhos.

## Goals / Non-Goals

**Goals:**
- Troca de tela sem tela branca, sem "Carregando…" e sem piscar sino ou card de avisos.
- Primeira visita após a API dormir com resposta tolerante (timeout, nova tentativa, aquecimento).
- Barra do sistema e ícones na identidade escura e dourada.
- Nome da pelada correto em todas as telas.
- Navegação do admin fiel ao Stitch.
- Revisão de fidelidade UI/UX pelo Gemini antes do merge.

**Non-Goals:**
- min-instances > 0 no Cloud Run, cache offline no SW, ligar VAPID (passo do Lucas), telas além de A–E, mudança de contrato da API.

## Decisions

1. **Moldura em layout compartilhado.** Criar grupo de rotas `app/(app)/layout.tsx` com `AppShell` uma vez; as páginas passam só título/slots por contexto leve (`ShellSlots`). O sino e a cápsula ativa da barra inferior sobrevivem à navegação. Alternativa rejeitada: memoizar o `AppShell` por página (não evita remontagem). Subpáginas (`/avisos`, `nova_*`) continuam com o modo `subpage` atual dentro do mesmo layout.
2. **Cache próprio em `lib/api.ts`, sem dependência nova.** Mapa em memória por aba `chave → {dados, promessa, horário}` para GETs: devolve o dado em cache na hora e revalida em segundo plano (stale-while-revalidate), deduplica requisições iguais em voo, escrita (`POST/PUT/PATCH/DELETE`) invalida pelo prefixo do recurso, logout limpa tudo. Alternativas rejeitadas: SWR/react-query (dependência e refactor amplo, contra "mudança mínima").
3. **Rede tolerante.** `send()` ganha `AbortController` de 15 s; GET repete 1 vez após 600 ms em erro de rede ou 502/503/504; escrita nunca repete. Ao abrir o app, `fetch('/api/health')` sem esperar resposta aquece o Cloud Run.
4. **Sessão e grupo em paralelo.** `useSession` dispara `me` e grupo atual com `Promise.all` e usa o cache (decisão 2).
5. **Skeletons.** Componente `Skeleton` em `components/ui` (blocos `#27272C`, `shimmer` 1400 ms, estático com menos movimento, `aria-busy`). Cada tela recebe um skeleton no formato do conteúdo final; `AdminLoading` passa a usar o mesmo componente.
6. **Card de push com 4 estados.** `PushToggle` vira `PushCard` com estado `loading | off | on | unavailable`, altura fixa desde o primeiro frame, selo abaixo do título. `unavailable` quando `vapidPublicKey()` responde 503 `push_not_configured`. Usado no Perfil e em Avisos.
7. **Nome da pelada.** Helper `peladaName(match)` em `lib/format`: `title?.trim()` ou "Pelada de <dia>" com `Intl.DateTimeFormat('pt-BR', {weekday:'long', timeZone:'America/Sao_Paulo'})` sem "-feira". Campo "Nome da pelada" em Aberturas grava o `Title` que a API já aceita; nenhum endpoint novo.
8. **Login neutro.** Sem sessão não há partida; subtítulo fixo "Lista, sorteio e súmula da sua pelada".
9. **Identidade PWA.** Ícones PNG gerados dos SVGs do protótipo A (`prototipos/A-*.html`) por `scripts/gerar-icones.mjs`, que renderiza cada SVG com o Playwright já instalado e grava os PNGs commitados (sem dependência nova); manifest e `viewport.themeColor` em `#0A0A0B`. Banner com `mb-4` reservado e oculto em `display-mode: standalone`.
10. **Admin sem chips de módulo.** Remover `AdminModuleNav` de `AdminShell`/`AdminTabs`; a Central passa a listar `ADMIN_MODULES` em linhas agrupadas (RODADA SEMANAL, PESSOAS, FINANCEIRO, GRUPO) com selo de pendências. Abas internas (Financeiro) continuam.
11. **Revisão de fidelidade.** Gemini (agy) revisa pelo `~/eng-home/REVIEW.md` em duas áreas (fluidez/dados e telas/identidade), comparando capturas Playwright em 375 px com `prototipos/` e o Stitch original; máximo 2 rodadas.

## Risks / Trade-offs

- [Layout compartilhado quebra rotas que dependem do `AppShell` local] → Mover uma rota por vez no mesmo lote, com os testes de navegação existentes rodando a cada tarefa.
- [Cache mostra dado velho] → Invalidação por prefixo em toda escrita, testada por cenário; TTL máximo de 60 s para revalidar ao focar a aba.
- [Retry duplica efeito] → Só GET repete; teste garante que POST com 503 não repete.
- [Ícone antigo continua no celular] → Novo nome de arquivo (`?v=2` no manifest) e nota no PR de que pode ser preciso reinstalar.
- [Dia da semana errado perto da meia-noite] → Cálculo sempre em America/Sao_Paulo, com teste de 23:30 BRT.

## Migration Plan

Sem migração de dados. Deploy normal pela Vercel; partidas antigas sem título passam a mostrar o nome pelo dia. Rollback = reverter o PR.

## Open Questions

Nenhuma que mude o que será construído. O texto do subtítulo do login e o padrão "Pelada de <dia>" ficam como decididos acima; o Gemini pode sugerir ajuste de texto na revisão.
