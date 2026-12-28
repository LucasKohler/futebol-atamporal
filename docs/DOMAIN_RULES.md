# Domain Rules — Futebol Atemporal

Regras de negócio centralizadas. Hipóteses adotadas no autopilot estão marcadas com **[H]** e são configuráveis quando fizer sentido.

## 1. Grupo

- Toda operação de negócio ocorre no contexto de um `FootballGroup`.
- Papéis: `Player`, `Admin` (via `GroupMembership`).
- **[H]** Um usuário pode pertencer a múltiplos grupos; a UI inicial assume o grupo padrão do seed.

## 1.1 Identidade

- Identificador único: celular BR normalizado (só dígitos; `55` de país é removido).
- Conta: o admin adiciona o jogador no Elenco com nome e celular. Não há cadastro aberto (`Auth:AllowSelfRegistration`, desligado por padrão). O jogador não altera o nome depois.
- Login: celular e, em seguida, senha.
- Primeiro acesso: quem nunca entrou cria a senha só com o celular, uma única vez. Não vale para admin, conta inativa nem celular provisório (DDD iniciado por zero).
- O link do WhatsApp (`/login#cel=<celular>`) só preenche o campo; não é credencial.
- O admin corrige o celular apenas de quem ainda não entrou.
- Apelido: só admin. Exibição = apelido se preenchido, senão nome cadastrado.

## 2. Partida — ciclo de vida

| Status | Significado |
|--------|-------------|
| `Draft` | Rascunho; não visível para inscrição |
| `RegistrationOpen` | Aceita entradas na lista/fila |
| `RegistrationClosed` | Sem novas inscrições; lista congelável para sorteio |
| `Drawn` | Times sorteados/confirmados |
| `InProgress` | Partida em andamento |
| `AwaitingClose` | Aguardando registro pós-jogo |
| `Completed` | Fechada; estatísticas aplicadas |
| `Cancelled` | Cancelada; inscrições inválidas |

Transições válidas são validadas no domínio (ex.: não sortear sem lista fechada ou aberta conforme política do grupo).

## 3. Inscrição

| Status | Significado |
|--------|-------------|
| `Confirmed` | Ocupa vaga |
| `Waitlisted` | Na fila; `WaitlistPosition` 1-based |
| `Withdrawn` | Desistiu voluntariamente |
| `Removed` | Removido por admin |
| `Absent` | Marcado ausente no pós-jogo |
| `Participated` | Presente após fechamento |

- Unique `(MatchId, PlayerProfileId)` ativo (não recriar duplicata; reabrir withdrawn conforme política).
- Capacidade = `Match.PlayerLimit`. Contagem de `Confirmed` ≤ limite.
- **Concorrência:** inscrição da última vaga e promoção usam transação + lock da partida (ou `UPDLOCK`/`RowVersion`).

## 4. Prioridade de mensalistas

1. Mensalista **ativo** no grupo.
2. Pagamento do mês: `Paid`, `Exempt` ou `Pending` mantêm elegibilidade; `Overdue`/`Cancelled` perdem.
3. Na inscrição, mensalistas recebem badge `Monthly` (avulsos `Casual`).
4. Capacidade: quem chega primeiro com vaga livre confirma (FIFO).
5. Na **promoção da fila**, mensalistas elegíveis sobem antes de avulsos (depois ordem da fila).

> Escala ~50 usuários: sem janela de quinta-feira automatizada — o admin controla abertura da lista.

## 5. Fila e promoção

- Fila ordenada por `WaitlistPosition` crescente.
- Ao liberar vaga (`Withdrawn`/`Removed` de um `Confirmed`): promover o primeiro elegível da fila atomicamente — **só com a promoção automática ligada** (`GroupSettings.AutoPromoteWaitlist`, padrão ligada). Desligada, a vaga fica livre e o admin promove à mão.
- Elegibilidade na promoção: membro ativo do grupo; respeitar regras de inadimplência se aplicáveis.
- Nunca exceder `PlayerLimit`.

### 5.1 Agenda de aberturas (registration-openings, 12/2026)

- O grupo guarda em `GroupSettings.RegistrationSchedule`: ativa/inativa, dia/hora da partida, local, título, limite de jogadores, dia/hora de abertura para **mensalistas** e para **avulsos** (no fuso do grupo).
- Cada abertura é a última ocorrência do seu dia/horário antes do início da partida; mensalistas abrem estritamente antes dos avulsos (`invalid_registration_windows` caso contrário).
- Com a agenda ativa e nenhuma partida em andamento ou futura, a próxima partida nasce com status `RegistrationOpen` e as janelas calculadas. A criação é idempotente: índice único (grupo + `ScheduleLocalDate`).
- A materialização acontece na leitura de `GET /api/matches/upcoming` e no verificador periódico (`RegistrationScheduleWorker`, 1 min). O mesmo verificador envia **uma vez** o aviso "Lista da pelada liberada" de cada janela (mensalistas na 1ª, demais na 2ª), marcado em `MonthlyOpenNotifiedAt`/`CasualOpenNotifiedAt`.
- **Abrir agora** (`POST /api/matches/{id}/open-now`, admin): antecipa as duas janelas para o instante atual, com motivo auditado.
- Limitação conhecida: no Cloud Run escalado a zero, o aviso pode atrasar até a próxima requisição/instância.

### 5.2 Multa por cancelamento (cancellation-fine, 12/2026)

- Configuração em `GroupSettings.CancellationFine`: ativa/inativa (padrão inativa), horário-limite sem multa no dia da partida e valor em reais (≥ 0, duas casas).
- Quem **sai por conta própria** da lista **confirmada** no **dia da partida**, a partir do horário-limite, recebe uma multa (`CancellationFine`) com vencimento às 23:59:59 do dia, no fuso do grupo. Mensalistas também.
- Não há multa ao sair da fila, em remoção pelo admin, em partida cancelada/encerrada ou com a multa desligada. Uma multa por jogador e partida.
- O detalhe da partida traz `leaveFineAmount` para o app avisar antes da confirmação de saída.
- A multa é paga por Pix como a diária (`POST /api/payments/multas/{id}/pix`) e pode ser **dispensada** pelo admin com motivo (`CancellationFineWaived` na auditoria).

## 6. Mensalista ≠ pagamento

- `Membership`: vínculo (ativo/inativo/suspenso).
- `MembershipBillingPeriod`: competência (ex. 2026-08).
- `MembershipPayment`: lançamento com status `Paid | Pending | Overdue | Exempt | Cancelled`.

## 7. Performance e sorteio

- `SkillRating` no perfil = nível usado no sorteio (ajustável por admin).
- `PlayerMatchRating` = avaliação de uma partida (não substitui automaticamente o skill sem política explícita).
- **[H]** Sorteio: embaralhamento seeded + partição em N times minimizando diferença de soma de skills (busca local / greedy com random restarts). Persistido em `TeamDraw` com `Seed`.
- Refazer gera novo seed e novo registro (ou versão); reload da página não regenera.

### 7.1 Cores de time (team-colors, 12/2026)

- O sorteio de 3 times usa **Laranja, Preto e Verde**, nessa ordem (`ThreeColorDraw.Colors`). Não existe time Vermelho.
- A cor fica em `MatchTeam.Name`; súmulas referenciam times por id. A migração `RenameRedTeamToOrange` converte o histórico "Vermelho" → "Laranja".
- Compatibilidade: `ThreeColorDraw.ColorOf` lê o nome legado "Vermelho" como "Laranja"; a API sempre responde "Laranja".
- Cor de time é dado, nunca status. Sorteios antigos sem cor (Time A/B) mantêm o nome original e estilo neutro.

## 8. Pós-jogo e estatísticas

- Fechamento único (`CloseMatch` use case) aplica presença, resultado, craque e ratings em transação.
- Rankings derivados de partidas `Completed` (consultas agregadas; materialização opcional depois).
- Aproveitamento sempre acompanhado de volume de partidas.
- **[H]** Desempate rankings: 1) métrica principal 2) nº de partidas 3) nome.

## 9. Auditoria

Operações admin sensíveis (pagamento, remoção, ajuste de sorteio, correção pós-jogo) geram `AuditEntry`.
