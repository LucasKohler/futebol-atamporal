import type { Page, Route } from "@playwright/test";
import type {
  AdminFine,
  AdminMatchFee,
  AdminNotificationSummary,
  AppNotification,
  BillingPeriod,
  Draw,
  DrawTeam,
  GatewayStatus,
  Group,
  GroupPlayer,
  LiveDay,
  LiveGame,
  LiveGoal,
  LivePlayer,
  LiveStanding,
  MatchDetail,
  MatchSummary,
  MonthlyMember,
  MyMatchDayPayment,
  MyNotifications,
  MyPayments,
  NotificationCampaign,
  Payment,
  PixCharge,
  PixReconcileResult,
  PixVerifyResult,
  PlayerFine,
  RegistrationPlayer,
  RegistrationSchedule,
  RegistrationWindows,
  RoundResult,
  RoundTeam,
  SeasonStats,
  TeamColors,
  User,
  WaitlistAuditEvent,
} from "@/lib/api";

/**
 * Simulação da API para as capturas do README e para o Stitch (e2e/stitch-review).
 *
 * Tudo roda em memória com page.route — sem banco, sem dotnet e sem Web Push. As respostas seguem os
 * contratos de `src/lib/api.ts` e os dados são realistas de propósito: as telas do README não devem
 * mostrar "E2E", e as listas têm 2–3 itens no formato real (o app quebra quando recebe `{}`).
 *
 * Estados configuráveis por `createState({ stage, live, rankingPosition })`:
 * - stage 'registration-open' (P1): lista aberta e cheia, jogador fora dela;
 * - stage 'match-day' (P2): times sorteados e partida #3 ao vivo;
 * - stage 'round-closed' (P3): dia concluído e diária pendente;
 * - stage 'overdue' (P4): diária atrasada da rodada anterior + próxima lista aberta.
 * - live 'in-progress' | 'check' | 'closed' força a súmula do dia (ao vivo, checagem, fim e melhores).
 * - rankingPosition 2 põe o jogador em 2º na artilharia do mês.
 */

export const GROUP = "22222222-2222-2222-2222-222222222222";
export const MATCH = "33333333-3333-3333-3333-333333333333";
export const ME = "p-me";
export const PAST_MATCH = "11111111-1111-1111-1111-111111111111";
/**
 * "Agora" determinístico da simulação: 04/12/2026 12:00 em America/Sao_Paulo, o mesmo instante
 * em que o relógio do navegador é congelado nas capturas. Assim a competência 2026-12, os prazos
 * das diárias e o contador do Pix não dependem do dia em que a suíte roda.
 */
export const MOCK_NOW = "2026-12-04T15:00:00.000Z";
const nowMs = () => new Date(MOCK_NOW).getTime();
let pixChargeSequence = 0;
const TIME_ZONE = "America/Sao_Paulo";
const STARTS_AT = "2026-12-10T23:00:00Z";
const PAST_STARTS_AT = "2026-12-03T23:00:00Z";

export type ReadmePlayer = { id: string; name: string; rating: number; goalkeeper: boolean };

export const PLAYERS: ReadmePlayer[] = [
  { id: ME, name: "Lucas Kohler", rating: 8.5, goalkeeper: false },
  { id: "p-1", name: "Rafael Moura", rating: 8.0, goalkeeper: false },
  { id: "p-2", name: "Vinícius Prado", rating: 8.2, goalkeeper: false },
  { id: "p-3", name: "Caio Bernardes", rating: 7.6, goalkeeper: false },
  { id: "p-4", name: "Bruno Tavares", rating: 7.9, goalkeeper: false },
  { id: "p-5", name: "Diego Nascimento", rating: 7.4, goalkeeper: false },
  { id: "p-6", name: "Felipe Andrade", rating: 8.7, goalkeeper: false },
  { id: "p-7", name: "Gustavo Lima", rating: 7.2, goalkeeper: false },
  { id: "p-8", name: "Henrique Salles", rating: 6.9, goalkeeper: false },
  { id: "p-9", name: "Igor Martins", rating: 7.8, goalkeeper: false },
  { id: "p-10", name: "João Pedro Alves", rating: 9.0, goalkeeper: false },
  { id: "p-11", name: "Marcelo Pires", rating: 6.5, goalkeeper: false },
  { id: "p-12", name: "André Duarte", rating: 8.4, goalkeeper: true },
  { id: "p-13", name: "Pedro Henrique", rating: 7.5, goalkeeper: true },
  { id: "p-14", name: "Sérgio Batista", rating: 7.8, goalkeeper: true },
];

export const WAITLIST = [
  { id: "p-15", name: "Rodrigo Campos" },
  { id: "p-16", name: "Fábio Nunes" },
];

export const AVAILABLE_TEAM_COLORS = ["Vermelho", "Verde", "Laranja", "Preto"];
export const DEFAULT_ACTIVE_TEAM_COLORS = ["Vermelho", "Verde", "Laranja"];

/** Times do sorteio 3 cores: índices em PLAYERS, na ordem do time. */
type DrawTeamSeed = { id: string; name: string; color: string; sortOrder: number; indexes: number[] };

const DRAW_TEAMS: DrawTeamSeed[] = [
  { id: "t-orange", name: "Time Laranja", color: "Laranja", sortOrder: 1, indexes: [0, 10, 5, 8, 12] },
  { id: "t-black", name: "Time Preto", color: "Preto", sortOrder: 2, indexes: [6, 3, 7, 11, 13] },
  { id: "t-green", name: "Time Verde", color: "Verde", sortOrder: 3, indexes: [2, 1, 4, 9, 14] },
];

const playerById = (id: string) => PLAYERS.find((p) => p.id === id);
const playerName = (id: string) => playerById(id)?.name ?? id;
const teamOf = (playerProfileId: string) =>
  DRAW_TEAMS.find((team) => team.indexes.some((index) => PLAYERS[index].id === playerProfileId))?.id ?? null;
const otherTeam = (teamId: string) => DRAW_TEAMS.find((team) => team.id !== teamId)?.id ?? teamId;

// ---------- Estado ----------

export type HomeStage = "registration-open" | "match-day" | "round-closed" | "overdue";
export type LiveMode = "none" | "in-progress" | "check" | "closed";

export type MockOptions = {
  /** Etapa da Home (03-P1..P4). */
  stage?: HomeStage;
  /** Súmula do dia; quando omitido, vem da etapa (dia de jogo = ao vivo, rodada fechada = fim). */
  live?: LiveMode;
  /** Posição do jogador na artilharia do mês (1 = líder). Padrão: 3. */
  rankingPosition?: number;
  /** Sessão já autenticada (o spec do README começa deslogado e loga no passo 2). */
  authenticated?: boolean;
};

export type PlayerHistory = {
  playerProfileId: string;
  displayName: string;
  skillRating: number | null;
  history: {
    matchId: string;
    title?: string;
    startsAt: string;
    location: string;
    status: string;
    rating?: number;
    penaltySaves?: number;
    playedGoalkeeper?: boolean;
  }[];
};

export type MockState = {
  authenticated: boolean;
  user: User;
  group: Group;
  match: MatchDetail;
  upcomingGone: boolean;
  fees: MyMatchDayPayment[];
  fines: PlayerFine[];
  draw: Draw | null;
  drawSequence?: number;
  notifications: MyNotifications;
  players: GroupPlayer[];
  matches: MatchSummary[];
  payments: Payment[];
  members: MonthlyMember[];
  matchFees: AdminMatchFee[];
  adminFines: AdminFine[];
  pixCharges: PixCharge[];
  settings: GatewayStatus;
  teamColors: TeamColors;
  schedule: RegistrationSchedule;
  campaignSummary: AdminNotificationSummary;
  campaigns: NotificationCampaign[];
  live: LiveDay | null;
  round: RoundResult | null;
  season: SeasonStats;
  history: PlayerHistory;
  waitlistAudit: WaitlistAuditEvent[];
};

export type State = MockState;

function defaultWindows(): RegistrationWindows {
  return {
    isConfigured: false,
    monthlyOpensAt: null,
    casualOpensAt: null,
    serverNowUtc: new Date().toISOString(),
    myEligibility: "Casual",
    isAdminEarlyBypass: false,
    canJoinNow: true,
    myOpensAt: null,
    reasonCode: null,
  };
}

function notificationItems(now: number): AppNotification[] {
  return [
    {
      id: "n1",
      groupId: GROUP,
      category: "MatchOpen",
      title: "Lista de quinta aberta",
      body: "As inscrições para a Pelada de Quinta já estão abertas. Garanta sua vaga.",
      actionUrl: "/partida",
      matchId: MATCH,
      createdAt: new Date(now - 2 * 60 * 60_000).toISOString(),
      readAt: null,
    },
    {
      id: "n2",
      groupId: GROUP,
      category: "WaitlistPromoted",
      title: "Vaga liberada na pelada",
      body: "Você saiu da fila e está confirmado na Pelada de Quinta.",
      actionUrl: "/partida",
      matchId: MATCH,
      createdAt: new Date(now - 26 * 60 * 60_000).toISOString(),
      readAt: null,
    },
    {
      id: "n3",
      groupId: GROUP,
      category: "DrawPublished",
      title: "Times do sorteio publicados",
      body: "Laranja, Preto e Verde estão definidos. Veja o seu time.",
      actionUrl: "/partida",
      matchId: MATCH,
      createdAt: new Date(now - 2 * 24 * 60 * 60_000).toISOString(),
      readAt: new Date(now - 47 * 60 * 60_000).toISOString(),
    },
    {
      id: "n4",
      groupId: GROUP,
      category: "MatchCompleted",
      title: "Pelada de quinta encerrada",
      body: "A súmula foi fechada. Confira sua nota e a diária.",
      actionUrl: "/pagamentos",
      matchId: "match-anterior",
      createdAt: new Date(now - 6 * 24 * 60 * 60_000).toISOString(),
      readAt: new Date(now - 6 * 24 * 60 * 60_000).toISOString(),
    },
  ];
}

export function createState(options: MockOptions = {}): MockState {
  const stage = options.stage ?? "registration-open";
  const mode: LiveMode =
    options.live ?? (stage === "match-day" ? "in-progress" : stage === "round-closed" ? "closed" : "none");
  const now = nowMs();
  const startsAt = stage === "registration-open" || stage === "overdue" ? STARTS_AT : PAST_STARTS_AT;
  const status = mode === "in-progress" ? "InProgress" : mode === "check" ? "AwaitingClose" : mode === "closed" ? "Completed" : "RegistrationOpen";
  const myStatus = mode === "in-progress" || mode === "check" ? "Confirmed" : mode === "closed" ? "Participated" : null;

  const confirmed: RegistrationPlayer[] = PLAYERS.map((player, i) => ({
    registrationId: `r-${i}`,
    playerProfileId: player.id,
    displayName: player.name,
    status: "Confirmed",
    priorityClass: i < 10 ? "Monthly" : "Casual",
    skillRating: null,
    enteredAt: new Date(Date.UTC(2026, 11, 3, 12, i)).toISOString(),
  }));

  const match: MatchDetail = {
    match: {
      id: MATCH,
      groupId: GROUP,
      title: "Pelada de Quinta",
      startsAt,
      location: "Arena Pombal",
      playerLimit: 15,
      status,
      notes: null,
      confirmedCount: confirmed.length,
      waitlistCount: WAITLIST.length,
      spotsRemaining: Math.max(0, 15 - confirmed.length),
    },
    myStatus,
    myWaitlistPosition: null,
    confirmed,
    waitlist: WAITLIST.map((player, i) => ({
      registrationId: `rw-${i}`,
      playerProfileId: player.id,
      displayName: player.name,
      status: "Waitlisted",
      priorityClass: "Casual",
      waitlistPosition: i + 1,
      skillRating: null,
      enteredAt: i === 0 ? "2026-12-04T15:08:00Z" : "2026-12-04T15:14:00Z",
    })),
    version: 1,
    groupTimeZoneId: TIME_ZONE,
    registrationWindows: defaultWindows(),
    leaveFineAmount: mode === "none" ? null : 15,
  };

  const fees: MyMatchDayPayment[] = [];
  if (stage === "round-closed") {
    fees.push({
      matchFeeId: "fee-readme",
      matchId: MATCH,
      matchTitle: "Pelada de Quinta",
      startsAt: PAST_STARTS_AT,
      location: "Arena Pombal",
      amount: 25,
      status: "Pending",
      paymentSource: "None",
      paidAt: null,
      activePix: null,
      dueAt: "2026-12-05T02:59:59Z",
    });
  }
  if (stage === "overdue") {
    fees.push({
      matchFeeId: "fee-1",
      matchId: PAST_MATCH,
      matchTitle: "Pelada de Quinta",
      startsAt: PAST_STARTS_AT,
      location: "Arena Pombal",
      amount: 25,
      status: "Overdue",
      paymentSource: "None",
      paidAt: null,
      activePix: null,
      dueAt: "2026-12-04T02:59:59Z",
    });
  }

  const pastMatch = (id: string, startsAtIso: string): MatchSummary => ({
    id,
    groupId: GROUP,
    title: "Pelada de Quinta",
    startsAt: startsAtIso,
    location: "Arena Pombal",
    playerLimit: 15,
    status: "Completed",
    notes: null,
    confirmedCount: 14,
    waitlistCount: 0,
    spotsRemaining: 1,
  });

  return {
    authenticated: options.authenticated ?? false,
    user: {
      id: "u-me",
      phone: "11987654321",
      registeredName: "Lucas Kohler",
      nickname: "Lucas 7",
      displayName: "Lucas 7",
      playerProfileId: ME,
      memberships: [{ groupId: GROUP, groupName: "Pelada de Quinta", groupSlug: "pelada-de-quinta", role: "Player", status: "Active" }],
    },
    group: { id: GROUP, name: "Pelada de Quinta", slug: "pelada-de-quinta", timeZoneId: TIME_ZONE, role: "Player" },
    match,
    upcomingGone: false,
    fees,
    fines: [],
    draw: mode === "none" ? null : buildDraw(),
    drawSequence: 0,
    notifications: {
      unreadCount: 2,
      items: notificationItems(now),
      nextCursor: null,
      push: { mode: "Simulator", keyId: "readme-key" },
      devices: [],
    },
    players: groupPlayers(),
    matches: [match.match, pastMatch(PAST_MATCH, PAST_STARTS_AT), pastMatch("match-2026-11-26", "2026-11-26T23:00:00Z")],
    payments: monthPayments(),
    members: buildMembers(),
    matchFees: buildAdminMatchFees(),
    adminFines: buildAdminFines(),
    pixCharges: buildPixCharges(),
    settings: gateway(),
    teamColors: { availableColors: [...AVAILABLE_TEAM_COLORS], activeColors: [...DEFAULT_ACTIVE_TEAM_COLORS] },
    schedule: buildSchedule(),
    campaignSummary: buildCampaignSummary(now),
    campaigns: buildCampaigns(now),
    live: mode === "none" ? null : buildLiveDay(mode === "closed" ? "closed" : mode),
    round: mode === "closed" ? buildRoundResult() : null,
    season: buildSeason(options.rankingPosition ?? 3),
    history: buildHistory(),
    waitlistAudit: buildWaitlistAudit(now),
  };
}

// ---------- Sorteio e participantes ----------

function buildTeam(team: (typeof DRAW_TEAMS)[number], overrides?: { name?: string; color?: string | null }): DrawTeam {
  const goalkeeperIndex = team.indexes.find((i) => PLAYERS[i].goalkeeper);
  const goalkeeper = goalkeeperIndex === undefined ? null : PLAYERS[goalkeeperIndex];
  const line = team.indexes.filter((i) => !PLAYERS[i].goalkeeper).map((i) => PLAYERS[i]);
  const lineSum = line.reduce((sum, player) => sum + player.rating, 0);
  return {
    id: team.id,
    name: overrides?.name ?? team.name,
    color: overrides && overrides.color !== undefined ? overrides.color : team.color,
    sortOrder: team.sortOrder,
    lineCount: line.length,
    lineSum,
    lineAverage: line.length ? lineSum / line.length : null,
    goalkeeperName: goalkeeper?.name ?? null,
    goalkeeperRating: goalkeeper?.rating ?? null,
    members: team.indexes.map((i) => ({
      playerProfileId: PLAYERS[i].id,
      displayName: PLAYERS[i].name,
      role: PLAYERS[i].goalkeeper ? "Goalkeeper" : "Line",
      skillRating: PLAYERS[i].goalkeeper ? null : PLAYERS[i].rating,
      goalkeeperRating: PLAYERS[i].goalkeeper ? PLAYERS[i].rating : null,
    })),
    totalSkill: team.indexes.reduce((sum, i) => sum + PLAYERS[i].rating, 0),
  };
}

/**
 * `buildDraw()` mantém o quadro legado das capturas (Time Laranja/Preto/Verde) e o
 * `{ namedTeams: true }` segue o contrato novo do sorteio: Time 1/2/3 sem cor até a atribuição.
 */
export function buildDraw(options: { namedTeams?: boolean } = {}): Draw {
  return {
    id: options.namedTeams ? "draw-3cores" : "draw-readme",
    matchId: MATCH,
    seed: "atemporal-2026-12",
    status: "Confirmed",
    teamCount: 3,
    algorithmVersion: "snake-3c-v1",
    isLegacy: false,
    createdAt: new Date(nowMs() - 3 * 60 * 60_000).toISOString(),
    confirmedAt: new Date(nowMs() - 2 * 60 * 60_000).toISOString(),
    strengthDelta: 0.48,
    lineAverageSpread: 0.48,
    lineSumSpread: 1.9,
    lineCountSpread: 0,
    totalCountSpread: 0,
    goalkeepersAssigned: 3,
    goalkeeperSpread: 0.9,
    warnings: [],
    blockers: [],
    rosterChanged: false,
    rosterChanges: [],
    canConfirm: true,
    isLocked: false,
    teams: DRAW_TEAMS.map((team, index) =>
      options.namedTeams
        ? buildTeam(team, { name: `Time ${index + 1}`, color: null })
        : buildTeam(team),
    ),
  };
}

export function groupPlayers(): GroupPlayer[] {
  return PLAYERS.map((player, i) => ({
    playerProfileId: player.id,
    registeredName: player.name,
    nickname: null,
    displayName: player.name,
    phone: `1199999${String(1000 + i)}`,
    isMonthlyMember: i < 10,
    lineRating: player.rating,
    canPlayGoalkeeper: player.goalkeeper,
    goalkeeperRating: player.goalkeeper ? player.rating : null,
  }));
}

// ---------- Financeiro ----------

export function gateway(): GatewayStatus {
  return {
    isConfigured: true,
    isSimulated: true,
    mode: "Simulator",
    webhookSecretConfigured: true,
    defaultMonthlyFee: 150,
    defaultMatchDayFee: 25,
    pixExpirationMinutes: 60,
    webhookPath: "",
  };
}

/** Diária avulsa no formato do contrato (`MyMatchDayPayment`), em reais como a API devolve. */
export function chargedFee(overdue: boolean, startsAt: string, dueAt: string, title: string, id: string): MyMatchDayPayment {
  return {
    matchFeeId: id,
    matchId: `match-${id}`,
    matchTitle: title,
    startsAt,
    location: "Arena Pombal",
    amount: 25,
    status: overdue ? "Overdue" : "Pending",
    paymentSource: "None",
    paidAt: null,
    activePix: null,
    dueAt,
  };
}

export function monthPayments(): Payment[] {
  return PLAYERS.slice(0, 12).map((player, i) => ({
    id: `pay-${i}`,
    monthlyMembershipId: `membership-${i}`,
    playerName: player.name,
    billingPeriodId: "period-2026-12",
    periodLabel: "2026-12",
    amount: 150,
    status: i < 8 ? "Paid" : i === 10 ? "Overdue" : "Pending",
    paidAt: i < 8 ? "2026-12-02T15:10:00Z" : null,
    notes: null,
  }));
}

export function buildMembers(): MonthlyMember[] {
  return PLAYERS.slice(0, 12).map((player, i) => ({
    id: `membership-${i}`,
    playerProfileId: player.id,
    displayName: player.name,
    status: i < 10 ? "Active" : "Inactive",
    startedAt: `2026-${String((i % 11) + 1).padStart(2, "0")}-08T12:00:00Z`,
  }));
}

export function buildAdminMatchFees(): AdminMatchFee[] {
  const dueAt = "2026-12-04T02:59:59Z";
  return [
    {
      matchFeeId: "fee-10",
      matchId: MATCH,
      playerProfileId: "p-10",
      playerName: "João Pedro Alves",
      priorityClass: "Casual",
      amount: 25,
      status: "Paid",
      paymentSource: "Pix",
      paidAt: "2026-12-04T00:20:00Z",
      notes: null,
      latestPix: {
        id: "pix-daily-10",
        mpPaymentId: "mp-44556677",
        status: "Approved",
        amount: 25,
        expiresAt: "2026-12-04T03:00:00Z",
        createdAt: "2026-12-03T03:00:00Z",
        approvedAt: "2026-12-04T00:20:00Z",
        isSimulated: true,
      },
      dueAt,
    },
    {
      matchFeeId: "fee-11",
      matchId: MATCH,
      playerProfileId: "p-11",
      playerName: "Marcelo Pires",
      priorityClass: "Casual",
      amount: 25,
      status: "Pending",
      paymentSource: "None",
      paidAt: null,
      notes: null,
      latestPix: null,
      dueAt,
    },
    {
      matchFeeId: "fee-14",
      matchId: MATCH,
      playerProfileId: "p-14",
      playerName: "Sérgio Batista",
      priorityClass: "Casual",
      amount: 25,
      status: "Overdue",
      paymentSource: "None",
      paidAt: null,
      notes: null,
      latestPix: null,
      dueAt,
    },
  ];
}

export function buildAdminFines(): AdminFine[] {
  return [
    {
      fineId: "fine-5",
      matchId: MATCH,
      playerProfileId: "p-5",
      playerName: "Diego Nascimento",
      amount: 15,
      status: "Pending",
      dueAt: "2026-12-04T02:59:59Z",
      paidAt: null,
      waiverReason: null,
      latestPix: null,
    },
    {
      fineId: "fine-9",
      matchId: MATCH,
      playerProfileId: "p-9",
      playerName: "Igor Martins",
      amount: 15,
      status: "Paid",
      dueAt: "2026-12-04T02:59:59Z",
      paidAt: "2026-12-04T01:05:00Z",
      waiverReason: null,
      latestPix: {
        id: "pix-fine-9",
        mpPaymentId: "mp-77889900",
        status: "Approved",
        amount: 15,
        expiresAt: "2026-12-04T03:00:00Z",
        createdAt: "2026-12-03T03:00:00Z",
        approvedAt: "2026-12-04T01:05:00Z",
        isSimulated: true,
      },
    },
  ];
}

export function buildPixCharges(): PixCharge[] {
  const now = nowMs();
  const base = {
    groupId: GROUP,
    qrCode: null,
    qrCodeBase64: null,
    membershipPaymentId: null,
    matchFeePaymentId: null,
    matchId: null,
    reused: false,
  };
  return [
    {
      ...base,
      id: "pix-membership-6",
      playerProfileId: "p-6",
      playerName: "Felipe Andrade",
      kind: "Membership",
      membershipPaymentId: "pay-6",
      amount: 150,
      description: "Mensalidade 2026-12",
      mpPaymentId: "mp-100200300",
      expiresAt: "2026-12-02T16:00:00Z",
      status: "Approved",
      obligationStatus: "Paid",
      isSimulated: true,
      createdAt: "2026-12-02T15:00:00Z",
      approvedAt: "2026-12-02T15:10:00Z",
    },
    {
      ...base,
      id: "pix-daily-11",
      playerProfileId: "p-11",
      playerName: "Marcelo Pires",
      kind: "MatchDay",
      matchFeePaymentId: "fee-11",
      matchId: MATCH,
      amount: 25,
      description: "Diária · Pelada de Quinta",
      mpPaymentId: null,
      expiresAt: new Date(now + 50 * 60_000).toISOString(),
      status: "Pending",
      obligationStatus: "Pending",
      isSimulated: true,
      createdAt: new Date(now - 10 * 60_000).toISOString(),
      approvedAt: null,
    },
    {
      ...base,
      id: "pix-daily-14",
      playerProfileId: "p-14",
      playerName: "Sérgio Batista",
      kind: "MatchDay",
      matchFeePaymentId: "fee-14",
      matchId: MATCH,
      amount: 25,
      description: "Diária · Pelada de Quinta",
      mpPaymentId: null,
      expiresAt: "2026-12-04T03:00:00Z",
      status: "Expired",
      obligationStatus: "Overdue",
      isSimulated: true,
      createdAt: "2026-12-03T03:00:00Z",
      approvedAt: null,
    },
  ];
}

function pixKpis(charges: PixCharge[]) {
  const pending = charges.filter((c) => c.status === "Pending");
  const approved = charges.filter((c) => c.status === "Approved");
  return {
    pendingCount: pending.length,
    approvedCount: approved.length,
    expiredCount: charges.filter((c) => c.status === "Expired").length,
    cancelledCount: charges.filter((c) => c.status === "Cancelled").length,
    activeCount: pending.length,
    paidByPixCount: approved.length,
    paidManualCount: 0,
    exemptCount: 0,
    receivedPix: approved.reduce((sum, c) => sum + c.amount, 0),
    receivedManual: 0,
    pendingAmount: pending.reduce((sum, c) => sum + c.amount, 0),
  };
}

function chargeDescription(kind: string, playerNameValue: string, amount: number, obligationId: string | null = null): PixCharge {
  const now = nowMs();
  return {
    id: `pix-${kind.toLowerCase()}-${now}-${++pixChargeSequence}`,
    groupId: GROUP,
    playerProfileId: kind === "Membership" ? "p-6" : "p-11",
    playerName: playerNameValue,
    kind,
    membershipPaymentId: kind === "Membership" ? obligationId : null,
    matchFeePaymentId: kind === "MatchDay" ? obligationId : null,
    matchId: kind === "MatchDay" ? MATCH : null,
    amount,
    description: kind === "Membership" ? "Mensalidade 2026-12" : "Diária · Pelada de Quinta",
    mpPaymentId: null,
    qrCode:
      "00020126580014br.gov.bcb.pix0136a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d5204000053039865802BR5913Pelada Quinta6009Sao Paulo62070503***6304ABCD",
    qrCodeBase64: null,
    expiresAt: new Date(now + 60 * 60_000).toISOString(),
    status: "Pending",
    obligationStatus: "Pending",
    isSimulated: true,
    reused: false,
    createdAt: new Date(now).toISOString(),
    approvedAt: null,
  };
}

/**
 * Guarda a cobrança criada no estado para o GET do polling, a verificação e o cancelamento usarem
 * o mesmo objeto (a API real persiste antes de devolver). Como ela, reaproveita uma cobrança
 * pendente da mesma obrigação em vez de duplicar o Pix.
 */
function rememberPixCharge(s: MockState, charge: PixCharge): PixCharge {
  const sameObligation = (item: PixCharge) =>
    (charge.membershipPaymentId !== null && item.membershipPaymentId === charge.membershipPaymentId) ||
    (charge.matchFeePaymentId !== null && item.matchFeePaymentId === charge.matchFeePaymentId);
  const pending = s.pixCharges.find((item) => item.status === "Pending" && sameObligation(item));
  if (pending) return pending;
  s.pixCharges = [charge, ...s.pixCharges];
  return charge;
}

// ---------- Notificações do admin ----------

function buildCampaignSummary(now: number): AdminNotificationSummary {
  return {
    membersActive: 15,
    membersWithPush: 6,
    activeDevices: 7,
    sentLast30d: 4,
    pushMode: "Simulator",
    lastCampaignAt: new Date(now - 2 * 24 * 60 * 60_000).toISOString(),
  };
}

export function buildCampaigns(now: number): NotificationCampaign[] {
  return [
    {
      id: "campaign-1",
      source: "Automatic",
      category: "MatchOpen",
      audience: "AllMembers",
      title: "Lista de quinta aberta",
      actionUrl: "/partida",
      createdAt: new Date(now - 2 * 24 * 60 * 60_000).toISOString(),
      createdByName: null,
      recipientCount: 15,
      pushDeviceCount: 6,
      pushSentCount: 6,
      pushFailedCount: 0,
    },
    {
      id: "campaign-2",
      source: "AdminQuick",
      category: "PaymentReminder",
      audience: "PaymentPending",
      title: "Lembrete de pagamento",
      actionUrl: "/pagamentos",
      createdAt: new Date(now - 3 * 24 * 60 * 60_000).toISOString(),
      createdByName: "Lucas 7",
      recipientCount: 4,
      pushDeviceCount: 3,
      pushSentCount: 3,
      pushFailedCount: 0,
    },
    {
      id: "campaign-3",
      source: "AdminBroadcast",
      category: "AdminBroadcast",
      audience: "AllMembers",
      title: "Jogo confirmado mesmo com chuva",
      actionUrl: "/partida",
      createdAt: new Date(now - 5 * 24 * 60 * 60_000).toISOString(),
      createdByName: "Lucas 7",
      recipientCount: 15,
      pushDeviceCount: 7,
      pushSentCount: 6,
      pushFailedCount: 1,
    },
  ];
}

// ---------- Agenda de aberturas ----------

export function buildSchedule(): RegistrationSchedule {
  return {
    enabled: true,
    matchDay: 4,
    matchTime: "20:00",
    location: "Arena Pombal",
    title: "Pelada de Quinta",
    playerLimit: 15,
    monthlyOpenDay: 1,
    monthlyOpenTime: "09:00",
    casualOpenDay: 2,
    casualOpenTime: "09:00",
    autoPromoteWaitlist: true,
    cancellationFineEnabled: true,
    cancellationFineDeadline: "17:00",
    cancellationFineAmount: 15,
    groupTimeZoneId: TIME_ZONE,
    nextStartsAt: STARTS_AT,
    nextMonthlyOpensAt: "2026-12-07T12:00:00Z",
    nextCasualOpensAt: "2026-12-08T12:00:00Z",
  };
}

// ---------- Rankings e histórico ----------

function withRankingPosition(scorers: SeasonStats["monthScorers"], position: number): SeasonStats["monthScorers"] {
  const list = scorers.map((scorer) => ({ ...scorer }));
  const meIndex = list.findIndex((scorer) => scorer.playerProfileId === ME);
  if (meIndex < 0) return list;
  const target = Math.max(0, Math.min(list.length - 1, position - 1));
  if (meIndex !== target) {
    const [me] = list.splice(meIndex, 1);
    list.splice(target, 0, me);
  }
  return list.map((scorer, index) => ({ ...scorer, position: index + 1, isLeader: index === 0 }));
}

export function buildSeason(rankingPosition = 3): SeasonStats {
  return {
    year: 2026,
    month: 12,
    timeZoneId: TIME_ZONE,
    monthScorers: withRankingPosition(
      [
        { playerProfileId: "p-10", displayName: "João Pedro Alves", goals: 6, position: 1, isLeader: true },
        { playerProfileId: "p-6", displayName: "Felipe Andrade", goals: 5, position: 2, isLeader: false },
        { playerProfileId: ME, displayName: "Lucas Kohler", goals: 3, position: 3, isLeader: false },
        { playerProfileId: "p-1", displayName: "Rafael Moura", goals: 2, position: 4, isLeader: false },
      ],
      rankingPosition,
    ),
    yearScorers: withRankingPosition(
      [
        { playerProfileId: "p-10", displayName: "João Pedro Alves", goals: 18, position: 1, isLeader: true },
        { playerProfileId: "p-6", displayName: "Felipe Andrade", goals: 14, position: 2, isLeader: false },
        { playerProfileId: ME, displayName: "Lucas Kohler", goals: 9, position: 3, isLeader: false },
      ],
      rankingPosition,
    ),
    colors: [
      { color: "Vermelho", roundsWon: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 },
      { color: "Verde", roundsWon: 0, wins: 1, draws: 0, losses: 4, goalsFor: 4, goalsAgainst: 9 },
      { color: "Laranja", roundsWon: 2, wins: 4, draws: 1, losses: 1, goalsFor: 9, goalsAgainst: 5 },
      { color: "Preto", roundsWon: 1, wins: 3, draws: 1, losses: 2, goalsFor: 7, goalsAgainst: 6 },
    ],
    players: [
      { playerProfileId: "p-10", displayName: "João Pedro Alves", roundsPlayed: 3, roundsWon: 2, gamesWon: 4, goals: 6, ownGoals: 0, bestPlayer: 2, bestGoalkeeper: 0 },
      { playerProfileId: "p-6", displayName: "Felipe Andrade", roundsPlayed: 3, roundsWon: 1, gamesWon: 3, goals: 5, ownGoals: 0, bestPlayer: 1, bestGoalkeeper: 0 },
      { playerProfileId: ME, displayName: "Lucas Kohler", roundsPlayed: 3, roundsWon: 1, gamesWon: 2, goals: 3, ownGoals: 0, bestPlayer: 0, bestGoalkeeper: 0 },
      { playerProfileId: "p-1", displayName: "Rafael Moura", roundsPlayed: 3, roundsWon: 1, gamesWon: 2, goals: 2, ownGoals: 0, bestPlayer: 0, bestGoalkeeper: 0 },
      { playerProfileId: "p-2", displayName: "Vinícius Prado", roundsPlayed: 3, roundsWon: 0, gamesWon: 1, goals: 1, ownGoals: 0, bestPlayer: 0, bestGoalkeeper: 0 },
      { playerProfileId: "p-12", displayName: "André Duarte", roundsPlayed: 3, roundsWon: 2, gamesWon: 4, goals: 0, ownGoals: 0, bestPlayer: 0, bestGoalkeeper: 3 },
    ],
    rounds: [
      { matchId: "old-1", title: "Pelada de Quinta", localDate: "2026-12-03", isLegacy: false, winnerColors: ["Laranja"], games: [] },
      { matchId: "old-2", title: "Pelada de Quinta", localDate: "2026-11-26", isLegacy: false, winnerColors: ["Preto"], games: [] },
      { matchId: "old-3", title: "Pelada de Quinta", localDate: "2026-11-19", isLegacy: false, winnerColors: ["Laranja"], games: [] },
    ],
  };
}

export function buildHistory(): PlayerHistory {
  return {
    playerProfileId: ME,
    displayName: "Lucas Kohler",
    skillRating: null,
    history: [
      { matchId: "old-1", title: "Pelada de Quinta", startsAt: "2026-12-03T23:00:00Z", location: "Arena Pombal", status: "Participated", rating: 8.4, playedGoalkeeper: false },
      { matchId: "old-2", title: "Pelada de Quinta", startsAt: "2026-11-26T23:00:00Z", location: "Arena Pombal", status: "Participated", rating: 7.8, playedGoalkeeper: false },
      { matchId: "old-3", title: "Pelada de Quinta", startsAt: "2026-11-19T23:00:00Z", location: "Arena Pombal", status: "Participated", rating: 8.1, playedGoalkeeper: true, penaltySaves: 2 },
    ],
  };
}

function buildWaitlistAudit(now: number): WaitlistAuditEvent[] {
  const empty = { monthlyRegistrationOpensAt: null, casualRegistrationOpensAt: null, confirmed: [], waitlist: [] };
  return [
    {
      id: "audit-2",
      actorUserId: "u-me",
      createdAt: new Date(now - 26 * 60 * 60_000).toISOString(),
      action: "Promote",
      reason: "Vaga liberada pelo admin na lista da partida.",
      version: 3,
      before: { ...empty, confirmed: ["p-1"], waitlist: [{ playerProfileId: "p-15", waitlistPosition: 1 }] },
      after: { ...empty, confirmed: ["p-1", "p-15"], waitlist: [] },
    },
    {
      id: "audit-1",
      actorUserId: "u-me",
      createdAt: new Date(now - 3 * 24 * 60 * 60_000).toISOString(),
      action: "Open",
      reason: "Abertura manual da lista.",
      version: 1,
      before: empty,
      after: { ...empty, waitlist: [] },
    },
  ];
}

// ---------- Súmula do dia (partidas ao vivo) ----------

type GameSeed = {
  id: string;
  home: string;
  away: string;
  goals: { player: string; ownGoal?: boolean }[];
  penaltyWinner?: string;
  saves?: { player: string; count: number }[];
};

const GAME_SEEDS: GameSeed[] = [
  {
    id: "g-1",
    home: "t-orange",
    away: "t-black",
    goals: [{ player: "p-10" }, { player: "p-6" }, { player: "p-me" }, { player: "p-3" }, { player: "p-10" }],
  },
  {
    id: "g-2",
    home: "t-black",
    away: "t-green",
    goals: [{ player: "p-6" }, { player: "p-7" }],
  },
  {
    id: "g-3",
    home: "t-orange",
    away: "t-green",
    goals: [{ player: "p-me" }, { player: "p-2" }],
    penaltyWinner: "t-orange",
    saves: [
      { player: "p-12", count: 2 },
      { player: "p-14", count: 1 },
    ],
  },
];

const dayTeams = () => DRAW_TEAMS.map((team) => ({ id: team.id, name: `Time ${team.color}`, color: team.color }));

function scoreFromGoals(goals: LiveGoal[], homeTeamId: string, awayTeamId: string) {
  let home = 0;
  let away = 0;
  for (const goal of goals) {
    if (goal.teamCreditedId === homeTeamId) home++;
    else if (goal.teamCreditedId === awayTeamId) away++;
  }
  return { home, away };
}

function refreshDay(day: LiveDay): LiveDay {
  for (const game of day.games) {
    const { home, away } = scoreFromGoals(game.goals, game.homeTeamId, game.awayTeamId);
    game.homeScore = home;
    game.awayScore = away;
    if (game.status === "Finished") {
      game.decidedByPenalties = home === away && Boolean(game.penaltyWinnerTeamId);
      game.winnerTeamId = home > away ? game.homeTeamId : away > home ? game.awayTeamId : game.penaltyWinnerTeamId;
    } else {
      game.decidedByPenalties = false;
      game.winnerTeamId = null;
    }
  }
  day.standings = computeStandings(day.teams, day.games);
  day.players = computeLivePlayers(day.players, day.games);
  return day;
}

function computeStandings(teams: LiveDay["teams"], games: LiveGame[]): LiveStanding[] {
  const rows = teams.map((team) => ({
    teamId: team.id,
    played: 0,
    wins: 0,
    winsRegular: 0,
    winsPenalties: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    isDayLeader: false,
  }));
  const row = (id: string) => rows.find((r) => r.teamId === id)!;
  for (const game of games.filter((g) => g.status === "Finished")) {
    const home = row(game.homeTeamId);
    const away = row(game.awayTeamId);
    home.played++;
    away.played++;
    home.goalsFor += game.homeScore;
    home.goalsAgainst += game.awayScore;
    away.goalsFor += game.awayScore;
    away.goalsAgainst += game.homeScore;
    if (game.homeScore > game.awayScore) {
      home.wins++;
      home.winsRegular++;
      away.losses++;
    } else if (game.homeScore < game.awayScore) {
      away.wins++;
      away.winsRegular++;
      home.losses++;
    } else if (game.penaltyWinnerTeamId === game.homeTeamId) {
      home.wins++;
      home.winsPenalties++;
      away.losses++;
    } else if (game.penaltyWinnerTeamId === game.awayTeamId) {
      away.wins++;
      away.winsPenalties++;
      home.losses++;
    }
  }
  const best = [...rows].sort(
    (a, b) =>
      b.wins - a.wins ||
      b.winsRegular - a.winsRegular ||
      b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) ||
      b.goalsFor - a.goalsFor,
  )[0];
  for (const r of rows) {
    r.isDayLeader =
      r.played > 0 &&
      r.wins === best.wins &&
      r.winsRegular === best.winsRegular &&
      r.goalsFor - r.goalsAgainst === best.goalsFor - best.goalsAgainst &&
      r.goalsFor === best.goalsFor;
  }
  return rows;
}

function computeLivePlayers(players: LivePlayer[], games: LiveGame[]): LivePlayer[] {
  return players.map((player) => {
    const teamGames = games.filter((game) => game.homeTeamId === player.teamId || game.awayTeamId === player.teamId);
    let goals = 0;
    let ownGoals = 0;
    let gamesWon = 0;
    let gamesWonOnPenalties = 0;
    let conceded = 0;
    for (const game of teamGames) {
      for (const goal of game.goals) {
        if (goal.playerProfileId !== player.playerProfileId) continue;
        if (goal.ownGoal) ownGoals++;
        else goals++;
      }
      const isHome = game.homeTeamId === player.teamId;
      conceded += isHome ? game.awayScore : game.homeScore;
      if (game.status === "Finished" && game.winnerTeamId === player.teamId) {
        gamesWon++;
        if (game.decidedByPenalties) gamesWonOnPenalties++;
      }
    }
    const penaltySaves = games.reduce(
      (sum, game) => sum + game.penaltySaves.filter((save) => save.goalkeeperProfileId === player.playerProfileId).reduce((s, save) => s + save.count, 0),
      0,
    );
    return {
      ...player,
      goals,
      ownGoals,
      gamesWon,
      gamesWonOnPenalties,
      penaltySaves,
      teamGoalsConceded: player.playedGoalkeeper ? conceded : null,
    };
  });
}

function buildLiveGame(seed: GameSeed, order: number, mode: Exclude<LiveMode, "none">): LiveGame {
  const finished = seed.id !== "g-3" || mode !== "in-progress";
  const goals: LiveGoal[] = seed.goals.map((goal, index) => {
    const team = teamOf(goal.player) ?? seed.home;
    return {
      id: `${seed.id}-goal-${index + 1}`,
      playerProfileId: goal.player,
      displayName: playerName(goal.player),
      ownGoal: Boolean(goal.ownGoal),
      teamCreditedId: goal.ownGoal ? otherTeam(team) : team,
    };
  });
  const { home, away } = scoreFromGoals(goals, seed.home, seed.away);
  const decidedByPenalties = finished && home === away && Boolean(seed.penaltyWinner);
  return {
    id: seed.id,
    order,
    status: finished ? "Finished" : "InProgress",
    homeTeamId: seed.home,
    awayTeamId: seed.away,
    homeScore: home,
    awayScore: away,
    decidedByPenalties,
    goals,
    penaltyWinnerTeamId: decidedByPenalties ? seed.penaltyWinner ?? null : null,
    winnerTeamId: finished ? (home > away ? seed.home : away > home ? seed.away : seed.penaltyWinner ?? null) : null,
    penaltySaves: finished
      ? (seed.saves ?? []).map((save) => ({ goalkeeperProfileId: save.player, displayName: playerName(save.player), count: save.count }))
      : [],
  };
}

export function buildLiveDay(mode: Exclude<LiveMode, "none">): LiveDay {
  const games = GAME_SEEDS.map((seed, index) => buildLiveGame(seed, index + 1, mode));
  const players: LivePlayer[] = DRAW_TEAMS.flatMap((team) =>
    team.indexes.map((index) => {
      const player = PLAYERS[index];
      return {
        playerProfileId: player.id,
        displayName: player.name,
        teamId: team.id,
        present: true,
        playedGoalkeeper: player.goalkeeper,
        goals: 0,
        ownGoals: 0,
        gamesWon: 0,
        gamesWonOnPenalties: 0,
        penaltySaves: 0,
        teamGoalsConceded: null,
        soleGoalkeeperForTeam: player.goalkeeper,
        photoUrl: null,
      };
    }),
  );
  const day: LiveDay = {
    matchId: MATCH,
    localDate: STARTS_AT.slice(0, 10),
    matchStatus: mode === "in-progress" ? "InProgress" : mode === "check" ? "AwaitingClose" : "Completed",
    version: 3,
    teams: dayTeams(),
    games,
    standings: [],
    players,
    suggestedNext: null,
  };
  return refreshDay(day);
}

/** Fechamento do dia (súmula v2) consistente com os três jogos da simulação. */
export function buildRoundResult(): RoundResult {
  const day = buildLiveDay("closed");
  const colorOf = (teamId: string) => day.teams.find((team) => team.id === teamId)?.name.replace("Time ", "") ?? teamId;
  const teams: RoundTeam[] = day.standings.map((standing) => {
    const team = day.teams.find((t) => t.id === standing.teamId)!;
    return {
      teamId: team.id,
      name: team.name,
      color: colorOf(team.id),
      played: standing.played,
      wins: standing.wins,
      draws: 0,
      losses: standing.losses,
      goalsFor: standing.goalsFor,
      goalsAgainst: standing.goalsAgainst,
      points: standing.wins,
      isRoundWinner: standing.isDayLeader,
      winsRegular: standing.winsRegular,
      winsPenalties: standing.winsPenalties,
    };
  });
  const games = day.games.map((game) => ({
    order: game.order,
    homeTeamId: game.homeTeamId,
    awayTeamId: game.awayTeamId,
    homeScore: game.homeScore,
    awayScore: game.awayScore,
    outcome:
      game.homeScore > game.awayScore
        ? "HomeWin"
        : game.homeScore < game.awayScore
          ? "AwayWin"
          : game.penaltyWinnerTeamId === game.homeTeamId
            ? "HomePenaltyWin"
            : game.penaltyWinnerTeamId === game.awayTeamId
              ? "AwayPenaltyWin"
              : "Draw",
    goals: game.goals.map((goal) => ({
      playerProfileId: goal.playerProfileId,
      displayName: goal.displayName,
      teamId: teamOf(goal.playerProfileId) ?? game.homeTeamId,
      ownGoal: goal.ownGoal,
      id: goal.id,
      teamCreditedId: goal.teamCreditedId,
    })),
    id: game.id,
    status: game.status,
    decidedByPenalties: game.decidedByPenalties,
    penaltyWinnerTeamId: game.penaltyWinnerTeamId,
    winnerTeamId: game.winnerTeamId,
    penaltySaves: game.penaltySaves,
  }));
  const closedAt = new Date(nowMs() - 60 * 60_000).toISOString();
  return {
    matchId: MATCH,
    isLegacy: false,
    revision: 1,
    isCurrentRevision: true,
    closedAt,
    localDate: day.localDate,
    teams,
    games,
    participants: day.players.map((player) => ({
      playerProfileId: player.playerProfileId,
      displayName: player.displayName,
      teamId: player.teamId,
      present: player.present,
      playedGoalkeeper: player.playedGoalkeeper,
      goals: player.goals,
      ownGoals: player.ownGoals,
      gamesWon: player.gamesWon,
      gamesWonOnPenalties: player.gamesWonOnPenalties,
      penaltySaves: player.penaltySaves,
    })),
    rulesVersion: 2,
    bestPlayerProfileId: "p-10",
    bestPlayerName: "João Pedro Alves",
    bestPlayerProfileIds: ["p-10"],
    bestPlayerNames: ["João Pedro Alves"],
    bestGoalkeeperProfileId: "p-12",
    bestGoalkeeperName: "André Duarte",
    bestGoalkeeperProfileIds: ["p-12"],
    bestGoalkeeperNames: ["André Duarte"],
    notes: null,
    legacyHomeScore: null,
    legacyAwayScore: null,
    legacyWinnerTeamId: null,
    revisions: [{ revision: 1, isCurrent: true, createdAt: closedAt, reason: null }],
  };
}

// ---------- API simulada ----------

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
const noContent = (route: Route) => route.fulfill({ status: 204, body: "" });

function readBody<T>(route: Route): T {
  try {
    return (route.request().postDataJSON() ?? {}) as T;
  } catch {
    return {} as T;
  }
}

function matchList(s: MockState): MatchSummary[] {
  return [s.match.match, ...s.matches.filter((match) => match.id !== s.match.match.id)];
}

function detailFor(s: MockState, matchId: string): MatchDetail {
  if (matchId === s.match.match.id) return s.match;
  const summary = s.matches.find((match) => match.id === matchId);
  if (!summary) return s.match;
  return {
    match: summary,
    myStatus: null,
    myWaitlistPosition: null,
    confirmed: [],
    waitlist: [],
    version: 1,
    groupTimeZoneId: TIME_ZONE,
    registrationWindows: defaultWindows(),
    leaveFineAmount: null,
  };
}

function rebuildRegistrationDetail(detail: MatchDetail): MatchDetail {
  detail.waitlist = detail.waitlist.map((player, index) => ({ ...player, waitlistPosition: index + 1 }));
  detail.match.confirmedCount = detail.confirmed.length;
  detail.match.waitlistCount = detail.waitlist.length;
  detail.match.spotsRemaining = Math.max(0, detail.match.playerLimit - detail.confirmed.length);
  detail.version = (detail.version ?? 1) + 1;
  return detail;
}

function joinMatch(detail: MatchDetail): MatchDetail {
  if (detail.myStatus === "Confirmed" || detail.myStatus === "Waitlisted") return detail;
  if (detail.match.spotsRemaining > 0) {
    detail.confirmed.push({
      registrationId: "r-me",
      playerProfileId: ME,
      displayName: "Lucas Kohler",
      status: "Confirmed",
      priorityClass: "Casual",
      skillRating: null,
    });
    detail.myStatus = "Confirmed";
  } else {
    detail.waitlist.push({
      registrationId: "r-me",
      playerProfileId: ME,
      displayName: "Lucas Kohler",
      status: "Waitlisted",
      priorityClass: "Casual",
      waitlistPosition: detail.waitlist.length + 1,
      skillRating: null,
    });
    detail.myStatus = "Waitlisted";
    detail.myWaitlistPosition = detail.waitlist.length;
  }
  return rebuildRegistrationDetail(detail);
}

function leaveMatch(detail: MatchDetail): MatchDetail {
  detail.confirmed = detail.confirmed.filter((player) => player.playerProfileId !== ME);
  detail.waitlist = detail.waitlist.filter((player) => player.playerProfileId !== ME);
  detail.myStatus = "Withdrawn";
  detail.myWaitlistPosition = null;
  return rebuildRegistrationDetail(detail);
}

function clearPresence(detail: MatchDetail, playerProfileId: string): MatchDetail {
  detail.confirmed = detail.confirmed.filter((player) => player.playerProfileId !== playerProfileId);
  detail.waitlist = detail.waitlist.filter((player) => player.playerProfileId !== playerProfileId);
  if (playerProfileId === ME) {
    detail.myStatus = "Removed";
    detail.myWaitlistPosition = null;
  }
  return rebuildRegistrationDetail(detail);
}

function liveFor(s: MockState): LiveDay {
  if (!s.live) s.live = buildLiveDay("in-progress");
  return s.live;
}

function findGame(day: LiveDay, gameId: string): LiveGame | undefined {
  return day.games.find((game) => game.id === gameId);
}

function goalFromBody(day: LiveDay, game: LiveGame, body: { goalId?: string; playerProfileId: string; ownGoal?: boolean }): LiveGoal {
  const team = day.players.find((player) => player.playerProfileId === body.playerProfileId)?.teamId ?? game.homeTeamId;
  return {
    id: body.goalId ?? `goal-${Date.now()}`,
    playerProfileId: body.playerProfileId,
    displayName: playerName(body.playerProfileId),
    ownGoal: Boolean(body.ownGoal),
    teamCreditedId: body.ownGoal ? otherTeam(team) : team,
  };
}

type MockDrawTeamInput = {
  teamId?: string | null;
  name?: string | null;
  color?: string | null;
  members: Array<{ playerProfileId: string; role: "Goalkeeper" | "Line" | string }>;
};

const DRAW_EDITABLE_STATUSES = new Set(["RegistrationOpen", "RegistrationClosed", "Drawn"]);
const DRAW_LOCKED_MESSAGE =
  "Partida em andamento ou encerrada: o elenco sorteado está preservado e não pode ser alterado.";

function matchIsLocked(status: string): boolean {
  return !DRAW_EDITABLE_STATUSES.has(status);
}

function drawEditError(detail: MatchDetail): string | null {
  return matchIsLocked(detail.match.status) ? DRAW_LOCKED_MESSAGE : null;
}

function nextDrawId(s: MockState, prefix: string): string {
  const next = (s.drawSequence ?? 0) + 1;
  s.drawSequence = next;
  return `${prefix}-${next}`;
}

/** Arredonda para o par em empates, equivalente a Math.Round(value, digits, MidpointRounding.ToEven) do .NET. */
export function roundHalfToEven(value: number, digits: number): number {
  const factor = 10 ** digits;
  const scaled = value * factor;
  const floor = Math.floor(scaled);
  const difference = scaled - floor;
  const tolerance = Number.EPSILON * Math.max(1, Math.abs(scaled)) * 4;
  let rounded: number;
  if (Math.abs(difference - 0.5) <= tolerance) {
    rounded = floor % 2 === 0 ? floor : floor + 1;
  } else {
    rounded = difference < 0.5 ? floor : floor + 1;
  }
  const result = rounded / factor;
  return Object.is(result, -0) ? 0 : result;
}

function refreshDrawTeam(team: DrawTeam, members: DrawTeam["members"]): DrawTeam {
  const line = members.filter((member) => member.role === "Line");
  const lineSum = line.reduce((sum, member) => sum + (member.skillRating ?? 0), 0);
  const goalkeeper = members.find((member) => member.role === "Goalkeeper") ?? null;
  return {
    ...team,
    members,
    lineCount: line.length,
    lineSum,
    lineAverage: line.length ? roundHalfToEven(lineSum / line.length, 2) : null,
    goalkeeperName: goalkeeper?.displayName ?? null,
    goalkeeperRating: goalkeeper?.goalkeeperRating ?? null,
    totalSkill: members.reduce((sum, member) => sum + (member.skillRating ?? member.goalkeeperRating ?? 0), 0),
  };
}

/** Métricas agregadas do sorteio recalculadas a partir dos elencos atuais (mesmo contrato de ThreeColorDraw.Evaluate). */
function refreshDrawMetrics(teams: Draw["teams"]) {
  const spread = (values: number[]) => (values.length ? Math.max(...values) - Math.min(...values) : 0);
  const lineCounts = teams.map((team) => team.lineCount);
  const totalCounts = teams.map((team) => team.members.length);
  const lineSums = teams.map((team) => team.lineSum ?? 0);
  const lineAverages = teams.map((team) => team.lineAverage ?? 0);
  const ratedGoalkeepers = teams
    .map((team) => team.members.find((member) => member.role === "Goalkeeper")?.goalkeeperRating)
    .filter((rating): rating is number => typeof rating === "number");
  const lineSumSpread = roundHalfToEven(spread(lineSums), 4);
  return {
    strengthDelta: lineSumSpread,
    lineAverageSpread: roundHalfToEven(spread(lineAverages), 4),
    lineSumSpread,
    lineCountSpread: spread(lineCounts),
    totalCountSpread: spread(totalCounts),
    goalkeepersAssigned: teams.filter((team) => team.members.some((member) => member.role === "Goalkeeper")).length,
    goalkeeperSpread: ratedGoalkeepers.length >= 2 ? roundHalfToEven(spread(ratedGoalkeepers), 4) : null,
  };
}

/** Montagem manual (POST) ou edição de elenco (PUT): mantém cores e identidade do sorteio editado. */
function buildManualDraw(
  body: { teams?: MockDrawTeamInput[] },
  detail: MatchDetail,
  newId: string,
  existing?: Draw,
): Draw | { error: string } {
  const teamsInput = body.teams;
  if (!teamsInput || teamsInput.length !== 3) return { error: "Informe exatamente 3 times para a montagem manual." };
  const base = existing ?? buildDraw({ namedTeams: true });
  const ordered = [...base.teams].sort((a, b) => a.sortOrder - b.sortOrder);
  const profiles = groupPlayers();
  const confirmedIds = new Set(
    detail.confirmed.filter((player) => player.status === "Confirmed").map((player) => player.playerProfileId),
  );
  if (!existing && confirmedIds.size < 3) {
    return { error: "É preciso ao menos 3 jogadores confirmados para montar os times." };
  }
  const usedPlayers = new Set<string>();
  const usedColors = new Set<string>();
  const usedTeams = new Set<string>();
  const teams: Draw["teams"] = [];
  for (const [index, input] of teamsInput.entries()) {
    let current: DrawTeam | undefined;
    if (!existing) {
      // Montagem manual nova ignora teamId/Name: os times são sempre Time 1/2/3 por posição.
      current = ordered[index];
    } else if (input.teamId) {
      current = ordered.find((team) => team.id === input.teamId);
      if (!current) return { error: "Time não pertence a este sorteio." };
    } else if (input.name?.trim()) {
      current = ordered.find((team) => team.name.toLowerCase() === input.name!.trim().toLowerCase());
      if (!current) return { error: "Time não pertence a este sorteio." };
    } else {
      current = ordered[index];
    }
    if (!current) return { error: "Informe exatamente 3 times para a montagem manual." };
    if (usedTeams.has(current.id)) {
      return { error: existing ? "Time repetido na edição do elenco." : "Time repetido na montagem manual." };
    }
    usedTeams.add(current.id);
    const members: DrawTeam["members"] = [];
    for (const member of input.members ?? []) {
      if (!confirmedIds.has(member.playerProfileId)) {
        return { error: "Jogador não confirmado nesta partida não pode entrar no sorteio manual." };
      }
      if (usedPlayers.has(member.playerProfileId)) {
        return { error: "Jogador repetido no sorteio manual." };
      }
      usedPlayers.add(member.playerProfileId);
      const profile = profiles.find((candidate) => candidate.playerProfileId === member.playerProfileId);
      const role = member.role === "Goalkeeper" ? "Goalkeeper" : "Line";
      members.push({
        playerProfileId: member.playerProfileId,
        displayName: profile?.displayName ?? playerName(member.playerProfileId),
        role,
        skillRating: role === "Line" ? profile?.lineRating ?? null : null,
        goalkeeperRating: role === "Goalkeeper" ? profile?.goalkeeperRating ?? null : null,
      });
    }
    const name = existing ? input.name?.trim() || "" : "";
    const rawColor = existing ? current.color ?? null : input.color;
    const color = typeof rawColor === "string" && rawColor.trim() ? rawColor.trim() : null;
    if (color && !AVAILABLE_TEAM_COLORS.includes(color)) {
      return { error: "Cor inválida. Use uma das cores disponíveis no catálogo." };
    }
    if (color) {
      if (usedColors.has(color)) return { error: "Não repita a mesma cor em times do sorteio." };
      usedColors.add(color);
    }
    teams.push(
      refreshDrawTeam(
        {
          id: current.id,
          name: name || current.name || `Time ${index + 1}`,
          color,
          sortOrder: current.sortOrder,
          lineCount: 0,
          lineSum: 0,
          lineAverage: null,
          goalkeeperName: null,
          goalkeeperRating: null,
          members: [],
          totalSkill: 0,
        },
        members,
      ),
    );
  }
  if (ordered.some((team) => !usedTeams.has(team.id))) {
    return { error: "Informe os 3 times existentes uma única vez." };
  }
  if (usedPlayers.size !== confirmedIds.size || [...confirmedIds].some((id) => !usedPlayers.has(id))) {
    return { error: "Todos os jogadores confirmados devem ser alocados nos times." };
  }
  const blockers = teams.filter((team) => team.lineCount === 0).map((team) => `${team.name} está sem jogador de linha.`);
  if (teams.reduce((sum, team) => sum + team.lineCount, 0) < 3) {
    blockers.push("Menos de três jogadores de linha para os três times.");
  }
  if (teams.some((team) => team.members.filter((member) => member.role === "Goalkeeper").length > 1)) {
    blockers.push("Um time ficou com mais de um goleiro titular.");
  }
  return {
    ...base,
    ...refreshDrawMetrics(teams),
    id: existing?.id ?? newId,
    matchId: detail.match.id,
    seed: existing?.seed ?? "manual",
    status: "Draft",
    confirmedAt: null,
    canConfirm: blockers.length === 0,
    blockers,
    isLocked: matchIsLocked(detail.match.status),
    teams,
  };
}

/** Atribuição parcial de cores (PUT /colors): sem repetir cor entre os times. */
function applyDrawColors(
  draw: Draw,
  assignments: Array<{ teamId?: string | null; teamName?: string | null; sortOrder?: number | null; color: string | null }>,
): Draw | { error: string } {
  if (assignments.length === 0) return { error: "Informe ao menos uma cor de time para atualizar." };
  const teams = draw.teams.map((team) => ({ ...team }));
  const pending = new Map<string, string | null>();
  for (const assignment of assignments) {
    const target = assignment.teamId
      ? teams.find((team) => team.id === assignment.teamId)
      : assignment.teamName
        ? teams.find((team) => team.name.toLowerCase() === assignment.teamName!.trim().toLowerCase())
        : assignment.sortOrder != null
          ? teams.find((team) => team.sortOrder === assignment.sortOrder)
          : undefined;
    if (!target) return { error: "Time não pertence a este sorteio." };
    if (pending.has(target.id)) return { error: "Time repetido na atualização de cores." };
    const rawColor = assignment.color;
    const color = typeof rawColor === "string" && rawColor.trim() ? rawColor.trim() : null;
    if (color && !AVAILABLE_TEAM_COLORS.includes(color)) {
      return { error: "Cor inválida. Use uma das cores disponíveis no catálogo." };
    }
    pending.set(target.id, color);
  }
  const resulting = teams.map((team) => (pending.has(team.id) ? pending.get(team.id)! : team.color));
  const seenColors = new Set<string>();
  for (const color of resulting) {
    if (!color) continue;
    if (seenColors.has(color)) return { error: "Não repita a mesma cor em times do sorteio." };
    seenColors.add(color);
  }
  for (const team of teams) {
    if (pending.has(team.id)) team.color = pending.get(team.id)!;
  }
  return { ...draw, teams };
}

type AwardBody = {
  bestPlayerProfileId?: string | null;
  bestPlayerProfileIds?: string[] | null;
  bestGoalkeeperProfileId?: string | null;
  bestGoalkeeperProfileIds?: string[] | null;
  notes?: string | null;
};

/** Prêmios plurais com fallback para o campo singular legado; ausente preserva o valor atual. */
function applyAwardFields(round: RoundResult, body: AwardBody) {
  if (body.bestPlayerProfileIds !== undefined || body.bestPlayerProfileId !== undefined) {
    const ids =
      body.bestPlayerProfileIds !== undefined
        ? (body.bestPlayerProfileIds ?? []).filter(Boolean)
        : body.bestPlayerProfileId
          ? [body.bestPlayerProfileId]
          : [];
    round.bestPlayerProfileIds = ids;
    round.bestPlayerNames = ids.map(playerName);
    round.bestPlayerProfileId = ids[0] ?? null;
    round.bestPlayerName = ids[0] ? playerName(ids[0]) : null;
  }
  if (body.bestGoalkeeperProfileIds !== undefined || body.bestGoalkeeperProfileId !== undefined) {
    const ids =
      body.bestGoalkeeperProfileIds !== undefined
        ? (body.bestGoalkeeperProfileIds ?? []).filter(Boolean)
        : body.bestGoalkeeperProfileId
          ? [body.bestGoalkeeperProfileId]
          : [];
    round.bestGoalkeeperProfileIds = ids;
    round.bestGoalkeeperNames = ids.map(playerName);
    round.bestGoalkeeperProfileId = ids[0] ?? null;
    round.bestGoalkeeperName = ids[0] ? playerName(ids[0]) : null;
  }
  if (body.notes !== undefined) round.notes = body.notes;
}

/** Fechamento sem prêmios informados não herda os vencedores fixos do quadro de exemplo. */
function resetAwardFields(round: RoundResult) {
  round.bestPlayerProfileId = null;
  round.bestPlayerName = null;
  round.bestPlayerProfileIds = [];
  round.bestPlayerNames = [];
  round.bestGoalkeeperProfileId = null;
  round.bestGoalkeeperName = null;
  round.bestGoalkeeperProfileIds = [];
  round.bestGoalkeeperNames = [];
}

/**
 * Instala a simulação na página. Cobre autenticação, lista da partida, pagamentos (mensalidades, diárias,
 * multas e Pix), notificações (jogador e admin), rankings/histórico e a súmula ao vivo (jogos, gols,
 * presença, fechamento e correção). O estado é mutável: as ações da tela atualizam `s` e as próximas
 * requisições já devolvem o resultado persistido.
 */
export async function mockApi(page: Page, s: MockState): Promise<void> {
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    // ---------- Autenticação e sessão ----------
    if (path === "/api/auth/me") return s.authenticated ? json(route, s.user) : json(route, { message: "Não autenticado" }, 401);
    if (path === "/api/auth/login" && method === "POST") {
      s.authenticated = true;
      return json(route, s.user);
    }
    // Número terminado em 0000 nunca entrou; 9999 não está no grupo.
    if (path === "/api/auth/phone" && method === "POST") {
      const { phone } = route.request().postDataJSON() as { phone: string };
      return json(route, { status: phone.endsWith("0000") ? "first_access" : phone.endsWith("9999") ? "unknown" : "password" });
    }
    if (path === "/api/auth/first-access" && method === "POST") {
      s.authenticated = true;
      return json(route, s.user);
    }
    if (path === "/api/auth/logout" && method === "POST") {
      s.authenticated = false;
      return noContent(route);
    }
    if (path === "/api/groups/current") return json(route, s.group);
    // Aquecimento do app (`fetch('/api/health')` sem await): responde 200 em vez de cair no 404 genérico.
    if (path === "/api/health") return json(route, { status: "ok" });

    // ---------- Notificações do jogador ----------
    if (path === "/api/notifications/vapid-public-key") {
      // Mesmo contrato da API: com o push desligado no servidor, a chave responde 503 e as telas
      // mostram o card "Indisponível" (protótipo D). Estado por `state.notifications.push.mode`.
      if (s.notifications.push.mode === "Disabled") {
        return json(route, { code: "push_not_configured", message: "Push desligado no servidor." }, 503);
      }
      return json(route, { publicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8", keyId: "readme-key" });
    }
    if (path === "/api/notifications/me") return json(route, s.notifications);
    if (path === "/api/notifications/read-all" && method === "POST") {
      const updated = s.notifications.unreadCount;
      s.notifications.unreadCount = 0;
      s.notifications.items = s.notifications.items.map((notification) => ({ ...notification, readAt: new Date().toISOString() }));
      return json(route, { updated });
    }
    if (path === "/api/notifications/subscriptions" && method === "POST") return json(route, { id: "device-readme", isActive: true, keyId: "readme-key" });
    if (path === "/api/notifications/subscriptions" && method === "DELETE") return noContent(route);
    if (/^\/api\/notifications\/[^/]+\/read$/.test(path)) {
      const id = path.split("/")[3];
      s.notifications.items = s.notifications.items.map((notification) =>
        notification.id === id ? { ...notification, readAt: new Date().toISOString() } : notification,
      );
      s.notifications.unreadCount = s.notifications.items.filter((notification) => !notification.readAt).length;
      return noContent(route);
    }

    // ---------- Pagamentos do jogador ----------
    const payments = path.match(/^\/api\/payments\/([^/]+)\/([^/]+)(\/pix)?$/);
    if (payments && method === "POST" && payments[3]) {
      const kind = payments[1];
      if (kind === "mensalidades") {
        return json(route, rememberPixCharge(s, chargeDescription("Membership", "Felipe Andrade", 150, payments[2])));
      }
      if (kind === "diarias") {
        // A rota da diária identifica a partida; a cobrança pertence à diária do jogador nela.
        const fee = s.fees.find((item) => item.matchId === payments[2]);
        return json(route, rememberPixCharge(s, chargeDescription("MatchDay", "Lucas Kohler", fee?.amount ?? 25, fee?.matchFeeId ?? null)));
      }
      if (kind === "multas") return json(route, rememberPixCharge(s, chargeDescription("MatchDay", "Lucas Kohler", 15)));
    }
    const pixRoute = path.match(/^\/api\/payments\/pix\/([^/]+)(\/[^/]+)?$/);
    if (pixRoute) {
      const charge = s.pixCharges.find((item) => item.id === pixRoute[1]);
      if (!charge) return json(route, { message: "Cobrança Pix não encontrada" }, 404);
      const action = pixRoute[2] ?? "";
      if (action === "" && method === "GET") return json(route, charge);
      if (action === "/verify" && method === "POST")
        return json(route, { charge, obligationStatus: charge.obligationStatus, wasUpdated: false, message: "Pix ainda não identificado no Mercado Pago." } satisfies PixVerifyResult);
      if (action === "/simulate-approve" && method === "POST") {
        charge.status = "Approved";
        charge.obligationStatus = "Paid";
        charge.approvedAt = new Date(nowMs()).toISOString();
        charge.mpPaymentId = "mp-simulator-1";
        return json(route, { charge, obligationStatus: "Paid", wasUpdated: true, message: "Pix aprovado no simulador." } satisfies PixVerifyResult);
      }
      if (action === "/simulate-expire" && method === "POST") {
        charge.status = "Expired";
        charge.obligationStatus = "Overdue";
        charge.expiresAt = new Date(nowMs()).toISOString();
        return json(route, { charge, obligationStatus: "Overdue", wasUpdated: true, message: "Pix expirado no simulador." } satisfies PixVerifyResult);
      }
      return json(route, { message: "Ação Pix não simulada" }, 404);
    }

    // ---------- Partida (upcoming, lista, detalhe, sorteio) ----------
    if (path === "/api/matches/upcoming") return s.upcomingGone ? json(route, { message: "Nenhuma partida aberta" }, 404) : json(route, s.match);
    if (path === "/api/matches" && method === "GET") return json(route, matchList(s));
    if (path === "/api/matches" && method === "POST") {
      const body = readBody<{ title?: string; startsAt: string; location: string; playerLimit: number }>(route);
      const created: MatchSummary = {
        id: "match-new",
        groupId: GROUP,
        title: body.title ?? "Pelada semanal",
        startsAt: body.startsAt,
        location: body.location,
        playerLimit: body.playerLimit,
        status: "RegistrationOpen",
        notes: null,
        confirmedCount: 0,
        waitlistCount: 0,
        spotsRemaining: body.playerLimit,
      };
      s.matches = [created, ...s.matches];
      return json(route, created);
    }

    const matchPath = path.match(/^\/api\/matches\/([^/]+)(\/.*)?$/);
    if (matchPath) {
      const matchId = matchPath[1];
      const rest = matchPath[2] ?? "";
      const detail = detailFor(s, matchId);

      if (rest === "/draw") {
        if (method === "GET") return s.draw ? json(route, s.draw) : json(route, { message: "Sem sorteio" }, 404);
        if (method === "POST" && !/\/draw\/[^/]+\/confirm$/.test(rest)) {
          const lockError = drawEditError(detail);
          if (lockError) return json(route, { message: lockError }, 400);
          s.draw = {
            ...buildDraw({ namedTeams: true }),
            id: nextDrawId(s, "draw"),
            matchId,
            status: "Draft",
            confirmedAt: null,
          };
          if (detail.match.status === "RegistrationOpen" || detail.match.status === "Drawn") {
            detail.match.status = "RegistrationClosed";
          }
          return json(route, s.draw);
        }
      }
      if (rest === "/draw/manual" && method === "POST") {
        const lockError = drawEditError(detail);
        if (lockError) return json(route, { message: lockError }, 400);
        const built = buildManualDraw(
          readBody<{ teams?: MockDrawTeamInput[] }>(route),
          detail,
          nextDrawId(s, "draw-manual"),
        );
        if ("error" in built) return json(route, { message: built.error }, 400);
        s.draw = built;
        if (detail.match.status === "RegistrationOpen" || detail.match.status === "Drawn") {
          detail.match.status = "RegistrationClosed";
        }
        return json(route, s.draw);
      }
      const drawEditRoute = rest.match(/^\/draws\/([^/]+)\/(roster|colors)$/);
      if (drawEditRoute && method === "PUT") {
        if (!s.draw || s.draw.id !== drawEditRoute[1] || s.draw.matchId !== matchId) {
          return json(route, { message: "Sorteio não encontrado nesta partida." }, 404);
        }
        if (drawEditRoute[2] === "roster") {
          const lockError = drawEditError(detail);
          if (lockError) return json(route, { message: lockError }, 400);
          const built = buildManualDraw(
            readBody<{ teams?: MockDrawTeamInput[] }>(route),
            detail,
            s.draw.id,
            s.draw,
          );
          if ("error" in built) return json(route, { message: built.error }, 400);
          s.draw = built;
          if (detail.match.status === "Drawn") detail.match.status = "RegistrationClosed";
          return json(route, s.draw);
        }
        const body = readBody<{
          teams?: Array<{ teamId?: string | null; teamName?: string | null; sortOrder?: number | null; color: string | null }>;
        }>(route);
        const updated = applyDrawColors(s.draw, body.teams ?? []);
        if ("error" in updated) return json(route, { message: updated.error }, 400);
        const locked = matchIsLocked(detail.match.status);
        s.draw = {
          ...updated,
          isLocked: locked,
          canConfirm: locked || updated.status !== "Draft" ? false : updated.canConfirm,
        };
        return json(route, s.draw);
      }
      if (rest === "/draw/confirm" && method === "POST") return s.draw ? json(route, { ...s.draw, canConfirm: false }) : json(route, { message: "Sem sorteio" }, 404);
      const confirmDrawRoute = rest.match(/^\/draw\/([^/]+)\/confirm$/);
      if (confirmDrawRoute && method === "POST") {
        if (!s.draw || s.draw.id !== confirmDrawRoute[1] || s.draw.matchId !== matchId) {
          return json(route, { message: "Sorteio não encontrado nesta partida." }, 404);
        }
        const matchLocked = matchIsLocked(detail.match.status);
        if (s.draw.status === "Confirmed") {
          s.draw = {
            ...s.draw,
            isLocked: matchLocked,
            canConfirm: false,
          };
          return json(route, s.draw);
        }
        if (matchLocked) return json(route, { message: DRAW_LOCKED_MESSAGE }, 400);
        s.draw = {
          ...s.draw,
          status: "Confirmed",
          canConfirm: false,
          isLocked: false,
          confirmedAt: new Date().toISOString(),
        };
        detail.match.status = "Drawn";
        return json(route, s.draw);
      }
      if (/^\/draw\/[^/]+\/swap$/.test(rest) && method === "POST") return s.draw ? json(route, s.draw) : json(route, { message: "Sem sorteio" }, 404);

      if (rest === "/join" && method === "POST") return json(route, joinMatch(detail));
      if (rest === "/leave" && method === "POST") return json(route, leaveMatch(detail));
      if (rest === "/transition" && method === "POST") {
        const body = readBody<{ status?: string }>(route);
        if (body.status) detail.match.status = body.status;
        detail.version = (detail.version ?? 1) + 1;
        return json(route, detail.match);
      }
      if (rest === "/registration-windows" && method === "PUT") {
        const body = readBody<{ monthlyOpensAt: string | null; casualOpensAt: string | null }>(route);
        detail.registrationWindows = {
          ...(detail.registrationWindows ?? defaultWindows()),
          isConfigured: Boolean(body.monthlyOpensAt || body.casualOpensAt),
          monthlyOpensAt: body.monthlyOpensAt,
          casualOpensAt: body.casualOpensAt,
        };
        detail.version = (detail.version ?? 1) + 1;
        return json(route, detail);
      }
      if (rest === "/open-now" && method === "POST") {
        detail.match.status = "RegistrationOpen";
        detail.registrationWindows = { ...(detail.registrationWindows ?? defaultWindows()), canJoinNow: true };
        detail.version = (detail.version ?? 1) + 1;
        return json(route, detail);
      }
      if (rest === "/waitlist/audit") return json(route, s.waitlistAudit);
      if (rest === "/waitlist/move" && method === "POST") {
        const body = readBody<{ playerProfileId: string; targetPosition: number }>(route);
        const index = detail.waitlist.findIndex((player) => player.playerProfileId === body.playerProfileId);
        if (index >= 0) {
          const [player] = detail.waitlist.splice(index, 1);
          detail.waitlist.splice(Math.max(0, Math.min(detail.waitlist.length, body.targetPosition - 1)), 0, player);
        }
        return json(route, rebuildRegistrationDetail(detail));
      }
      if (rest === "/registrations/admin-enroll" && method === "POST") {
        const body = readBody<{ playerProfileId: string; placement: "Auto" | "Waitlist" | "Confirmed" }>(route);
        const player = groupPlayers().find((item) => item.playerProfileId === body.playerProfileId);
        if (player) {
          const placement = body.placement === "Auto" ? (detail.match.spotsRemaining > 0 ? "Confirmed" : "Waitlist") : body.placement;
          const registration: RegistrationPlayer = {
            registrationId: `r-${body.playerProfileId}`,
            playerProfileId: player.playerProfileId,
            displayName: player.displayName,
            status: placement === "Confirmed" ? "Confirmed" : "Waitlisted",
            priorityClass: player.isMonthlyMember ? "Monthly" : "Casual",
            waitlistPosition: placement === "Confirmed" ? null : detail.waitlist.length + 1,
            skillRating: null,
          };
          if (placement === "Confirmed") detail.confirmed.push(registration);
          else detail.waitlist.push(registration);
        }
        return json(route, rebuildRegistrationDetail(detail));
      }
      if (rest === "/registrations" && method === "POST") {
        const body = readBody<{ playerProfileId: string; placement?: "Auto" | "Waitlist" | "Confirmed" }>(route);
        const player = groupPlayers().find((item) => item.playerProfileId === body.playerProfileId);
        if (player) {
          const confirmedNow = body.placement === "Confirmed" || (body.placement !== "Waitlist" && detail.match.spotsRemaining > 0);
          const registration: RegistrationPlayer = {
            registrationId: `r-${body.playerProfileId}`,
            playerProfileId: player.playerProfileId,
            displayName: player.displayName,
            status: confirmedNow ? "Confirmed" : "Waitlisted",
            priorityClass: player.isMonthlyMember ? "Monthly" : "Casual",
            waitlistPosition: confirmedNow ? null : detail.waitlist.length + 1,
            skillRating: null,
          };
          if (confirmedNow) detail.confirmed.push(registration);
          else detail.waitlist.push(registration);
        }
        return json(route, rebuildRegistrationDetail(detail));
      }
      const statusRoute = rest.match(/^\/registrations\/([^/]+)\/status$/);
      if (statusRoute && method === "POST") {
        const body = readBody<{ targetStatus: "Confirmed" | "Waitlisted"; targetWaitlistPosition?: number }>(route);
        const playerProfileId = statusRoute[1];
        const inConfirmed = detail.confirmed.find((player) => player.playerProfileId === playerProfileId);
        const inWaitlist = detail.waitlist.find((player) => player.playerProfileId === playerProfileId);
        const player = inConfirmed ?? inWaitlist;
        if (player) {
          detail.confirmed = detail.confirmed.filter((item) => item.playerProfileId !== playerProfileId);
          detail.waitlist = detail.waitlist.filter((item) => item.playerProfileId !== playerProfileId);
          if (body.targetStatus === "Confirmed") detail.confirmed.push({ ...player, status: "Confirmed", waitlistPosition: null });
          else detail.waitlist.push({ ...player, status: "Waitlisted", waitlistPosition: body.targetWaitlistPosition ?? detail.waitlist.length + 1 });
        }
        return json(route, rebuildRegistrationDetail(detail));
      }
      const removeRoute = rest.match(/^\/registrations\/([^/]+)\/remove$/);
      if (removeRoute && method === "POST") return json(route, clearPresence(detail, removeRoute[1]));

      if (rest === "/live" && method === "GET") return s.live ? json(route, s.live) : json(route, { message: "Dia ainda sem sorteio" }, 404);
      if (rest === "/live/games" && method === "POST") {
        const body = readBody<{ homeTeamId: string; awayTeamId: string; goals?: { goalId?: string; playerProfileId: string; ownGoal?: boolean }[]; penaltyWinnerTeamId?: string | null; penaltySaves?: { goalkeeperProfileId: string; count: number }[] }>(route);
        const day = liveFor(s);
        const game: LiveGame = {
          id: `g-${day.games.length + 1}`,
          order: day.games.length + 1,
          status: "InProgress",
          homeTeamId: body.homeTeamId,
          awayTeamId: body.awayTeamId,
          homeScore: 0,
          awayScore: 0,
          decidedByPenalties: false,
          goals: [],
          penaltyWinnerTeamId: null,
          winnerTeamId: null,
          penaltySaves: [],
        };
        for (const goal of body.goals ?? []) game.goals.push(goalFromBody(day, game, goal));
        day.games.push(game);
        day.matchStatus = day.matchStatus === "Drawn" ? "InProgress" : day.matchStatus;
        return json(route, refreshDay(day));
      }
      const liveGameRoute = rest.match(/^\/live\/games\/([^/]+)(\/.*)?$/);
      if (liveGameRoute) {
        const day = liveFor(s);
        const game = findGame(day, liveGameRoute[1]);
        if (!game) return json(route, { message: "Partida não encontrada" }, 404);
        const action = liveGameRoute[2] ?? "";
        if (action === "/goals" && method === "POST") {
          const body = readBody<{ goalId?: string; playerProfileId: string; ownGoal?: boolean }>(route);
          if (!game.goals.some((goal) => goal.id === body.goalId)) game.goals.push(goalFromBody(day, game, body));
          return json(route, refreshDay(day));
        }
        const goalRoute = action.match(/^\/goals\/([^/]+)$/);
        if (goalRoute && method === "DELETE") {
          game.goals = game.goals.filter((goal) => goal.id !== goalRoute[1]);
          return json(route, refreshDay(day));
        }
        if (action === "/finish" && method === "POST") {
          const body = readBody<{ penaltyWinnerTeamId: string | null; penaltySaves?: { goalkeeperProfileId: string; count: number }[] }>(route);
          game.status = "Finished";
          game.penaltyWinnerTeamId = body.penaltyWinnerTeamId;
          game.penaltySaves = (body.penaltySaves ?? []).map((save) => ({
            goalkeeperProfileId: save.goalkeeperProfileId,
            displayName: playerName(save.goalkeeperProfileId),
            count: save.count,
          }));
          return json(route, refreshDay(day));
        }
        if (action === "" && method === "PUT") {
          const body = readBody<{ homeTeamId: string; awayTeamId: string; status: string; goals?: { goalId?: string; playerProfileId: string; ownGoal?: boolean }[]; penaltyWinnerTeamId: string | null; penaltySaves?: { goalkeeperProfileId: string; count: number }[] }>(route);
          game.homeTeamId = body.homeTeamId;
          game.awayTeamId = body.awayTeamId;
          game.status = body.status;
          game.goals = [];
          for (const goal of body.goals ?? []) game.goals.push(goalFromBody(day, game, goal));
          game.penaltyWinnerTeamId = body.penaltyWinnerTeamId;
          game.penaltySaves = (body.penaltySaves ?? []).map((save) => ({
            goalkeeperProfileId: save.goalkeeperProfileId,
            displayName: playerName(save.goalkeeperProfileId),
            count: save.count,
          }));
          return json(route, refreshDay(day));
        }
        if (action === "" && method === "DELETE") {
          day.games = day.games.filter((item) => item.id !== game.id);
          return json(route, refreshDay(day));
        }
      }
      if (rest === "/live/presence" && method === "PUT") {
        const body = readBody<{ presence: { playerProfileId: string; present: boolean; playedGoalkeeper?: boolean | null }[] }>(route);
        const day = liveFor(s);
        for (const item of body.presence ?? []) {
          const player = day.players.find((candidate) => candidate.playerProfileId === item.playerProfileId);
          if (!player) continue;
          player.present = item.present;
          if (typeof item.playedGoalkeeper === "boolean") player.playedGoalkeeper = item.playedGoalkeeper;
        }
        return json(route, refreshDay(day));
      }

      if (rest === "/result/round") {
        if (method === "GET") return s.round ? json(route, s.round) : json(route, { message: "Dia ainda não fechado" }, 404);
        if (method === "POST") {
          const body = readBody<AwardBody>(route);
          const day = liveFor(s);
          day.matchStatus = "Completed";
          s.round = buildRoundResult();
          resetAwardFields(s.round);
          applyAwardFields(s.round, body);
          detail.match.status = "Completed";
          detail.myStatus = detail.myStatus ?? "Participated";
          detail.version = (detail.version ?? 1) + 1;
          return json(route, s.round);
        }
        if (method === "PUT") {
          const body = readBody<AwardBody & { reason?: string | null }>(route);
          const base = s.round ?? buildRoundResult();
          const revision = (base.revision ?? 1) + 1;
          s.round = {
            ...base,
            revision,
            isCurrentRevision: true,
            revisions: [{ revision, isCurrent: true, createdAt: new Date().toISOString(), reason: body.reason ?? null }, ...base.revisions.map((item) => ({ ...item, isCurrent: false }))],
          };
          applyAwardFields(s.round, body);
          return json(route, s.round);
        }
      }

      if (rest === "" && method === "GET") return json(route, detail);
      if (rest === "" && method === "PUT") {
        const body = readBody<{ title?: string | null; startsAt: string; location: string; playerLimit: number; notes?: string | null }>(route);
        detail.match = { ...detail.match, ...body, spotsRemaining: Math.max(0, body.playerLimit - detail.match.confirmedCount) };
        return json(route, detail.match);
      }
    }

    // ---------- Grupos: elenco, rankings, mensalidades, Pix, avisos ----------
    const groupPath = path.match(/^\/api\/groups\/([^/]+)(\/.*)?$/);
    if (groupPath) {
      const rest = groupPath[2] ?? "";

      if (rest === "/team-colors") {
        if (method === "GET") return json(route, s.teamColors);
        if (method === "PUT") {
          const body = readBody<{ activeColors?: string[] }>(route);
          const colors = body.activeColors ?? [];
          if (
            colors.length !== 3 ||
            new Set(colors).size !== 3 ||
            colors.some((color) => !s.teamColors.availableColors.includes(color))
          ) {
            return json(route, { message: "Escolha exatamente 3 cores ativas." }, 400);
          }
          s.teamColors = { ...s.teamColors, activeColors: colors };
          return json(route, s.teamColors);
        }
      }
      if (rest === "/players" && method === "GET") return json(route, s.players);
      if (rest === "/season") return json(route, s.season);
      if (rest === "/rankings") {
        return json(route, [
          { playerProfileId: "p-10", displayName: "João Pedro Alves", matches: 12, wins: 9, losses: 3, absences: 0, manOfTheMatch: 3, averageRating: 8.4, winRate: 0.75, penaltySaves: 0, bestGoalkeeper: 0 },
          { playerProfileId: "p-6", displayName: "Felipe Andrade", matches: 12, wins: 7, losses: 5, absences: 0, manOfTheMatch: 2, averageRating: 8.1, winRate: 0.58, penaltySaves: 0, bestGoalkeeper: 0 },
          { playerProfileId: ME, displayName: "Lucas Kohler", matches: 11, wins: 6, losses: 5, absences: 1, manOfTheMatch: 1, averageRating: 7.9, winRate: 0.55, penaltySaves: 0, bestGoalkeeper: 0 },
          { playerProfileId: "p-12", displayName: "André Duarte", matches: 12, wins: 6, losses: 5, absences: 0, manOfTheMatch: 0, averageRating: 7.7, winRate: 0.5, penaltySaves: 4, bestGoalkeeper: 3 },
        ]);
      }
      if (rest === "/my-payments") {
        const payload: MyPayments = {
          gateway: s.settings,
          isMonthlyMember: false,
          currentPeriod: { year: 2026, month: 12, label: "2026-12" },
          memberships: [],
          matchDays: s.fees,
          fines: s.fines,
        };
        return json(route, payload);
      }

      if (rest === "/registration-schedule" && method === "GET") return json(route, s.schedule);
      if (rest === "/registration-schedule" && method === "PUT") {
        const body = readBody<Partial<RegistrationSchedule>>(route);
        s.schedule = { ...s.schedule, ...body, groupTimeZoneId: TIME_ZONE };
        return json(route, s.schedule);
      }

      if (rest === "/memberships" && method === "GET") return json(route, s.members);
      if (rest === "/memberships" && method === "POST") {
        const body = readBody<{ playerProfileId: string }>(route);
        const player = groupPlayers().find((item) => item.playerProfileId === body.playerProfileId);
        const member: MonthlyMember = {
          id: `membership-${body.playerProfileId}`,
          playerProfileId: body.playerProfileId,
          displayName: player?.displayName ?? playerName(body.playerProfileId),
          status: "Active",
          startedAt: new Date().toISOString(),
        };
        s.members = [...s.members, member];
        return json(route, member);
      }
      if (rest === "/memberships/payments" && method === "GET") {
        const year = Number(url.searchParams.get("year") ?? 2026);
        const month = Number(url.searchParams.get("month") ?? 12);
        const label = `${year}-${String(month).padStart(2, "0")}`;
        return json(route, s.payments.filter((payment) => payment.periodLabel === label));
      }
      if (rest === "/memberships/periods" && method === "POST") {
        const body = readBody<{ year: number; month: number }>(route);
        const period: BillingPeriod = { id: `period-${body.year}-${String(body.month).padStart(2, "0")}`, year: body.year, month: body.month, label: `${body.year}-${String(body.month).padStart(2, "0")}` };
        return json(route, period);
      }
      const memberRoute = rest.match(/^\/memberships\/([^/]+)(\/.*)?$/);
      if (memberRoute) {
        const membershipId = memberRoute[1];
        const action = memberRoute[2] ?? "";
        if (action === "/status" && method === "POST") {
          const body = readBody<{ status: string }>(route);
          s.members = s.members.map((member) => (member.id === membershipId ? { ...member, status: body.status } : member));
          return json(route, s.members.find((member) => member.id === membershipId));
        }
        const paymentRoute = action.match(/^\/payments\/([^/]+)$/);
        if (paymentRoute && method === "PUT") {
          const body = readBody<{ amount: number; status: string }>(route);
          s.payments = s.payments.map((payment) =>
            payment.monthlyMembershipId === membershipId && payment.billingPeriodId === paymentRoute[1]
              ? { ...payment, amount: body.amount, status: body.status, paidAt: body.status === "Paid" ? new Date().toISOString() : null }
              : payment,
          );
          return json(route, s.payments.find((payment) => payment.monthlyMembershipId === membershipId && payment.billingPeriodId === paymentRoute[1]));
        }
      }

      if (rest === "/matches" && method === "GET") return json(route, matchList(s));

      const feesRoute = rest.match(/^\/matches\/([^/]+)\/fees(?:\/([^/]+))?$/);
      if (feesRoute) {
        const matchId = feesRoute[1];
        const playerProfileId = feesRoute[2];
        const fees = s.matchFees.filter((fee) => fee.matchId === matchId).length > 0 ? s.matchFees : s.matchFees.map((fee) => ({ ...fee, matchId }));
        if (method === "GET") return json(route, fees);
        if (method === "PUT" && playerProfileId) {
          const body = readBody<{ amount: number; status: string; notes?: string | null }>(route);
          s.matchFees = s.matchFees.map((fee) =>
            fee.playerProfileId === playerProfileId ? { ...fee, amount: body.amount, status: body.status, notes: body.notes ?? fee.notes, paidAt: body.status === "Paid" ? new Date().toISOString() : null } : fee,
          );
          return json(route, s.matchFees.find((fee) => fee.playerProfileId === playerProfileId));
        }
      }
      if (/^\/matches\/[^/]+\/fines$/.test(rest) && method === "GET") return json(route, s.adminFines);

      const waiveRoute = rest.match(/^\/fines\/([^/]+)\/waive$/);
      if (waiveRoute && method === "POST") {
        const body = readBody<{ reason: string }>(route);
        s.adminFines = s.adminFines.map((fine) => (fine.fineId === waiveRoute[1] ? { ...fine, status: "Exempt", waiverReason: body.reason } : fine));
        return json(route, s.adminFines.find((fine) => fine.fineId === waiveRoute[1]));
      }

      if (rest === "/payments/settings" && method === "GET") return json(route, s.settings);
      if (rest === "/payments/settings" && method === "PUT") {
        const body = readBody<{ defaultMonthlyFee: number; defaultMatchDayFee: number; pixExpirationMinutes: number }>(route);
        s.settings = { ...s.settings, ...body };
        return json(route, s.settings);
      }
      if (rest === "/payments/pix/reconcile" && method === "POST") {
        const result: PixReconcileResult = { checked: s.pixCharges.length, approved: 0, expired: 1, cancelled: 0, stillPending: 2, errors: 0 };
        return json(route, result);
      }
      if (rest === "/payments/pix" && method === "GET") {
        const status = url.searchParams.get("status");
        const kind = url.searchParams.get("kind");
        const charges = s.pixCharges.filter((charge) => (!status || charge.status === status) && (!kind || charge.kind === kind));
        return json(route, { gateway: s.settings, kpis: pixKpis(s.pixCharges), charges });
      }

      if (rest === "/admin/notifications/summary" && method === "GET") {
        return json(route, { ...s.campaignSummary, lastCampaignAt: s.campaigns[0]?.createdAt ?? s.campaignSummary.lastCampaignAt });
      }
      if (rest === "/admin/notifications/campaigns" && method === "GET") {
        const page = Number(url.searchParams.get("page") ?? 1);
        const pageSize = Number(url.searchParams.get("pageSize") ?? 20);
        const start = (page - 1) * pageSize;
        return json(route, { items: s.campaigns.slice(start, start + pageSize), total: s.campaigns.length });
      }
      if (rest === "/admin/notifications/preview" && method === "POST") {
        const body = readBody<{ audience?: string; quick?: string }>(route);
        const recipients = body.audience === "PaymentPending" ? 4 : body.quick === "PaymentReminder" ? 4 : 15;
        return json(route, { recipients, pushDevices: Math.min(recipients, 6), matchId: MATCH });
      }
      if (rest === "/admin/notifications/quick" && method === "POST") {
        const body = readBody<{ kind: string; audience?: string }>(route);
        const titles: Record<string, string> = { RegistrationReminder: "Lembrete de presença", PaymentReminder: "Lembrete de pagamento", MatchAvailable: "Partida disponível" };
        const campaign: NotificationCampaign = {
          id: `campaign-${s.campaigns.length + 1}`,
          source: "AdminQuick",
          category: body.kind,
          audience: body.audience ?? "AllMembers",
          title: titles[body.kind] ?? "Lembrete",
          actionUrl: body.kind === "PaymentReminder" ? "/pagamentos" : "/partida",
          createdAt: new Date().toISOString(),
          createdByName: "Lucas 7",
          recipientCount: body.kind === "PaymentReminder" ? 4 : 15,
          pushDeviceCount: body.kind === "PaymentReminder" ? 3 : 6,
          pushSentCount: body.kind === "PaymentReminder" ? 3 : 6,
          pushFailedCount: 0,
        };
        s.campaigns = [campaign, ...s.campaigns];
        return json(route, campaign);
      }
      if (rest === "/admin/notifications/broadcast" && method === "POST") {
        const body = readBody<{ audience: string; title: string; body: string; actionUrl: string }>(route);
        const campaign: NotificationCampaign = {
          id: `campaign-${s.campaigns.length + 1}`,
          source: "AdminBroadcast",
          category: "AdminBroadcast",
          audience: body.audience,
          title: body.title,
          actionUrl: body.actionUrl,
          createdAt: new Date().toISOString(),
          createdByName: "Lucas 7",
          recipientCount: 15,
          pushDeviceCount: 6,
          pushSentCount: 6,
          pushFailedCount: 0,
        };
        s.campaigns = [campaign, ...s.campaigns];
        return json(route, campaign);
      }
    }

    if (path.startsWith("/api/players/") && path.endsWith("/history")) return json(route, s.history);

    // Rota não simulada: 404 explícito (nunca `{}`, que quebra listas no cliente).
    return json(route, { message: `Rota não simulada: ${method} ${path}` }, 404);
  });
}
