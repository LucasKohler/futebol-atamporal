import { withAuthCookieLock } from "./authLock";

// Empty = same-origin `/api/*` via Next.js rewrites (reliable cookies in local dev).
// Set NEXT_PUBLIC_API_URL only when the browser must call the API directly.
const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "";

/** Papel principal do jogador e vaga escolhida na partida. */
export type PlayerRole = "Line" | "Goalkeeper";

export type Membership = {
  groupId: string;
  groupName: string;
  groupSlug: string;
  role: string;
  status: string;
};

export type User = {
  id: string;
  phone: string;
  registeredName: string;
  nickname?: string | null;
  displayName: string;
  playerProfileId?: string | null;
  memberships: Membership[];
  primaryRole?: PlayerRole | null;
};

export type GroupPlayer = {
  playerProfileId: string;
  registeredName: string;
  nickname?: string | null;
  displayName: string;
  phone: string;
  isMonthlyMember: boolean;
  /** Nota de linha, 0 a 10. */
  lineRating: number;
  canPlayGoalkeeper: boolean;
  /** Nota de goleiro, 0 a 10; null = sem nota. */
  goalkeeperRating: number | null;
  primaryRole?: PlayerRole;
  /** Conta criada pelo admin que ainda não fez o primeiro acesso. */
  awaitingFirstAccess?: boolean;
};

/** Próximo passo do login: pedir a senha, criar a senha ou recusar o celular. */
export type PhoneStatus = "password" | "first_access" | "unknown";

export type Group = {
  id: string;
  name: string;
  slug: string;
  timeZoneId: string;
  role: string;
};

export type MatchSummary = {
  id: string;
  groupId: string;
  title?: string | null;
  startsAt: string;
  location: string;
  playerLimit: number;
  status: string;
  notes?: string | null;
  confirmedCount: number;
  waitlistCount: number;
  spotsRemaining: number;
  goalkeeperLimit?: number;
  goalkeeperConfirmedCount?: number;
  goalkeeperWaitlistCount?: number;
  goalkeeperSpotsRemaining?: number;
};

export type RegistrationPlayer = {
  registrationId: string;
  playerProfileId: string;
  displayName: string;
  status: string;
  priorityClass: string;
  waitlistPosition?: number | null;
  /** ISO UTC em que entrou na situação atual (confirmação ou fila); aditivo e opcional. */
  enteredAt?: string;
  /** Só vem para administradores; jogadores recebem null. */
  skillRating: number | null;
  canPlayGoalkeeper?: boolean;
  primaryRole?: PlayerRole;
  /** Nota de goleiro só para administradores; null para jogadores ou sem nota. */
  goalkeeperRating?: number | null;
  slot?: PlayerRole;
};

export type MatchDetail = {
  match: MatchSummary;
  myStatus?: string | null;
  myWaitlistPosition?: number | null;
  confirmed: RegistrationPlayer[];
  waitlist: RegistrationPlayer[];
  goalkeeperConfirmed?: RegistrationPlayer[];
  goalkeeperWaitlist?: RegistrationPlayer[];
  mySlot?: PlayerRole | null;
  canPlayGoalkeeper?: boolean;
  primaryRole?: PlayerRole | null;
  version?: number;
  groupTimeZoneId?: string;
  registrationWindows?: RegistrationWindows;
  /** cancellation-fine: multa se o jogador logado sair agora (null = sem multa). */
  leaveFineAmount?: number | null;
};

export type RegistrationWindows = {
  isConfigured: boolean;
  monthlyOpensAt: string | null;
  casualOpensAt: string | null;
  serverNowUtc: string;
  myEligibility: "Monthly" | "Casual";
  isAdminEarlyBypass: boolean;
  canJoinNow: boolean;
  myOpensAt: string | null;
  reasonCode: "ADMIN_EARLY_ACCESS" | "WINDOW_NOT_OPEN_YET" | "CASUAL_WINDOW_NOT_OPEN" | "STATUS_CLOSED" | null;
};

export type WaitlistPlacement = "Auto" | "Waitlist" | "Confirmed";
export type JoinMatchOptions = { reason?: string; slot?: PlayerRole; switchSlot?: boolean };
type WaitlistChange = { expectedVersion: number; reason: string };

/** registration-openings. Dias: 0 = domingo … 6 = sábado; horários "HH:mm" no fuso do grupo. */
export type RegistrationScheduleInput = {
  enabled: boolean;
  matchDay: number;
  matchTime: string;
  location: string;
  title: string | null;
  playerLimit: number;
  monthlyOpenDay: number;
  monthlyOpenTime: string;
  casualOpenDay: number;
  casualOpenTime: string;
  autoPromoteWaitlist: boolean;
  cancellationFineEnabled: boolean;
  cancellationFineDeadline: string;
  cancellationFineAmount: number;
};

export type RegistrationSchedule = RegistrationScheduleInput & {
  groupTimeZoneId: string;
  nextStartsAt: string | null;
  nextMonthlyOpensAt: string | null;
  nextCasualOpensAt: string | null;
  defaultPlayerLimit?: number;
  defaultGoalkeeperLimit?: number;
};
type WaitlistSnapshot = {
  monthlyRegistrationOpensAt: string | null;
  casualRegistrationOpensAt: string | null;
  confirmed: string[];
  waitlist: { playerProfileId: string; waitlistPosition: number }[];
};
export type WaitlistAuditEvent = {
  id: string;
  actorUserId: string;
  createdAt: string;
  action: string;
  reason: string;
  version: number;
  before: WaitlistSnapshot;
  after: WaitlistSnapshot;
};

export type MonthlyMember = {
  id: string;
  playerProfileId: string;
  displayName: string;
  status: string;
  startedAt: string;
};

export type Payment = {
  id: string;
  monthlyMembershipId: string;
  playerName: string;
  billingPeriodId: string;
  periodLabel: string;
  amount: number;
  status: string;
  paidAt?: string | null;
  notes?: string | null;
  /** Pix: campos aditivos do contrato 2026-11-26 (ausentes em APIs antigas). */
  playerProfileId?: string;
  paymentSource?: PaymentSource;
  latestPix?: PixChargeSummary | null;
};

// ---------- Pix Mercado Pago (contrato 2026-11-26-contrato-api-pix.md) ----------

/** "Live" | "Simulator" | "Unconfigured". Nunca traz segredos. */
export type GatewayStatus = {
  mode: string;
  isConfigured: boolean;
  isSimulated: boolean;
  webhookSecretConfigured: boolean;
  defaultMonthlyFee: number;
  defaultMatchDayFee: number;
  pixExpirationMinutes: number;
  defaultPlayerLimit?: number;
  defaultGoalkeeperLimit?: number;
  webhookPath: string;
};

export type PaymentSource = "None" | "Pix" | "Manual";

/** status: "Pending" | "Approved" | "Cancelled" | "Expired". */
export type PixCharge = {
  id: string;
  groupId: string;
  playerProfileId: string;
  playerName: string;
  /** "Membership" | "MatchDay" */
  kind: string;
  membershipPaymentId: string | null;
  matchFeePaymentId: string | null;
  matchId: string | null;
  amount: number;
  description: string;
  mpPaymentId: string | null;
  /** Copia e Cola. Null na listagem do admin. */
  qrCode: string | null;
  qrCodeBase64: string | null;
  expiresAt: string;
  status: string;
  /** "Pending" | "Paid" | "Overdue" | "Exempt" | "Cancelled" | "RefundPending" | "Refunded" | "NotCharged" (diária: rodada ainda não fechada) */
  obligationStatus: string;
  isSimulated: boolean;
  reused: boolean;
  createdAt: string;
  approvedAt: string | null;
};

export type PixChargeSummary = {
  id: string;
  mpPaymentId: string | null;
  status: string;
  amount: number;
  expiresAt: string;
  createdAt: string;
  approvedAt: string | null;
  isSimulated: boolean;
};

export type MyMembershipPayment = {
  paymentId: string;
  monthlyMembershipId: string;
  billingPeriodId: string;
  periodLabel: string;
  year: number;
  month: number;
  amount: number;
  status: string;
  paymentSource: PaymentSource;
  paidAt: string | null;
  activePix: PixCharge | null;
};

export type MyMatchDayPayment = {
  matchFeeId: string | null;
  matchId: string;
  matchTitle: string | null;
  startsAt: string;
  location: string;
  amount: number;
  status: string;
  paymentSource: PaymentSource;
  paidAt: string | null;
  activePix: PixCharge | null;
  /**
   * Vencimento (meia-noite seguinte ao fechamento da rodada, fuso do grupo). Null = cobrança ainda
   * não lançada no fechamento (ou diária anterior ao contrato de 2026-11-27). Aditivo; ausente em APIs antigas.
   */
  dueAt?: string | null;
};

export type MyPayments = {
  gateway: GatewayStatus;
  isMonthlyMember: boolean;
  currentPeriod: { year: number; month: number; label: string };
  memberships: MyMembershipPayment[];
  matchDays: MyMatchDayPayment[];
  /** cancellation-fine: multas do jogador (ausente em APIs antigas). */
  fines?: PlayerFine[];
};

/** cancellation-fine: Status = Pending | Overdue | Paid | Exempt (dispensada). */
export type PlayerFine = {
  fineId: string;
  matchId: string;
  matchTitle: string | null;
  matchStartsAt: string;
  amount: number;
  status: string;
  dueAt: string;
  paidAt: string | null;
  latestPix: { id: string; status: string; expiresAt: string } | null;
};

export type PixVerifyResult = { charge: PixCharge; obligationStatus: string; wasUpdated: boolean; message: string };

export type AdminMatchFee = {
  matchFeeId: string | null;
  matchId: string;
  playerProfileId: string;
  playerName: string;
  priorityClass: string;
  amount: number;
  status: string;
  paymentSource: PaymentSource;
  paidAt: string | null;
  notes: string | null;
  latestPix: PixChargeSummary | null;
  /** Vencimento da diária lançada no fechamento (aditivo, contrato 2026-11-27). */
  dueAt?: string | null;
};

/**
 * Multa por cancelamento fora do prazo (contrato cancellation-fine). O admin vê a multa da rodada
 * junto das diárias; `status` segue PaymentStatus: Pending, Overdue, Paid ou Exempt (dispensada).
 */
export type AdminFine = {
  fineId: string;
  matchId: string;
  playerProfileId: string;
  playerName: string;
  amount: number;
  status: string;
  dueAt: string;
  paidAt: string | null;
  waiverReason: string | null;
  latestPix: PixChargeSummary | null;
};

export type PixAdminKpis = {
  pendingCount: number;
  approvedCount: number;
  expiredCount: number;
  cancelledCount: number;
  activeCount: number;
  paidByPixCount: number;
  paidManualCount: number;
  exemptCount: number;
  receivedPix: number;
  receivedManual: number;
  pendingAmount: number;
};

export type AdminPixOverview = { gateway: GatewayStatus; kpis: PixAdminKpis; charges: PixCharge[] };

export type PixReconcileResult = { checked: number; approved: number; expired: number; cancelled: number; stillPending: number; errors: number };

export type BillingPeriod = { id: string; year: number; month: number; label: string };

/** Notas só chegam para administradores; para jogadores são null. */
export type DrawMember = {
  playerProfileId: string;
  displayName: string;
  /** "Goalkeeper" | "Line" */
  role: string;
  skillRating: number | null;
  goalkeeperRating: number | null;
};

export type DrawTeam = {
  id: string;
  name: string;
  /** "Vermelho" | "Verde" | "Laranja" | "Preto" (catálogo parametrizado do grupo); null em sorteios antigos (Time A/B). */
  color: string | null;
  sortOrder: number;
  lineCount: number;
  lineSum: number | null;
  lineAverage: number | null;
  goalkeeperName: string | null;
  goalkeeperRating: number | null;
  members: DrawMember[];
  totalSkill: number | null;
};

/** Dupla do rodízio de 4 goleiros, que ficam fora dos três times. */
export type GoalkeeperPair = { id: string; name: string; members: DrawMember[] };

export type Draw = {
  id: string;
  matchId: string;
  seed: string;
  /** "Draft" | "Confirmed" */
  status: string;
  teamCount: number;
  algorithmVersion: string | null;
  isLegacy: boolean;
  createdAt: string;
  confirmedAt: string | null;
  strengthDelta: number | null;
  lineAverageSpread: number | null;
  lineSumSpread: number | null;
  lineCountSpread: number;
  totalCountSpread: number;
  goalkeepersAssigned: number;
  goalkeeperSpread: number | null;
  warnings: string[];
  blockers: string[];
  rosterChanged: boolean;
  rosterChanges: string[];
  canConfirm: boolean;
  isLocked: boolean;
  teams: DrawTeam[];
  /** Vazio (ou ausente) quando não há rodízio de goleiros. */
  goalkeeperPairs?: GoalkeeperPair[];
};

export type ManualDrawMemberInput = { playerProfileId: string; role: "Goalkeeper" | "Line" };

export type ManualDrawTeamInput = {
  teamId?: string | null;
  name?: string | null;
  color?: string | null;
  members: ManualDrawMemberInput[];
};

export type CreateManualDrawRequest = { teams: [ManualDrawTeamInput, ManualDrawTeamInput, ManualDrawTeamInput] };

export type UpdateDrawRosterTeamInput = Omit<ManualDrawTeamInput, "color"> & { color?: never };

export type UpdateDrawRosterRequest = {
  teams: [UpdateDrawRosterTeamInput, UpdateDrawRosterTeamInput, UpdateDrawRosterTeamInput];
};

export type DrawColorAssignmentInput = {
  teamId?: string | null;
  teamName?: string | null;
  sortOrder?: number | null;
  color: string | null;
};

export type UpdateDrawColorsRequest = { teams: DrawColorAssignmentInput[] };

export type TeamColors = { availableColors: string[]; activeColors: string[] };

export type RankingRow = {
  playerProfileId: string;
  displayName: string;
  matches: number;
  wins: number;
  losses: number;
  absences: number;
  manOfTheMatch: number;
  averageRating?: number | null;
  winRate: number;
  /** Pênaltis defendidos (partidas ao vivo, contrato 2026-11-26). */
  penaltySaves?: number;
  bestGoalkeeper?: number;
};

// ---------- Pós-jogo de três cores (súmula) ----------

export type RoundSheetPayload = {
  presence: { playerProfileId: string; present: boolean; playedGoalkeeper?: boolean | null }[];
  games: { homeTeamId: string; awayTeamId: string; homeScore: number; awayScore: number }[];
  /** game = número do confronto (1, 2, 3...). */
  goals: { game: number; playerProfileId: string; ownGoal: boolean }[];
  bestPlayerProfileId?: string | null;
  bestPlayerProfileIds?: string[] | null;
  bestGoalkeeperProfileId?: string | null;
  bestGoalkeeperProfileIds?: string[] | null;
  notes?: string | null;
  /** Obrigatório na correção. */
  reason?: string | null;
};

export type RoundTeam = {
  teamId: string;
  name: string;
  color: string | null;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  isRoundWinner: boolean;
  winsRegular?: number;
  winsPenalties?: number;
};

export type RoundResult = {
  matchId: string;
  isLegacy: boolean;
  revision: number | null;
  isCurrentRevision: boolean;
  closedAt: string;
  localDate: string;
  teams: RoundTeam[];
  games: {
    order: number;
    homeTeamId: string;
    awayTeamId: string;
    homeScore: number;
    awayScore: number;
    outcome: string;
    goals: { playerProfileId: string; displayName: string; teamId: string; ownGoal: boolean; id?: string; teamCreditedId?: string }[];
    id?: string;
    status?: string;
    decidedByPenalties?: boolean;
    penaltyWinnerTeamId?: string | null;
    winnerTeamId?: string | null;
    penaltySaves?: PenaltySave[] | null;
  }[];
  participants: {
    playerProfileId: string;
    displayName: string;
    teamId: string;
    present: boolean;
    playedGoalkeeper: boolean;
    goals: number;
    ownGoals: number;
    gamesWon?: number;
    gamesWonOnPenalties?: number;
    penaltySaves?: number;
  }[];
  /** 1 = regra antiga (3/1 com empate); 2 = partidas ao vivo com pênaltis alternados. */
  rulesVersion?: number;
  bestPlayerProfileId: string | null;
  bestPlayerName: string | null;
  bestGoalkeeperProfileId: string | null;
  bestGoalkeeperName: string | null;
  bestPlayerProfileIds?: string[] | null;
  bestPlayerNames?: string[] | null;
  bestGoalkeeperProfileIds?: string[] | null;
  bestGoalkeeperNames?: string[] | null;
  notes: string | null;
  legacyHomeScore: number | null;
  legacyAwayScore: number | null;
  legacyWinnerTeamId: string | null;
  revisions: { revision: number; isCurrent: boolean; createdAt: string; reason: string | null }[];
};

export type Scorer = { playerProfileId: string; displayName: string; goals: number; position: number; isLeader: boolean };

export type SeasonStats = {
  year: number;
  month: number | null;
  timeZoneId: string;
  monthScorers: Scorer[];
  yearScorers: Scorer[];
  colors: {
    color: string;
    roundsWon: number;
    wins: number;
    draws: number;
    losses: number;
    goalsFor: number;
    goalsAgainst: number;
    winsRegular?: number;
    winsPenalties?: number;
  }[];
  players: {
    playerProfileId: string;
    displayName: string;
    roundsPlayed: number;
    roundsWon: number;
    gamesWon: number;
    goals: number;
    ownGoals: number;
    bestPlayer: number;
    bestGoalkeeper: number;
    gamesWonOnPenalties?: number;
    penaltySaves?: number;
  }[];
  rounds: { matchId: string; title: string | null; localDate: string; isLegacy: boolean; winnerColors: string[]; games: string[] }[];
};

export type PlayerHistory = {
  playerProfileId: string;
  displayName: string;
  /** Só para administradores; null para jogadores. */
  skillRating: number | null;
  history: {
    matchId: string;
    title?: string;
    startsAt: string;
    location: string;
    status: string;
    rating?: number;
    /** Partidas ao vivo: pênaltis defendidos no dia e se atuou no gol. */
    penaltySaves?: number;
    playedGoalkeeper?: boolean;
  }[];
};

/** Resposta de `GET /api/home/bootstrap` (Fatia 1): todos os painéis da Home em uma leitura. */
export type HomeBootstrap = {
  user: User;
  group: Group | null;
  upcoming: MatchDetail | null;
  myPayments: MyPayments | null;
  season: SeasonStats | null;
  playerHistory: PlayerHistory | null;
  notifications: MyNotifications | null;
};

// ---------- Partidas ao vivo (contrato 2026-11-26-contrato-api-partidas-ao-vivo.md, congelado) ----------

export type PenaltySave = { goalkeeperProfileId: string; displayName: string; count: number };

export type LiveGoal = { id: string; playerProfileId: string; displayName: string; ownGoal: boolean; teamCreditedId: string };

export type LiveGame = {
  id: string;
  order: number;
  /** "InProgress" | "Finished" */
  status: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number;
  awayScore: number;
  decidedByPenalties: boolean;
  goals: LiveGoal[];
  penaltyWinnerTeamId: string | null;
  /** Null só enquanto InProgress. */
  winnerTeamId: string | null;
  penaltySaves: PenaltySave[];
  /** Só no rodízio de 4 goleiros: quem defendeu cada cor nesta partida. */
  homeGoalkeeperId?: string | null;
  awayGoalkeeperId?: string | null;
};

export type LiveStanding = {
  teamId: string;
  played: number;
  wins: number;
  winsRegular: number;
  winsPenalties: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  isDayLeader: boolean;
};

export type LivePlayer = {
  playerProfileId: string;
  displayName: string;
  teamId: string;
  present: boolean;
  playedGoalkeeper: boolean;
  goals: number;
  ownGoals: number;
  gamesWon: number;
  gamesWonOnPenalties: number;
  penaltySaves: number;
  teamGoalsConceded: number | null;
  soleGoalkeeperForTeam: boolean;
  photoUrl?: string | null;
  /** Goleiro do rodízio: não é de nenhuma cor (teamId zerado); o lado está em cada partida. */
  rotatingGoalkeeper?: boolean;
};

export type LiveDay = {
  matchId: string;
  localDate: string;
  matchStatus: string;
  version: number;
  teams: { id: string; name: string; color: string | null }[];
  games: LiveGame[];
  standings: LiveStanding[];
  players: LivePlayer[];
  suggestedNext: { homeTeamId: string; awayTeamId: string; homeGoalkeeperId?: string | null; awayGoalkeeperId?: string | null } | null;
};

export type LiveGoalInput = { goalId: string; playerProfileId: string; ownGoal: boolean };
export type PenaltySaveInput = { goalkeeperProfileId: string; count: number };

/** Corpo da correção de dia fechado (PUT /result/round, súmula v2). */
export type RoundSheetV2 = {
  presence: { playerProfileId: string; present: boolean; playedGoalkeeper?: boolean | null }[];
  games: {
    id?: string;
    homeTeamId: string;
    awayTeamId: string;
    homeScore: number;
    awayScore: number;
    penaltyWinnerTeamId?: string | null;
    penaltySaves?: PenaltySaveInput[];
    homeGoalkeeperId?: string | null;
    awayGoalkeeperId?: string | null;
  }[];
  goals: { game: number; playerProfileId: string; ownGoal: boolean; id?: string }[];
  bestPlayerProfileId?: string | null;
  bestPlayerProfileIds?: string[] | null;
  bestGoalkeeperProfileId?: string | null;
  bestGoalkeeperProfileIds?: string[] | null;
  notes?: string | null;
  reason?: string | null;
};

/** Erro da API com status e `code` do ProblemDetails (ex.: live_version_conflict, game_in_progress). */
export class ApiError extends Error {
  status: number;
  code: string | null;
  currentVersion: number | null;
  /** 409 reminder_cooldown: segundos até poder repetir o lembrete. */
  retryAfterSeconds: number | null;
  constructor(message: string, status: number, code: string | null, currentVersion: number | null, retryAfterSeconds: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.currentVersion = currentVersion;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Mensagem legível de um erro da API: regra de negócio (detail), erro de campo
 * (ValidationProblemDetails.errors) ou título genérico.
 */
export function problemMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;
  const problem = body as { detail?: unknown; title?: unknown; errors?: unknown };
  if (typeof problem.detail === "string" && problem.detail) return problem.detail;
  if (problem.errors && typeof problem.errors === "object") {
    const fields = Object.entries(problem.errors as Record<string, unknown>)
      .filter(([, msgs]) => Array.isArray(msgs) && msgs.length > 0)
      .map(([field]) => field.replace(/^\$\.?/, "") || "corpo da requisição");
    if (fields.length > 0) return `Valor inválido em: ${fields.join(", ")}.`;
  }
  if (typeof problem.title === "string" && problem.title) return problem.title;
  return fallback;
}

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText || `Erro ${res.status}`;
    if (res.status === 409) detail = "A lista mudou ao mesmo tempo. Atualize e tente de novo.";
    let code: string | null = null;
    let currentVersion: number | null = null;
    let retryAfterSeconds: number | null = null;
    try {
      const body = await res.json();
      detail = problemMessage(body, detail);
      if (body && typeof body === "object") {
        const b = body as { code?: unknown; currentVersion?: unknown; retryAfterSeconds?: unknown };
        if (typeof b.code === "string") code = b.code;
        if (typeof b.currentVersion === "number") currentVersion = b.currentVersion;
        if (typeof b.retryAfterSeconds === "number") retryAfterSeconds = b.retryAfterSeconds;
      }
    } catch {
      /* corpo vazio ou não JSON */
    }
    // ApiError estende Error: quem só lê `message` continua funcionando.
    throw new ApiError(detail, res.status, code, currentVersion, retryAfterSeconds);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

function url(path: string) {
  return `${API_BASE}${path}`;
}

const jsonHeaders = { "Content-Type": "application/json" };

// ---------- Rede tolerante e cache por aba (decisões 2 e 3 do design) ----------

const REQUEST_TIMEOUT_MS = 15_000;
const GET_RETRY_DELAY_MS = 600;
const RETRYABLE_STATUS = new Set([502, 503, 504]);
/** Tempo em que a leitura stale ainda é servida na hora e revalidada em segundo plano. */
const CACHE_TTL_MS = 60_000;
/** Dados recém-hidratados pelo bootstrap não disparam 2ª rodada de rede enquanto frescos. */
const BOOTSTRAP_FRESH_MS = CACHE_TTL_MS;

type CacheEntry = { value: unknown; storedAt: number; freshUntil?: number };

/** Cache em memória por aba: chave = caminho + query string. */
const getCache = new Map<string, CacheEntry>();
/** GETs em voo por chave (deduplicação e revalidação em segundo plano). */
const inFlightGets = new Map<string, Promise<unknown>>();
/**
 * Cada invalidação/limpeza incrementa a geração. Uma resposta que chega depois perde o direito de
 * gravar no cache — mesmo que a chave continue existindo (ex.: escrita invalidou outro recurso).
 */
let cacheGeneration = 0;
/**
 * Assinantes de uma leitura cacheada. A Home lê o snapshot na hora e se inscreve para receber a
 * revalidação em segundo plano; só chega evento de resposta gravada na geração atual.
 */
const cacheListeners = new Map<string, Set<() => void>>();

function notifyCacheListeners(key: string) {
  const listeners = cacheListeners.get(key);
  if (!listeners) return;
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // Um assinante com erro não pode derrubar a gravação do cache nem os outros assinantes.
    }
  }
}

/** Grava a resposta da geração atual e avisa quem está lendo o snapshot daquela chave. */
function storeCache(key: string, value: unknown, options: { bootstrapFresh?: boolean } = {}) {
  const now = Date.now();
  getCache.set(key, {
    value,
    storedAt: now,
    ...(options.bootstrapFresh ? { freshUntil: now + BOOTSTRAP_FRESH_MS } : {}),
  });
  notifyCacheListeners(key);
}

/** Entrada recém-hidratada pelo bootstrap: ainda não precisa de revalidação em segundo plano. */
function isBootstrapFresh(entry: CacheEntry): boolean {
  return entry.freshUntil !== undefined && Date.now() < entry.freshUntil;
}

/**
 * Snapshot síncrono de uma leitura cacheada, para a Home pintar o dado anterior no primeiro frame.
 * O snapshot não expira por TTL: depois de 60 s continua sendo servido enquanto a leitura revalida
 * em segundo plano. Só `clearApiCache()`/invalidação por escrita o descartam. `undefined` significa
 * "ainda não há resposta"; `null` é uma resposta válida (ex.: partida futura ausente ou sem grupo).
 */
export function peekCachedRead<T>(key: string): T | undefined {
  const entry = getCache.get(key);
  return entry ? (entry.value as T) : undefined;
}

/** Snapshot de bootstrap ainda dentro da janela fresh (sem revalidação em segundo plano). */
export function peekFreshCachedRead<T>(key: string): T | undefined {
  const entry = getCache.get(key);
  return entry && isBootstrapFresh(entry) ? (entry.value as T) : undefined;
}

/**
 * Avisa quando chega uma resposta atual para `key` (revalidação em segundo plano ou leitura nova).
 * Devolve a função de cancelamento. Invalidação/limpeza NÃO dispara: quem já pintou mantém o dado
 * conhecido até a próxima resposta; use `peekCachedRead` para saber se ainda há snapshot.
 */
export function subscribeCachedRead(key: string, listener: () => void): () => void {
  let listeners = cacheListeners.get(key);
  if (!listeners) {
    listeners = new Set();
    cacheListeners.set(key, listeners);
  }
  listeners.add(listener);
  return () => {
    const current = cacheListeners.get(key);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) cacheListeners.delete(key);
  };
}

function cacheRoot(path: string): string {
  const clean = path.split("?")[0];
  const segments = clean.split("/").filter(Boolean);
  return segments.length >= 2 ? `/${segments[0]}/${segments[1]}` : clean;
}

function invalidatePrefix(prefix: string) {
  cacheGeneration += 1;
  for (const key of [...getCache.keys()]) {
    if (key.startsWith(prefix)) getCache.delete(key);
  }
  for (const key of [...inFlightGets.keys()]) {
    if (key.startsWith(prefix)) inFlightGets.delete(key);
  }
}

/** Limpa o cache inteiro (logout/troca de conta), impede respostas em voo e descarta o bootstrap. */
export function clearApiCache() {
  cacheGeneration += 1;
  getCache.clear();
  inFlightGets.clear();
  discardHomeBootstrap();
}

function invalidateForWrite(path: string) {
  const root = cacheRoot(path);
  if (root === "/api/auth") {
    clearApiCache();
    return;
  }
  invalidatePrefix(root);
  // Escritas de grupo mudam nome/notas que o histórico do jogador também mostra.
  if (root === "/api/groups") {
    invalidatePrefix("/api/players");
    // Agenda, elenco e vínculos alteram a partida projetada (título, nomes, elegibilidade da janela).
    if (/\/(registration-schedule|players|memberships)\b/.test(path)) invalidatePrefix("/api/matches");
  }
  // Resultado, sorteio e ao vivo mudam rankings, súmulas e histórico.
  if (root === "/api/matches" && /\/(result|live|draw)\b/.test(path)) {
    invalidatePrefix("/api/groups");
    invalidatePrefix("/api/players");
  }
  // Pagamentos e notificações mexem em leituras agrupadas sob /api/groups (diárias, mensalidades, sino).
  if (root === "/api/payments" || root === "/api/notifications") invalidatePrefix("/api/groups");
}

/** Caminho da API sem o prefixo de origem/configuração (a chave do cache é sempre o caminho). */
function requestPath(input: string) {
  const path = API_BASE && input.startsWith(API_BASE) ? input.slice(API_BASE.length) : input;
  return path.split("?")[0];
}

/** 409: o servidor tem um estado mais novo que o da tela. Em `/api/auth` é só código ou acesso já usado. */
function isStaleConflict(response: Response, input: string) {
  return response.status === 409 && cacheRoot(requestPath(input)) !== "/api/auth";
}

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function isAbortError(error: unknown) {
  return error instanceof DOMException ? error.name === "AbortError" : (error as { name?: unknown } | null)?.name === "AbortError";
}

async function fetchWithTimeout(input: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * `fetch` da API: toda chamada tem timeout de 15 s; GET repete 1 vez (após 600 ms) em erro de rede
 * ou 502/503/504; escrita nunca repete e, quando bem-sucedida ou recusada por conflito (409),
 * invalida o prefixo do recurso.
 */
async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const canRetry = method === "GET";
  for (let attempt = 0; ; attempt += 1) {
    let response: Response;
    try {
      response = await fetchWithTimeout(input, init);
    } catch (error) {
      if (!canRetry || attempt > 0 || isAbortError(error)) {
        if (isAbortError(error)) throw new ApiError("A API demorou para responder. Tente de novo.", 0, "timeout", null);
        throw error;
      }
      await delay(GET_RETRY_DELAY_MS);
      continue;
    }
    if (canRetry && attempt === 0 && RETRYABLE_STATUS.has(response.status)) {
      await delay(GET_RETRY_DELAY_MS);
      continue;
    }
    if (method !== "GET" && (response.ok || isStaleConflict(response, input))) invalidateForWrite(requestPath(input));
    return response;
  }
}

/**
 * GET sem cache: toda leitura imediata do servidor (polling, recuperação após conflito, identidade
 * de push) passa por aqui, com timeout/retry e deduplicação das requisições iguais em voo.
 */
function requestGet<T>(key: string, parse: (response: Response) => T | Promise<T>): Promise<T> {
  const pending = inFlightGets.get(key);
  if (pending) return pending as Promise<T>;
  const promise = apiFetch(url(key), { credentials: "include" }).then(parse);
  const tracked = promise.finally(() => {
    if (inFlightGets.get(key) === tracked) inFlightGets.delete(key);
  });
  inFlightGets.set(key, tracked);
  return tracked;
}

function loadGet<T>(key: string, parse: (response: Response) => T | Promise<T>): Promise<T> {
  const generation = cacheGeneration;
  return requestGet(key, parse).then((value) => {
    if (generation === cacheGeneration) storeCache(key, value);
    return value;
  });
}

/** Opções de leitura cacheada. A Home aguarda a revalidação para enxergar a falha real da rede. */
type CacheReadOptions = { awaitRevalidation?: boolean };

/**
 * GET com cache stale-while-revalidate: dentro de 60 s responde na hora com o snapshot e revalida
 * em segundo plano; depois de 60 s aguarda a revalidação (pending ou nova leitura) para que
 * chamadores sem subscribeCachedRead recebam o dado atualizado. Sem cache espera a rede e
 * deduplica a requisição em voo. Com `awaitRevalidation`, uma leitura dentro da janela também
 * espera a revalidação (inclusive uma que outra tela já disparou) e propaga o erro. A janela fresh
 * do bootstrap evita a 2ª rodada logo após o cold load.
 */
function cachedGet<T>(key: string, parse: (response: Response) => T | Promise<T>, options: CacheReadOptions = {}): Promise<T> {
  const cached = getCache.get(key);
  if (cached && Date.now() - cached.storedAt < CACHE_TTL_MS) {
    if (isBootstrapFresh(cached)) return Promise.resolve(cached.value as T);
    const pending = inFlightGets.get(key);
    if (pending) return options.awaitRevalidation ? (pending as Promise<T>) : Promise.resolve(cached.value as T);
    const revalidation = loadGet(key, parse);
    if (options.awaitRevalidation) return revalidation;
    void revalidation.catch(() => undefined);
    return Promise.resolve(cached.value as T);
  }
  if (cached) {
    const pending = inFlightGets.get(key);
    if (pending) return pending as Promise<T>;
    return loadGet(key, parse);
  }
  const pending = inFlightGets.get(key);
  if (pending) return pending as Promise<T>;
  return loadGet(key, parse);
}

function send<T>(method: string, path: string, body?: unknown) {
  return apiFetch(url(path), {
    method,
    credentials: "include",
    headers: body === undefined ? undefined : jsonHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((r) => parseJson<T>(r));
}

// ---------- Grupo atual: ausência legítima x sessão anônima ----------

const CURRENT_GROUP_KEY = "/api/groups/current";

type CurrentGroupRead = { group: Group | null; cacheable: boolean };

/**
 * `/api/groups/current` responde 404 quando o usuário autenticado ainda não tem grupo (ausência
 * legítima, cacheável como `null`) e 401 quando a aba está anônima. O `null` do 401 NÃO pode entrar
 * no cache: ele envenenaria a próxima sessão (login na mesma aba ou em outra aba + refresh).
 */
function loadCurrentGroup(): Promise<Group | null> {
  // A promessa em voo precisa resolver no grupo (não no envelope com `cacheable`), porque os
  // chamadores concorrentes a recebem direto do `inFlightGets`.
  const pending = inFlightGets.get(CURRENT_GROUP_KEY);
  if (pending) return pending as Promise<Group | null>;
  const generation = cacheGeneration;
  const promise = apiFetch(url(CURRENT_GROUP_KEY), { credentials: "include" })
    .then(async (response): Promise<CurrentGroupRead> => {
      if (response.status === 401) return { group: null, cacheable: false };
      if (response.status === 404) return { group: null, cacheable: true };
      return { group: await parseJson<Group>(response), cacheable: true };
    })
    .then(({ group, cacheable }) => {
      if (generation === cacheGeneration) {
        if (cacheable) storeCache(CURRENT_GROUP_KEY, group);
        // 401 não vira snapshot; se havia um valor antigo desta chave, ele deixa de valer.
        else getCache.delete(CURRENT_GROUP_KEY);
      }
      return group;
    });
  const tracked = promise.finally(() => {
    if (inFlightGets.get(CURRENT_GROUP_KEY) === tracked) inFlightGets.delete(CURRENT_GROUP_KEY);
  });
  inFlightGets.set(CURRENT_GROUP_KEY, tracked);
  return tracked;
}

/**
 * Descarta o grupo tentativo lido sem identidade confirmada (`/me` falhou ou voltou 401 depois
 * que o grupo paralelo respondeu): apaga o snapshot e a leitura em voo da chave e, pela guarda
 * de geração existente, impede que a resposta antiga volte ao cache ao chegar. Só esta chave
 * é tocada — warmup e o cache das outras leituras ficam intactos.
 */
export function invalidateCurrentGroupCache() {
  invalidatePrefix(CURRENT_GROUP_KEY);
}

/** Mesma política de `cachedGet`, com o tratamento de 401/404 do grupo. */
function cachedCurrentGroup(): Promise<Group | null> {
  const cached = getCache.get(CURRENT_GROUP_KEY);
  if (cached && Date.now() - cached.storedAt < CACHE_TTL_MS) {
    if (isBootstrapFresh(cached)) return Promise.resolve(cached.value as Group | null);
    if (!inFlightGets.has(CURRENT_GROUP_KEY)) void loadCurrentGroup().catch(() => undefined);
    return Promise.resolve(cached.value as Group | null);
  }
  return loadCurrentGroup();
}

/**
 * Chaves das leituras que a Home pinta a partir do snapshot. `api.*` e a tela usam a mesma função,
 * então rota e parâmetros nunca divergem entre o GET e `peekCachedRead`/`subscribeCachedRead`.
 */
export const apiReadKeys = {
  upcomingMatch(groupId: string) {
    return `/api/matches/upcoming?groupId=${groupId}`;
  },
  myPayments(groupId: string) {
    return `/api/groups/${groupId}/my-payments`;
  },
  season(groupId: string, year?: number, month?: number | null, all = false) {
    const qs = new URLSearchParams();
    if (year) qs.set("year", String(year));
    if (month) qs.set("month", String(month));
    if (all) qs.set("all", "true");
    return `/api/groups/${groupId}/season?${qs}`;
  },
  playerHistory(playerProfileId: string) {
    return `/api/players/${playerProfileId}/history`;
  },
  notifications(groupId: string, opts: { before?: string | null; limit?: number } = {}) {
    const qs = new URLSearchParams({ groupId });
    if (opts.before) qs.set("before", opts.before);
    if (opts.limit) qs.set("limit", String(opts.limit));
    return `/api/notifications/me?${qs}`;
  },
};

// ---------- Bootstrap da Home (pré-hidratação) ----------

type HomeBootstrapHandle = { promise?: unknown } | Promise<Response> | Response;

declare global {
  interface Window {
    __faHomeBootstrap?: unknown;
  }
}

export type HomeBootstrapRead =
  | { kind: "ok"; data: HomeBootstrap }
  | { kind: "unauthorized" }
  | { kind: "unavailable" };

let bootstrapGeneration = 0;
let bootstrapReadPromise: Promise<HomeBootstrapRead> | null = null;
let bootstrapHydratedUserId: string | null = null;

function bootstrapWindow(): (Window & { __faHomeBootstrap?: unknown }) | null {
  return typeof window === "undefined" ? null : (window as Window & { __faHomeBootstrap?: unknown });
}

/** Indica se a página deixou um bootstrap para esta aba consumir (inclusive já em voo). */
export function hasHomeBootstrap(): boolean {
  return bootstrapReadPromise !== null || bootstrapWindow()?.__faHomeBootstrap != null;
}

/** Usuário cujo snapshot foi hidratado pelo bootstrap (para detectar troca de conta antes do apply). */
export function bootstrappedUserId(): string | null {
  return bootstrapHydratedUserId;
}

/** Descarta o handle/promessa pré-hidratação em voo (logout/troca de conta/limpeza do cache). */
export function discardHomeBootstrap(): void {
  bootstrapGeneration += 1;
  bootstrapReadPromise = null;
  bootstrapHydratedUserId = null;
  const win = bootstrapWindow();
  if (!win) return;
  try {
    delete win.__faHomeBootstrap;
  } catch {
    win.__faHomeBootstrap = undefined;
  }
}

function takeHomeBootstrapHandle(): Promise<Response> | null {
  const win = bootstrapWindow();
  if (!win) return null;
  const raw = win.__faHomeBootstrap as HomeBootstrapHandle | undefined;
  if (raw == null) return null;
  try {
    delete win.__faHomeBootstrap;
  } catch {
    win.__faHomeBootstrap = undefined;
  }
  if (typeof Response !== "undefined" && raw instanceof Response) return Promise.resolve(raw);
  if (typeof (raw as { then?: unknown }).then === "function") return raw as Promise<Response>;
  if (typeof raw === "object" && raw !== null) {
    const inner = (raw as { promise?: unknown }).promise;
    if (inner && typeof (inner as { then?: unknown }).then === "function") return inner as Promise<Response>;
  }
  return null;
}

function withBootstrapTimeout<T>(promise: Promise<T>, onTimeout?: () => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout?.();
      reject(new Error("bootstrap timeout"));
    }, REQUEST_TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function hydrateHomeBootstrapCache(data: HomeBootstrap) {
  bootstrapHydratedUserId = data.user.id;
  const store = (key: string, value: unknown) => storeCache(key, value, { bootstrapFresh: true });
  store(CURRENT_GROUP_KEY, data.group);
  const group = data.group;
  const profileId = data.user.playerProfileId;
  if (!group) {
    if (profileId) store(apiReadKeys.playerHistory(profileId), data.playerHistory ?? null);
    return;
  }
  store(apiReadKeys.upcomingMatch(group.id), data.upcoming ?? null);
  store(apiReadKeys.myPayments(group.id), data.myPayments ?? null);
  if (data.season) store(apiReadKeys.season(group.id, data.season.year, data.season.month, false), data.season);
  if (profileId) store(apiReadKeys.playerHistory(profileId), data.playerHistory ?? null);
  if (data.notifications) store(apiReadKeys.notifications(group.id, { limit: 1 }), data.notifications);
}

/**
 * Consome uma única vez o bootstrap pré-hidratado e hidrata o cache da aba. 401 é sessão anônima
 * (nada entra no cache); 404/erro/rede viram `unavailable` para o chamador cair no fluxo atual.
 */
export function consumeHomeBootstrap(): Promise<HomeBootstrapRead> {
  if (bootstrapReadPromise) return bootstrapReadPromise;
  const handle = takeHomeBootstrapHandle();
  if (!handle) return Promise.resolve({ kind: "unavailable" as const });
  const generation = bootstrapGeneration;
  const request = withBootstrapTimeout(
    (async (): Promise<HomeBootstrapRead> => {
      try {
        const response = await handle;
        if (generation !== bootstrapGeneration) return { kind: "unavailable" };
        if (!response || typeof response !== "object") return { kind: "unavailable" };
        if (response.status === 401) return { kind: "unauthorized" };
        if (response.status === 404 || !response.ok) return { kind: "unavailable" };
        let data: HomeBootstrap;
        try {
          data = (await response.json()) as HomeBootstrap;
        } catch {
          return { kind: "unavailable" };
        }
        if (generation !== bootstrapGeneration) return { kind: "unavailable" };
        if (!data || typeof data !== "object" || !data.user) return { kind: "unavailable" };
        hydrateHomeBootstrapCache(data);
        return { kind: "ok", data };
      } catch {
        return { kind: "unavailable" };
      }
    })(),
    () => {
      // Invalida a geração no timeout: handle/JSON que cheguem depois não podem hidratar o cache.
      if (generation === bootstrapGeneration) bootstrapGeneration += 1;
    },
  ).catch((): HomeBootstrapRead => ({ kind: "unavailable" }));
  bootstrapReadPromise = request;
  return request;
}

/**
 * Acorda a API (Cloud Run a frio) ao abrir o app. Passa pela política comum de GET — timeout de
 * 15 s e uma nova tentativa em erro de rede/502/503/504 — sem bloquear a interface.
 */
export function warmUpApi(): Promise<void> {
  return apiFetch(url("/api/health"), { credentials: "include" }).then(() => undefined);
}

export const api = {
  /** Telefone + senha (contrato backend 2026-11-27). Erro genérico: não revela se o celular existe. */
  login(phone: string, password: string) {
    // Grava o cookie de sessão: serializado entre abas com o logout (ver authLock).
    return withAuthCookieLock(() => apiFetch(url("/api/auth/login"), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ phone, password }),
    }).then((r) => parseJson<User>(r)));
  },
  /** Primeira etapa do login. O celular vai no corpo, nunca na URL. */
  lookupPhone(phone: string) {
    return apiFetch(url("/api/auth/phone"), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ phone }),
    }).then((r) => parseJson<{ status: PhoneStatus }>(r));
  },
  /** Cria a senha de quem nunca entrou e abre a sessão. 409 `already_activated` quando a conta já tem senha. */
  firstAccess(phone: string, password: string) {
    // Grava o cookie de sessão: serializado entre abas com o logout (ver authLock).
    return withAuthCookieLock(() => apiFetch(url("/api/auth/first-access"), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ phone, password }),
    }).then((r) => parseJson<User>(r)));
  },
  /**
   * Configuração inicial do primeiro admin (uso único): código guardado só no servidor + celular do admin + senha.
   * 200 abre a sessão; depois disso o código deixa de valer (409 setup_already_done).
   */
  adminSetup(setupCode: string, phone: string, password: string) {
    // Grava o cookie de sessão: serializado entre abas com o logout (ver authLock).
    return withAuthCookieLock(() => apiFetch(url("/api/auth/admin-setup"), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ setupCode, phone, password }),
    }).then((r) => parseJson<User>(r)));
  },
  /**
   * Recuperação do único admin (decisão do Lucas): código temporário de uso único definido pelo operador no servidor,
   * válido por no máximo 10 minutos. 200 abre a sessão e encerra as sessões antigas do admin.
   */
  adminRecovery(recoveryCode: string, phone: string, newPassword: string) {
    // Grava o cookie de sessão: serializado entre abas com o logout (ver authLock).
    return withAuthCookieLock(() => apiFetch(url("/api/auth/admin-recovery"), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ recoveryCode, phone, newPassword }),
    }).then((r) => parseJson<User>(r)));
  },
  /** Recuperação de senha: o admin do grupo define a nova senha do jogador (204, sem corpo). */
  resetPlayerPassword(groupId: string, playerProfileId: string, newPassword: string) {
    return apiFetch(url(`/api/groups/${groupId}/players/${playerProfileId}/password`), {
      method: "PUT",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ newPassword }),
    }).then((r) => parseJson<void>(r));
  },
  /**
   * Encerra a sessão. Com `expectedUserId`, a API só sai se o cookie ainda for dessa conta; senão responde
   * 409 `session_changed` e mantém a sessão (outra conta entrou em outra aba).
   */
  logout(expectedUserId?: string) {
    // Nenhuma leitura seguinte (nem resposta em voo) pode usar dado da conta anterior.
    clearApiCache();
    // Serializado entre abas com login/cadastro: a expiração do cookie não pode chegar depois do login de outra conta.
    return withAuthCookieLock(() =>
      apiFetch(url("/api/auth/logout"), {
        method: "POST",
        credentials: "include",
        ...(expectedUserId ? { headers: jsonHeaders, body: JSON.stringify({ expectedUserId }) } : {}),
      }).then((r) => parseJson<void>(r)),
    );
  },
  /** Sessão atual. Sem cache: a resposta precisa refletir logout/login recentes (usada para vincular o push à conta). */
  me() {
    return apiFetch(url("/api/auth/me"), { credentials: "include", cache: "no-store" }).then((r) => {
      if (r.status === 401) return null;
      return parseJson<User>(r);
    });
  },
  currentGroup() {
    // 401 (anônimo) nunca vira snapshot; 404 (sem grupo) é ausência legítima e fica em cache.
    return cachedCurrentGroup();
  },
  upcomingMatch(groupId: string, options?: CacheReadOptions) {
    return cachedGet(apiReadKeys.upcomingMatch(groupId), (r) => {
      if (r.status === 404) return null;
      return parseJson<MatchDetail>(r);
    }, options);
  },
  getMatch(matchId: string, options?: CacheReadOptions) {
    return cachedGet(`/api/matches/${matchId}`, (r) => parseJson<MatchDetail>(r), options);
  },
  listMatches(groupId: string) {
    return cachedGet(`/api/matches?groupId=${groupId}`, (r) => parseJson<MatchSummary[]>(r));
  },
  createMatch(body: {
    groupId: string;
    title?: string;
    startsAt: string;
    location: string;
    playerLimit?: number | null;
    goalkeeperLimit?: number | null;
    openRegistrations: boolean;
  }) {
    return apiFetch(url("/api/matches"), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify(body),
    }).then((r) => parseJson<MatchSummary>(r));
  },
  /** PUT /api/matches/{id} (contrato existente: UpdateMatchRequest). Só admin; partida encerrada não edita. */
  updateMatch(
    matchId: string,
    body: {
      title?: string | null;
      startsAt: string;
      location: string;
      playerLimit: number;
      goalkeeperLimit?: number | null;
      notes?: string | null;
    },
  ) {
    return apiFetch(url(`/api/matches/${matchId}`), {
      method: "PUT",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify(body),
    }).then((r) => parseJson<MatchSummary>(r));
  },
  transitionMatch(matchId: string, status: string) {
    return apiFetch(url(`/api/matches/${matchId}/transition`), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ status }),
    }).then((r) => parseJson<MatchSummary>(r));
  },
  joinMatch(matchId: string, optionsOrReason?: JoinMatchOptions | string) {
    const options: JoinMatchOptions | undefined =
      typeof optionsOrReason === "string" ? { reason: optionsOrReason } : optionsOrReason;
    const body = options === undefined ? undefined : {
      ...(options.reason !== undefined ? { reason: options.reason } : {}),
      ...(options.slot !== undefined ? { slot: options.slot } : {}),
      ...(options.switchSlot !== undefined ? { switchSlot: options.switchSlot } : {}),
    };
    return send<MatchDetail>("POST", `/api/matches/${matchId}/join`, body && Object.keys(body).length > 0 ? body : undefined);
  },
  updateRegistrationWindows(matchId: string, body: WaitlistChange & { monthlyOpensAt: string | null; casualOpensAt: string | null }) {
    return send<MatchDetail>("PUT", `/api/matches/${matchId}/registration-windows`, body);
  },
  /** registration-openings: agenda semanal de aberturas do grupo (inclui multa e promoção automática). */
  registrationSchedule(groupId: string) {
    return cachedGet(`/api/groups/${groupId}/registration-schedule`, (r) => parseJson<RegistrationSchedule>(r));
  },
  saveRegistrationSchedule(groupId: string, body: RegistrationScheduleInput) {
    return send<RegistrationSchedule>("PUT", `/api/groups/${groupId}/registration-schedule`, body);
  },
  openNow(matchId: string, body: { reason: string; expectedVersion?: number }) {
    return send<MatchDetail>("POST", `/api/matches/${matchId}/open-now`, body);
  },
  moveWaitlist(matchId: string, body: WaitlistChange & { playerProfileId: string; targetPosition: number }) {
    return send<MatchDetail>("POST", `/api/matches/${matchId}/waitlist/move`, body);
  },
  adminEnroll(matchId: string, body: WaitlistChange & {
    playerProfileId: string; placement: WaitlistPlacement; targetWaitlistPosition?: number; demotePlayerProfileId?: string;
    slot?: PlayerRole;
  }) {
    return send<MatchDetail>("POST", `/api/matches/${matchId}/registrations/admin-enroll`, body);
  },
  adjustRegistrationStatus(matchId: string, playerProfileId: string, body: WaitlistChange & {
    targetStatus: "Confirmed" | "Waitlisted"; targetWaitlistPosition?: number;
    promoteNext?: boolean; demotePlayerProfileId?: string; demoteToPosition?: number;
  }) {
    return send<MatchDetail>("POST", `/api/matches/${matchId}/registrations/${playerProfileId}/status`, body);
  },
  waitlistAudit(matchId: string, limit: number, offset: number) {
    return cachedGet(`/api/matches/${matchId}/waitlist/audit?limit=${limit}&offset=${offset}`, (r) =>
      parseJson<WaitlistAuditEvent[]>(r),
    );
  },
  leaveMatch(matchId: string) {
    return apiFetch(url(`/api/matches/${matchId}/leave`), { method: "POST", credentials: "include" })
      .then((r) => parseJson<MatchDetail>(r))
      .then((detail) => {
        // `LeaveAsync` lança a multa na mesma transação: as leituras financeiras do grupo da
        // partida precisam vir da API. Outros grupos e o cache de partidas seguem preservados;
        // `AdminRemoveAsync` não lança multa e não invalida (ver removeRegistration).
        const { groupId, id } = detail.match;
        invalidatePrefix(`/api/groups/${groupId}/my-payments`);
        invalidatePrefix(`/api/groups/${groupId}/matches/${id}/fines`);
        return detail;
      });
  },
  removeRegistration(matchId: string, playerProfileId: string) {
    return apiFetch(url(`/api/matches/${matchId}/registrations/${playerProfileId}/remove`), {
      method: "POST",
      credentials: "include",
    }).then((r) => parseJson<MatchDetail>(r));
  },
  listPlayers(groupId: string) {
    return cachedGet(`/api/groups/${groupId}/players`, (r) => parseJson<GroupPlayer[]>(r));
  },
  /** O admin cria a conta do jogador, sem senha. */
  addPlayer(groupId: string, displayName: string, phone: string) {
    return apiFetch(url(`/api/groups/${groupId}/players`), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ displayName, phone }),
    }).then((r) => parseJson<GroupPlayer>(r));
  },
  /** Corrige o celular de quem ainda não entrou. */
  setPlayerPhone(groupId: string, playerProfileId: string, phone: string) {
    return apiFetch(url(`/api/groups/${groupId}/players/${playerProfileId}/phone`), {
      method: "PUT",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ phone }),
    }).then((r) => parseJson<GroupPlayer>(r));
  },
  setNickname(groupId: string, playerProfileId: string, nickname: string | null) {
    return apiFetch(url(`/api/groups/${groupId}/players/${playerProfileId}/nickname`), {
      method: "PUT",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ nickname }),
    }).then((r) => parseJson<GroupPlayer>(r));
  },
  setRatings(
    groupId: string,
    playerProfileId: string,
    body: { lineRating: number; canPlayGoalkeeper: boolean; goalkeeperRating: number | null; primaryRole?: PlayerRole },
  ) {
    return apiFetch(url(`/api/groups/${groupId}/players/${playerProfileId}/ratings`), {
      method: "PUT",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify(body),
    }).then((r) => parseJson<GroupPlayer>(r));
  },
  listMembers(groupId: string) {
    return cachedGet(`/api/groups/${groupId}/memberships`, (r) => parseJson<MonthlyMember[]>(r));
  },
  addMember(groupId: string, playerProfileId: string) {
    return apiFetch(url(`/api/groups/${groupId}/memberships`), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ playerProfileId }),
    }).then((r) => parseJson<MonthlyMember>(r));
  },
  setMemberStatus(groupId: string, membershipId: string, status: string) {
    return apiFetch(url(`/api/groups/${groupId}/memberships/${membershipId}/status`), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ status }),
    }).then((r) => parseJson<MonthlyMember>(r));
  },
  ensurePeriod(groupId: string, year: number, month: number) {
    return apiFetch(url(`/api/groups/${groupId}/memberships/periods`), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ year, month }),
    }).then((r) => parseJson<BillingPeriod>(r));
  },
  listPayments(groupId: string, year?: number, month?: number) {
    const qs = new URLSearchParams();
    if (year) qs.set("year", String(year));
    if (month) qs.set("month", String(month));
    return cachedGet(`/api/groups/${groupId}/memberships/payments?${qs}`, (r) => parseJson<Payment[]>(r));
  },
  upsertPayment(groupId: string, membershipId: string, periodId: string, amount: number, status: string) {
    return apiFetch(url(`/api/groups/${groupId}/memberships/${membershipId}/payments/${periodId}`), {
      method: "PUT",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ amount, status }),
    }).then((r) => parseJson<Payment>(r));
  },
  getDraw(matchId: string, options?: CacheReadOptions) {
    return cachedGet(`/api/matches/${matchId}/draw`, (r) => {
      if (r.status === 404) return null;
      return parseJson<Draw>(r);
    }, options);
  },
  createDraw(matchId: string, seed?: string) {
    return apiFetch(url(`/api/matches/${matchId}/draw`), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ seed: seed ?? null }),
    }).then((r) => parseJson<Draw>(r));
  },
  createManualDraw(matchId: string, body: CreateManualDrawRequest) {
    return send<Draw>("POST", `/api/matches/${matchId}/draw/manual`, body);
  },
  updateDrawRoster(matchId: string, drawId: string, body: UpdateDrawRosterRequest) {
    const teams = body.teams.map((t) => ({ teamId: t.teamId, name: t.name, members: t.members }));
    return send<Draw>("PUT", `/api/matches/${matchId}/draws/${drawId}/roster`, { teams });
  },
  updateDrawColors(matchId: string, drawId: string, body: UpdateDrawColorsRequest) {
    return send<Draw>("PUT", `/api/matches/${matchId}/draws/${drawId}/colors`, body);
  },
  /** As duas duplas do rodízio, com os ids dos 4 goleiros do sorteio. */
  updateGoalkeeperPairs(matchId: string, drawId: string, pairs: string[][]) {
    return send<Draw>("PUT", `/api/matches/${matchId}/draws/${drawId}/goalkeeper-pairs`, { pairs });
  },
  getTeamColors(groupId: string) {
    return cachedGet(`/api/groups/${groupId}/team-colors`, (r) => parseJson<TeamColors>(r));
  },
  updateTeamColors(groupId: string, activeColors: string[]) {
    return send<TeamColors>("PUT", `/api/groups/${groupId}/team-colors`, { activeColors });
  },
  confirmDraw(matchId: string, drawId: string) {
    return apiFetch(url(`/api/matches/${matchId}/draw/${drawId}/confirm`), {
      method: "POST",
      credentials: "include",
    }).then((r) => parseJson<Draw>(r));
  },
  swapPlayers(matchId: string, drawId: string, playerA: string, playerB: string) {
    return apiFetch(url(`/api/matches/${matchId}/draw/${drawId}/swap`), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify({ playerA, playerB }),
    }).then((r) => parseJson<Draw>(r));
  },
  closeMatch(
    matchId: string,
    body: {
      homeScore: number;
      awayScore: number;
      winnerTeamId?: string | null;
      manOfTheMatchPlayerProfileId?: string | null;
      notes?: string;
      presence: { playerProfileId: string; present: boolean }[];
      ratings: { playerProfileId: string; score: number }[];
    },
  ) {
    return apiFetch(url(`/api/matches/${matchId}/result/close`), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify(body),
    }).then((r) => parseJson<unknown>(r));
  },
  // ---------- Partidas ao vivo ----------
  /** Leitura para membro ativo; dia Completed devolve o retrato final. */
  getLive(matchId: string) {
    // Leitura de recuperação após conflito/polling: nunca devolve snapshot antigo do cache.
    return requestGet(`/api/matches/${matchId}/live`, (r) => parseJson<LiveDay>(r));
  },
  /** Sem insertAt: inicia jogo InProgress no fim. Com insertAt: insere jogo já encerrado. */
  startLiveGame(
    matchId: string,
    body: {
      homeTeamId: string;
      awayTeamId: string;
      expectedVersion: number;
      insertAt?: number;
      goals?: LiveGoalInput[];
      penaltyWinnerTeamId?: string | null;
      penaltySaves?: PenaltySaveInput[];
      homeGoalkeeperId?: string | null;
      awayGoalkeeperId?: string | null;
    },
  ) {
    return send<LiveDay>("POST", `/api/matches/${matchId}/live/games`, body);
  },
  /** Idempotente por goalId: repetir o mesmo goalId não duplica o gol. */
  addLiveGoal(matchId: string, gameId: string, body: LiveGoalInput & { expectedVersion: number }) {
    return send<LiveDay>("POST", `/api/matches/${matchId}/live/games/${gameId}/goals`, body);
  },
  removeLiveGoal(matchId: string, gameId: string, goalId: string, expectedVersion: number) {
    return send<LiveDay>("DELETE", `/api/matches/${matchId}/live/games/${gameId}/goals/${goalId}?expectedVersion=${expectedVersion}`);
  },
  finishLiveGame(matchId: string, gameId: string, body: { penaltyWinnerTeamId: string | null; penaltySaves: PenaltySaveInput[]; expectedVersion: number }) {
    return send<LiveDay>("POST", `/api/matches/${matchId}/live/games/${gameId}/finish`, body);
  },
  updateLiveGame(
    matchId: string,
    gameId: string,
    body: {
      homeTeamId: string;
      awayTeamId: string;
      status: string;
      goals: LiveGoalInput[];
      penaltyWinnerTeamId: string | null;
      penaltySaves: PenaltySaveInput[];
      expectedVersion: number;
      homeGoalkeeperId?: string | null;
      awayGoalkeeperId?: string | null;
    },
  ) {
    return send<LiveDay>("PUT", `/api/matches/${matchId}/live/games/${gameId}`, body);
  },
  deleteLiveGame(matchId: string, gameId: string, expectedVersion: number) {
    return send<LiveDay>("DELETE", `/api/matches/${matchId}/live/games/${gameId}?expectedVersion=${expectedVersion}`);
  },
  updateLivePresence(
    matchId: string,
    body: { expectedVersion: number; presence: { playerProfileId: string; present: boolean; playedGoalkeeper?: boolean | null }[] },
  ) {
    return send<LiveDay>("PUT", `/api/matches/${matchId}/live/presence`, body);
  },
  /** Fecha o dia a partir do rascunho ao vivo no servidor. */
  closeLiveDay(
    matchId: string,
    body: {
      expectedLiveVersion: number;
      presence?: { playerProfileId: string; present: boolean; playedGoalkeeper?: boolean | null }[];
      bestPlayerProfileId?: string | null;
      bestPlayerProfileIds?: string[] | null;
      bestGoalkeeperProfileId?: string | null;
      bestGoalkeeperProfileIds?: string[] | null;
      notes?: string | null;
    },
  ) {
    return send<RoundResult>("POST", `/api/matches/${matchId}/result/round`, body);
  },
  /** Correção de dia fechado: súmula v2 completa + motivo (nova revisão). */
  correctRoundV2(matchId: string, body: RoundSheetV2) {
    return send<RoundResult>("PUT", `/api/matches/${matchId}/result/round`, body);
  },
  getRound(matchId: string, revision?: number) {
    const qs = revision ? `?revision=${revision}` : "";
    return cachedGet(`/api/matches/${matchId}/result/round${qs}`, (r) => {
      if (r.status === 404) return null;
      return parseJson<RoundResult>(r);
    });
  },
  closeRound(matchId: string, body: RoundSheetPayload) {
    return apiFetch(url(`/api/matches/${matchId}/result/round`), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify(body),
    }).then((r) => parseJson<RoundResult>(r));
  },
  correctRound(matchId: string, body: RoundSheetPayload) {
    return apiFetch(url(`/api/matches/${matchId}/result/round`), {
      method: "PUT",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify(body),
    }).then((r) => parseJson<RoundResult>(r));
  },
  season(groupId: string, year?: number, month?: number | null, all = false, options?: CacheReadOptions) {
    // all=true devolve todo o histórico (rodadas, jogadores e gols) para os totais e a tabela geral.
    return cachedGet(apiReadKeys.season(groupId, year, month, all), (r) => parseJson<SeasonStats>(r), options);
  },
  rankings(groupId: string, sortBy = "wins") {
    return cachedGet(`/api/groups/${groupId}/rankings?sortBy=${sortBy}`, (r) => parseJson<RankingRow[]>(r));
  },
  playerHistory(playerProfileId: string) {
    return cachedGet(apiReadKeys.playerHistory(playerProfileId), (r) => parseJson<PlayerHistory>(r));
  },

  // ---------- Pix Mercado Pago ----------
  myPayments(groupId: string, options?: CacheReadOptions) {
    return cachedGet(apiReadKeys.myPayments(groupId), (r) => parseJson<MyPayments>(r), options);
  },
  /** Gera ou reaproveita o Pix da mensalidade (409 se já paga). */
  createMembershipPix(paymentId: string) {
    return apiFetch(url(`/api/payments/mensalidades/${paymentId}/pix`), { method: "POST", credentials: "include" }).then((r) =>
      parseJson<PixCharge>(r),
    );
  },
  /** Gera ou reaproveita o Pix da diária. playerProfileId/amount só valem para admin. */
  createMatchDayPix(matchId: string, body: { playerProfileId?: string | null; amount?: number | null } = {}) {
    return apiFetch(url(`/api/payments/diarias/${matchId}/pix`), {
      method: "POST",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify(body),
    }).then((r) => parseJson<PixCharge>(r));
  },
  /** Polling: consulta só o banco local. */
  getPixCharge(pixChargeId: string) {
    // Polling do Pix: consulta o servidor a cada chamada, sem snapshot antigo.
    return requestGet(`/api/payments/pix/${pixChargeId}`, (r) => parseJson<PixCharge>(r));
  },
  /** "Já paguei / Verificar": consulta o Mercado Pago na hora. */
  verifyPix(pixChargeId: string) {
    return apiFetch(url(`/api/payments/pix/${pixChargeId}/verify`), { method: "POST", credentials: "include" }).then((r) =>
      parseJson<PixVerifyResult>(r),
    );
  },
  /** Só admin e só em modo Simulator (400 em Live). */
  simulateApprovePix(pixChargeId: string) {
    return apiFetch(url(`/api/payments/pix/${pixChargeId}/simulate-approve`), { method: "POST", credentials: "include" }).then((r) =>
      parseJson<PixVerifyResult>(r),
    );
  },
  /** Só no modo simulador (404 fora dele): expira na hora uma cobrança pendente do próprio jogador. */
  simulateExpirePix(pixChargeId: string) {
    return apiFetch(url(`/api/payments/pix/${pixChargeId}/simulate-expire`), { method: "POST", credentials: "include" }).then((r) =>
      parseJson<PixVerifyResult>(r),
    );
  },
  /** cancellation-fine: gera (ou reaproveita) o Pix da multa. */
  createFinePix(fineId: string) {
    return apiFetch(url(`/api/payments/multas/${fineId}/pix`), { method: "POST", credentials: "include" }).then((r) => parseJson<PixCharge>(r));
  },
  paymentSettings(groupId: string) {
    return cachedGet(`/api/groups/${groupId}/payments/settings`, (r) => parseJson<GatewayStatus>(r));
  },
  updatePaymentSettings(groupId: string, body: {
    defaultMonthlyFee: number;
    defaultMatchDayFee: number;
    pixExpirationMinutes: number;
    defaultPlayerLimit?: number;
    defaultGoalkeeperLimit?: number;
  }) {
    return apiFetch(url(`/api/groups/${groupId}/payments/settings`), {
      method: "PUT",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify(body),
    }).then((r) => parseJson<GatewayStatus>(r));
  },
  matchFees(groupId: string, matchId: string) {
    return cachedGet(`/api/groups/${groupId}/matches/${matchId}/fees`, (r) => parseJson<AdminMatchFee[]>(r));
  },
  updateMatchFee(groupId: string, matchId: string, playerProfileId: string, body: { amount: number; status: string; notes?: string | null }) {
    return apiFetch(url(`/api/groups/${groupId}/matches/${matchId}/fees/${playerProfileId}`), {
      method: "PUT",
      headers: jsonHeaders,
      credentials: "include",
      body: JSON.stringify(body),
    }).then((r) => parseJson<AdminMatchFee>(r));
  },
  /** Multas por cancelamento da rodada (mesma lista das diárias no financeiro do admin). */
  matchFines(groupId: string, matchId: string) {
    return cachedGet(`/api/groups/${groupId}/matches/${matchId}/fines`, (r) => parseJson<AdminFine[]>(r));
  },
  /** Dispensa a multa com motivo (mínimo 3 caracteres); a API cancela os Pix pendentes dela. */
  waiveFine(groupId: string, fineId: string, body: { reason: string }) {
    return send<AdminFine>("POST", `/api/groups/${groupId}/fines/${fineId}/waive`, body);
  },
  pixOverview(groupId: string, filters: { status?: string; kind?: string; year?: number; month?: number; matchId?: string } = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== "") qs.set(k, String(v));
    return cachedGet(`/api/groups/${groupId}/payments/pix?${qs}`, (r) => parseJson<AdminPixOverview>(r));
  },
  reconcilePix(groupId: string) {
    return apiFetch(url(`/api/groups/${groupId}/payments/pix/reconcile`), { method: "POST", credentials: "include" }).then((r) =>
      parseJson<PixReconcileResult>(r),
    );
  },

  // ---------- Notificações e push (contrato 2026-11-26-contrato-api-pwa-notificacoes.md) ----------
  /** Anônima. 503 push_not_configured quando o push está desligado no servidor. */
  vapidPublicKey() {
    // Precisa refletir a indisponibilidade atual do push; 503 não pode virar snapshot antigo.
    return requestGet("/api/notifications/vapid-public-key", (r) => parseJson<VapidPublicKey>(r));
  },
  /** Insere ou atualiza pelo endpoint; chamar a cada início do app com permissão concedida. */
  /**
   * Registra a inscrição para o usuário logado. `expectedUserId` é a conta cuja intenção iniciou a gravação:
   * a API exige que seja a mesma do cookie e, se não for, responde 409 `session_changed` sem gravar nada.
   */
  subscribePush(body: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
    userAgent?: string;
    deviceLabel?: string;
    expectedUserId: string;
  }) {
    return send<{ id: string; isActive: boolean; keyId: string }>("POST", "/api/notifications/subscriptions", body);
  },
  /** 204 mesmo se não existir. */
  /**
   * Remove a inscrição do usuário logado. `expectedUserId` é obrigatório: se não for a conta do cookie, a API
   * responde 409 `session_changed` sem remover nada. 204 também quando não havia inscrição dessa conta.
   */
  async unsubscribePush(endpoint: string, expectedUserId: string): Promise<void> {
    const r = await apiFetch(url("/api/notifications/subscriptions"), {
      method: "DELETE",
      credentials: "include",
      headers: jsonHeaders,
      body: JSON.stringify({ endpoint, expectedUserId }),
    });
    // Só 204 confirma a remoção. Erros viram ApiError; qualquer outro sucesso (200, 202...) também não confirma.
    if (r.status === 204) return;
    await parseJson<unknown>(r);
    throw new ApiError("O servidor não confirmou a remoção da inscrição.", r.status, "unexpected_status", null);
  },
  myNotifications(groupId: string, opts: { before?: string | null; limit?: number } = {}) {
    const key = apiReadKeys.notifications(groupId, opts);
    // 1ª leitura do sino no cold load: o snapshot hidratado pelo bootstrap evita um GET duplicado.
    // Depois disso (e nos ciclos de polling/foco/evento) a leitura sempre vai à rede.
    if (opts.limit === 1 && !opts.before) {
      const cached = getCache.get(key);
      if (cached && isBootstrapFresh(cached) && cached.value != null) {
        cached.freshUntil = undefined;
        return Promise.resolve(cached.value as MyNotifications);
      }
    }
    const generation = cacheGeneration;
    return requestGet(key, (r) => parseJson<MyNotifications>(r)).then((data) => {
      if (generation === cacheGeneration && opts.limit === 1 && !opts.before) storeCache(key, data);
      return data;
    });
  },
  readNotification(id: string) {
    return send<void>("POST", `/api/notifications/${id}/read`);
  },
  readAllNotifications(groupId: string) {
    return send<{ updated: number }>("POST", "/api/notifications/read-all", { groupId });
  },
  adminNotificationSummary(groupId: string) {
    return cachedGet(`/api/groups/${groupId}/admin/notifications/summary`, (r) => parseJson<AdminNotificationSummary>(r));
  },
  /** Não grava nada: só conta destinatários e aparelhos. */
  adminNotificationPreview(groupId: string, body: { audience?: string; quick?: QuickReminderKind }) {
    return send<{ recipients: number; pushDevices: number; matchId: string | null }>("POST", `/api/groups/${groupId}/admin/notifications/preview`, body);
  },
  /** Idempotency-Key: o mesmo valor em reenvios (clique duplo) cria uma campanha só. */
  adminQuickReminder(groupId: string, body: { kind: QuickReminderKind; audience?: "NotResponded" | "AllMembers" }, idempotencyKey: string) {
    return sendWithKey<NotificationCampaign>("POST", `/api/groups/${groupId}/admin/notifications/quick`, body, idempotencyKey);
  },
  adminBroadcast(
    groupId: string,
    body: { audience: BroadcastAudience; title: string; body: string; actionUrl: NotificationActionUrl },
    idempotencyKey: string,
  ) {
    return sendWithKey<NotificationCampaign>("POST", `/api/groups/${groupId}/admin/notifications/broadcast`, body, idempotencyKey);
  },
  adminCampaigns(groupId: string, page = 1, pageSize = 20) {
    return cachedGet(`/api/groups/${groupId}/admin/notifications/campaigns?page=${page}&pageSize=${pageSize}`, (r) =>
      parseJson<{ items: NotificationCampaign[]; total: number }>(r),
    );
  },
};

function sendWithKey<T>(method: string, path: string, body: unknown, idempotencyKey: string) {
  return apiFetch(url(path), {
    method,
    credentials: "include",
    headers: { ...jsonHeaders, "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(body),
  }).then((r) => parseJson<T>(r));
}

// ---------- Tipos de notificação ----------

export type NotificationActionUrl = "/" | "/partida" | "/pagamentos" | "/rankings" | "/perfil";

/** category: MatchOpen | WaitlistPromoted | DrawPublished | MatchCompleted | RegistrationReminder | PaymentReminder | AdminBroadcast */
export type AppNotification = {
  id: string;
  groupId: string;
  category: string;
  title: string;
  body: string;
  actionUrl: NotificationActionUrl;
  matchId: string | null;
  createdAt: string;
  readAt: string | null;
};

export type PushDevice = { id: string; deviceLabel: string | null; createdAt: string; lastSuccessAt: string | null; isActive: boolean; stale: boolean };

export type MyNotifications = {
  items: AppNotification[];
  unreadCount: number;
  nextCursor: string | null;
  /** mode: "Live" | "Simulator" | "Disabled" */
  push: { mode: string; keyId: string | null };
  devices: PushDevice[];
};

export type VapidPublicKey = { publicKey: string; keyId: string };

export type QuickReminderKind = "RegistrationReminder" | "PaymentReminder" | "MatchAvailable";
export type BroadcastAudience = "AllMembers" | "MatchConfirmed" | "PaymentPending";

export type AdminNotificationSummary = {
  membersActive: number;
  membersWithPush: number;
  activeDevices: number;
  sentLast30d: number;
  pushMode: string;
  lastCampaignAt: string | null;
};

export type NotificationCampaign = {
  id: string;
  /** "Automatic" | "AdminQuick" | "AdminBroadcast" */
  source: string;
  category: string;
  audience: string;
  title: string;
  actionUrl: string;
  createdAt: string;
  createdByName: string | null;
  recipientCount: number;
  pushDeviceCount: number;
  /** Aceitos pelo serviço de push ("enviados"); não há confirmação de entrega no aparelho. */
  pushSentCount: number;
  pushFailedCount: number;
};
