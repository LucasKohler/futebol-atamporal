import type { Page } from "@playwright/test";
import type {
  GroupPlayer,
  LiveDay,
  LiveGame,
  LivePlayer,
  LiveStanding,
  MatchDetail,
  MatchSummary,
  MonthlyMember,
  PlayerRole,
  RegistrationPlayer,
  RegistrationWindows,
} from "@/lib/api";
import { createState, GROUP, MATCH, mockApi, type MockState } from "./mock-api";

/**
 * Dados determinísticos da revisão visual de `goleiros-lista-e-seletores`.
 *
 * Reproduzem os protótipos de `.agents/tmp/prototipos/` (04s-G, 04s-H, 04a-G, 09-G e as 4 telas do
 * board de seletores) sem API real: tudo roda em memória sobre `fixtures/mock-api`. Os nomes e
 * números são os mesmos das referências para a comparação lado a lado.
 */

export const GOLEIROS_TIME_ZONE = "America/Sao_Paulo";
export const GOLEIROS_STARTS_AT = "2026-11-26T23:00:00.000Z";
export const GOLEIROS_TITLE = "Pelada de quinta";
export const GOLEIROS_PLAYER_TITLE = "Pelada de Hoje · Quinta Ao Vivo (3 Cores)";
export const GOLEIROS_LOCATION = "Arena Pombal";

const LUCAS7 = "g-lucas7";
const ADMIN_ROSTER = "g-lucas-admin";
const ADMIN_USER = "g-admin-user";
const NETINHO = "g-netinho";

const GK_LABUBONICO = "g-labubonico";
const GK_CARECA = "g-careca";
const GK_ZE = "g-ze";

const FIDELIS = "p-fidelis";
const LABUBONICO = "p-labubonico";
const BOARD_WALLACE = "p-wallace";
const BOARD_GAUCHO = "p-gaucho";
const BOARD_GB = "p-gb";
const BOARD_MARCIO = "p-marcio";
const BOARD_PERDIGAO = "p-perdigao";
const BOARD_PTK = "p-ptk";
const BOARD_THALES = "p-thales";
const BOARD_JUNINHO = "p-juninho";
const BOARD_DUDU = "p-dudu";
const BOARD_RAFA = "p-rafa";
const BOARD_BETO = "p-beto";

export type BoardMode = "goal" | "best" | "keepers" | "states";

type RegSeed = { id: string; name: string; priorityClass: "Monthly" | "Casual"; skillRating: number };

const LINE_CONFIRMED_SEEDS: RegSeed[] = [
  { id: LUCAS7, name: "Lucas 7", priorityClass: "Casual", skillRating: 8.0 },
  { id: ADMIN_ROSTER, name: "Lucas (Admin)", priorityClass: "Monthly", skillRating: 8.2 },
  { id: "g-bruno", name: "Bruno G", priorityClass: "Monthly", skillRating: 7.5 },
  { id: "g-arana", name: "Arana", priorityClass: "Monthly", skillRating: 7.2 },
  { id: "g-yuri", name: "Yuri", priorityClass: "Monthly", skillRating: 7.4 },
  { id: "g-arrasca", name: "Arrasca", priorityClass: "Monthly", skillRating: 7.8 },
  { id: "g-pedro9", name: "Pedro 9", priorityClass: "Casual", skillRating: 7.1 },
  { id: "g-xerife", name: "Xerife", priorityClass: "Monthly", skillRating: 6.8 },
  { id: "g-danilo", name: "Danilo", priorityClass: "Casual", skillRating: 6.9 },
  { id: "g-rustico", name: "Rústico", priorityClass: "Monthly", skillRating: 6.7 },
  { id: "g-veiga", name: "Veiga", priorityClass: "Monthly", skillRating: 7.3 },
  { id: "g-coringa", name: "Coringa", priorityClass: "Casual", skillRating: 6.6 },
];

const LINE_WAITLIST_SEEDS: RegSeed[] = [
  { id: "g-paulinho", name: "Paulinho", priorityClass: "Casual", skillRating: 6.8 },
  { id: "g-andre", name: "André", priorityClass: "Monthly", skillRating: 7.1 },
];

function playerRole(role: PlayerRole): PlayerRole {
  return role;
}

function registration(
  seed: RegSeed,
  status: "Confirmed" | "Waitlisted",
  overrides: Partial<RegistrationPlayer> = {},
): RegistrationPlayer {
  return {
    registrationId: `r-${seed.id}`,
    playerProfileId: seed.id,
    displayName: seed.name,
    status,
    priorityClass: seed.priorityClass,
    waitlistPosition: null,
    skillRating: seed.skillRating,
    enteredAt: "2026-11-24T12:00:00.000Z",
    ...overrides,
  };
}

function lineConfirmed(adminVersion = false): RegistrationPlayer[] {
  return LINE_CONFIRMED_SEEDS.map((seed) =>
    registration(seed, "Confirmed", {
      priorityClass: adminVersion && seed.id === LUCAS7 ? "Monthly" : seed.priorityClass,
      slot: "Line",
    }),
  );
}

function lineWaitlist(): RegistrationPlayer[] {
  return LINE_WAITLIST_SEEDS.map((seed, index) =>
    registration(seed, "Waitlisted", { waitlistPosition: index + 1, slot: "Line" }),
  );
}

function goalkeeperConfirmed(): RegistrationPlayer[] {
  return [
    registration(
      { id: GK_LABUBONICO, name: "LABUBÔNICO", priorityClass: "Monthly", skillRating: 6.0 },
      "Confirmed",
      {
        canPlayGoalkeeper: true,
        primaryRole: playerRole("Goalkeeper"),
        goalkeeperRating: 8.5,
        slot: "Goalkeeper",
      },
    ),
    registration(
      { id: GK_CARECA, name: "CARECA", priorityClass: "Casual", skillRating: 7.0 },
      "Confirmed",
      {
        canPlayGoalkeeper: true,
        primaryRole: playerRole("Line"),
        goalkeeperRating: 7.0,
        slot: "Goalkeeper",
      },
    ),
  ];
}

function goalkeeperWaitlist(): RegistrationPlayer[] {
  return [
    registration(
      { id: GK_ZE, name: "ZÉ DA LUVA", priorityClass: "Casual", skillRating: 5.5 },
      "Waitlisted",
      {
        waitlistPosition: 1,
        canPlayGoalkeeper: true,
        primaryRole: playerRole("Line"),
        goalkeeperRating: 6.0,
        slot: "Goalkeeper",
      },
    ),
  ];
}

function windows(): RegistrationWindows {
  return {
    isConfigured: false,
    monthlyOpensAt: null,
    casualOpensAt: null,
    serverNowUtc: "2026-12-04T15:00:00.000Z",
    myEligibility: "Casual",
    isAdminEarlyBypass: false,
    canJoinNow: true,
    myOpensAt: null,
    reasonCode: null,
  };
}

function matchSummary(overrides: Partial<MatchSummary> = {}): MatchSummary {
  return {
    id: MATCH,
    groupId: GROUP,
    title: GOLEIROS_TITLE,
    startsAt: GOLEIROS_STARTS_AT,
    location: GOLEIROS_LOCATION,
    playerLimit: 14,
    status: "RegistrationOpen",
    notes: null,
    confirmedCount: 12,
    waitlistCount: 2,
    spotsRemaining: 2,
    goalkeeperLimit: 3,
    goalkeeperConfirmedCount: 2,
    goalkeeperWaitlistCount: 1,
    goalkeeperSpotsRemaining: 1,
    ...overrides,
  };
}

function elencoPlayers(): GroupPlayer[] {
  const rows: Array<{
    id: string;
    registeredName: string;
    nickname: string;
    phone: string;
    monthly: boolean;
    line: number;
    canGk: boolean;
    gk: number | null;
    role: PlayerRole;
  }> = [
    { id: GK_LABUBONICO, registeredName: "Labubônico", nickname: "LABUBÔNICO", phone: "11988880001", monthly: true, line: 6.5, canGk: true, gk: 8.5, role: "Goalkeeper" },
    { id: GK_CARECA, registeredName: "Careca", nickname: "CARECA", phone: "11988880002", monthly: false, line: 7.0, canGk: true, gk: 7.0, role: "Line" },
    { id: GK_ZE, registeredName: "Zé da Luva", nickname: "ZÉ DA LUVA", phone: "11988880003", monthly: false, line: 5.5, canGk: true, gk: 6.0, role: "Line" },
    { id: LUCAS7, registeredName: "Lucas 7", nickname: "Lucas 7", phone: "11988880000", monthly: true, line: 8.0, canGk: false, gk: null, role: "Line" },
    { id: "g-bruno", registeredName: "Bruno G", nickname: "Bruno G", phone: "11988880004", monthly: true, line: 7.5, canGk: false, gk: null, role: "Line" },
    { id: "g-arana", registeredName: "Arana", nickname: "Arana", phone: "11988880005", monthly: false, line: 7.2, canGk: false, gk: null, role: "Line" },
    { id: "g-yuri", registeredName: "Yuri", nickname: "Yuri", phone: "11988880006", monthly: true, line: 7.4, canGk: false, gk: null, role: "Line" },
    { id: "g-arrasca", registeredName: "Arrasca", nickname: "Arrasca", phone: "11988880007", monthly: true, line: 7.8, canGk: false, gk: null, role: "Line" },
    { id: "g-pedro9", registeredName: "Pedro 9", nickname: "Pedro 9", phone: "11988880008", monthly: false, line: 7.1, canGk: false, gk: null, role: "Line" },
    { id: "g-xerife", registeredName: "Xerife", nickname: "Xerife", phone: "11988880009", monthly: false, line: 6.8, canGk: false, gk: null, role: "Line" },
    { id: "g-danilo", registeredName: "Danilo", nickname: "Danilo", phone: "11988880010", monthly: false, line: 6.9, canGk: false, gk: null, role: "Line" },
    { id: "g-rustico", registeredName: "Rústico", nickname: "Rústico", phone: "11988880011", monthly: false, line: 6.7, canGk: false, gk: null, role: "Line" },
    { id: "g-veiga", registeredName: "Veiga", nickname: "Veiga", phone: "11988880012", monthly: false, line: 7.3, canGk: false, gk: null, role: "Line" },
    { id: "g-coringa", registeredName: "Coringa", nickname: "Coringa", phone: "11988880013", monthly: false, line: 6.6, canGk: false, gk: null, role: "Line" },
    { id: "g-paulinho", registeredName: "Paulinho", nickname: "Paulinho", phone: "11988880014", monthly: false, line: 6.8, canGk: false, gk: null, role: "Line" },
    { id: "g-andre", registeredName: "André", nickname: "André", phone: "11988880015", monthly: false, line: 7.1, canGk: false, gk: null, role: "Line" },
  ];
  return rows.map((row) => ({
    playerProfileId: row.id,
    registeredName: row.registeredName,
    nickname: row.nickname,
    displayName: row.nickname,
    phone: row.phone,
    isMonthlyMember: row.monthly,
    lineRating: row.line,
    canPlayGoalkeeper: row.canGk,
    goalkeeperRating: row.gk,
    primaryRole: row.role,
  }));
}

function membersFor(players: GroupPlayer[]): MonthlyMember[] {
  return players
    .filter((player) => player.isMonthlyMember)
    .map((player) => ({
      id: `m-${player.playerProfileId}`,
      playerProfileId: player.playerProfileId,
      displayName: player.displayName,
      status: "Active",
      startedAt: "2026-11-01T12:00:00.000Z",
    }));
}

function configureGroup(s: MockState) {
  s.group = {
    ...s.group,
    name: "Futebol Atemporal",
    slug: "futebol-atemporal",
    timeZoneId: GOLEIROS_TIME_ZONE,
  };
  s.notifications = { ...s.notifications, unreadCount: 5 };
}

function setSession(s: MockState, role: "Admin" | "Player", profileId: string, name: string, phone: string) {
  const membership = {
    ...s.user.memberships[0],
    groupName: "Futebol Atemporal",
    groupSlug: "futebol-atemporal",
    role,
  };
  s.user = {
    ...s.user,
    id: role === "Admin" ? "u-admin" : "u-player",
    phone,
    registeredName: name,
    nickname: name,
    displayName: name,
    playerProfileId: profileId,
    primaryRole: playerRole("Line"),
    memberships: [membership],
  };
  s.group = { ...s.group, role };
}

function playerDetail(overrides: Partial<MatchDetail> = {}): MatchDetail {
  return {
    match: matchSummary(),
    myStatus: "Confirmed",
    myWaitlistPosition: null,
    mySlot: "Line",
    canPlayGoalkeeper: true,
    primaryRole: playerRole("Line"),
    confirmed: lineConfirmed(),
    waitlist: lineWaitlist(),
    goalkeeperConfirmed: goalkeeperConfirmed(),
    goalkeeperWaitlist: goalkeeperWaitlist(),
    version: 4,
    groupTimeZoneId: GOLEIROS_TIME_ZONE,
    registrationWindows: windows(),
    leaveFineAmount: 15,
    ...overrides,
  };
}

/** 04s-G · jogador na lista de linha, apto para o gol, com goleiros confirmados e fila própria. */
export function createJogadorListaGoleirosState(): MockState {
  const s = createState({ authenticated: true });
  configureGroup(s);
  setSession(s, "Player", LUCAS7, "Lucas 7", "11988880000");
  s.draw = null;
  s.matches = [];
  s.players = elencoPlayers();
  s.members = membersFor(s.players);
  s.match = playerDetail({ match: matchSummary({ title: GOLEIROS_PLAYER_TITLE }) });
  return s;
}

/** 04s-H · jogador sem aptidão para o gol vê a lista de goleiros bloqueada com aviso âmbar. */
export function createJogadorSemAptidaoState(): MockState {
  const s = createState({ authenticated: true });
  configureGroup(s);
  setSession(s, "Player", NETINHO, "Netinho", "11988880099");
  s.draw = null;
  s.matches = [];
  s.players = elencoPlayers();
  s.members = membersFor(s.players);
  s.match = playerDetail({
    match: matchSummary({ title: GOLEIROS_PLAYER_TITLE }),
    myStatus: null,
    myWaitlistPosition: null,
    mySlot: null,
    canPlayGoalkeeper: false,
    leaveFineAmount: null,
  });
  return s;
}

/** 04a-G · admin na partida, aba Goleiros, contadores reais e falta de goleiro. */
export function createAdminPartidaState(): MockState {
  const s = createState({ authenticated: true });
  configureGroup(s);
  setSession(s, "Admin", ADMIN_USER, "Admin", "11988880999");
  s.draw = null;
  s.matches = [];
  s.players = [
    ...elencoPlayers(),
    {
      playerProfileId: FIDELIS,
      registeredName: "Fidelis",
      nickname: "Fidelis",
      displayName: "Fidelis",
      phone: "11988880016",
      isMonthlyMember: false,
      lineRating: 7.0,
      canPlayGoalkeeper: true,
      goalkeeperRating: 6.5,
      primaryRole: playerRole("Line"),
    },
  ];
  s.members = membersFor(s.players);
  s.match = playerDetail({
    myStatus: null,
    myWaitlistPosition: null,
    mySlot: null,
    canPlayGoalkeeper: false,
    primaryRole: null,
    confirmed: lineConfirmed(true),
    version: 7,
    leaveFineAmount: null,
  });
  return s;
}

/** 09-G · Elenco & Notas com LABUBÔNICO aberto e os selos de função/fila nos fechados. */
export function createElencoFuncaoState(): MockState {
  const s = createState({ authenticated: true });
  configureGroup(s);
  setSession(s, "Admin", ADMIN_USER, "Admin", "11988880999");
  s.draw = null;
  s.matches = [];
  s.players = elencoPlayers();
  s.members = membersFor(s.players);
  return s;
}

function boardTeams(includeBlack: boolean): LiveDay["teams"] {
  const teams: LiveDay["teams"] = [
    { id: "t-1", name: "Time 1", color: "Verde" },
    { id: "t-2", name: "Time 2", color: "Laranja" },
    { id: "t-3", name: "Time 3", color: "Vermelho" },
  ];
  if (includeBlack) teams.push({ id: "t-4", name: "Time 4", color: "Preto" });
  return teams;
}

type BoardPlayerSeed = { id: string; name: string; teamId: string; goalkeeper: boolean };

function boardSeeds(): BoardPlayerSeed[] {
  return [
    { id: BOARD_WALLACE, name: "Wallace", teamId: "t-1", goalkeeper: false },
    { id: FIDELIS, name: "Fidelis", teamId: "t-1", goalkeeper: false },
    { id: BOARD_GAUCHO, name: "Gaúcho", teamId: "t-1", goalkeeper: false },
    { id: BOARD_GB, name: "GB", teamId: "t-1", goalkeeper: false },
    { id: BOARD_MARCIO, name: "Márcio", teamId: "t-1", goalkeeper: true },
    { id: BOARD_PERDIGAO, name: "Perdigão", teamId: "t-1", goalkeeper: false },
    { id: BOARD_PTK, name: "PTK", teamId: "t-1", goalkeeper: false },
    { id: BOARD_THALES, name: "Thales", teamId: "t-1", goalkeeper: false },
    { id: LABUBONICO, name: "LABUBÔNICO", teamId: "t-2", goalkeeper: true },
    { id: BOARD_JUNINHO, name: "Juninho", teamId: "t-2", goalkeeper: false },
    { id: BOARD_DUDU, name: "Dudu", teamId: "t-3", goalkeeper: false },
    { id: BOARD_RAFA, name: "Rafa", teamId: "t-3", goalkeeper: true },
    { id: BOARD_BETO, name: "Beto", teamId: "t-4", goalkeeper: true },
  ];
}

const BEST_BOARD_ORDER = [
  FIDELIS,
  LABUBONICO,
  BOARD_WALLACE,
  BOARD_GAUCHO,
  BOARD_GB,
  BOARD_JUNINHO,
  BOARD_DUDU,
  BOARD_BETO,
];

function orderedBoardSeeds(mode: BoardMode): BoardPlayerSeed[] {
  const all = boardSeeds();
  const byId = new Map(all.map((seed) => [seed.id, seed]));
  const order =
    mode === "goal"
      ? [
          BOARD_WALLACE, FIDELIS, BOARD_GAUCHO, BOARD_GB, BOARD_MARCIO, BOARD_PERDIGAO, BOARD_PTK, BOARD_THALES,
          LABUBONICO, BOARD_JUNINHO, BOARD_DUDU, BOARD_RAFA,
        ]
      : mode === "best"
        ? BEST_BOARD_ORDER
        : [
            FIDELIS, LABUBONICO, BOARD_WALLACE, BOARD_GAUCHO, BOARD_MARCIO, BOARD_JUNINHO, BOARD_DUDU,
            BOARD_RAFA, BOARD_BETO, BOARD_GB, BOARD_PERDIGAO, BOARD_PTK, BOARD_THALES,
          ];
  return order.map((id) => byId.get(id)).filter((seed): seed is BoardPlayerSeed => Boolean(seed));
}

function boardLivePlayers(mode: BoardMode): LivePlayer[] {
  return orderedBoardSeeds(mode).map((seed) => ({
    playerProfileId: seed.id,
    displayName: seed.name,
    teamId: seed.teamId,
    present: true,
    playedGoalkeeper: seed.goalkeeper,
    goals: 0,
    ownGoals: 0,
    gamesWon: seed.teamId === "t-1" ? 1 : 0,
    gamesWonOnPenalties: 0,
    penaltySaves: 0,
    teamGoalsConceded: null,
    soleGoalkeeperForTeam: seed.goalkeeper,
    photoUrl: null,
  }));
}

function boardStandings(teams: LiveDay["teams"]): LiveStanding[] {
  return teams.map((team) => ({
    teamId: team.id,
    played: team.id === "t-1" || team.id === "t-2" ? 1 : 0,
    wins: team.id === "t-1" ? 1 : 0,
    winsRegular: team.id === "t-1" ? 1 : 0,
    winsPenalties: 0,
    losses: team.id === "t-2" ? 1 : 0,
    goalsFor: team.id === "t-1" ? 1 : 0,
    goalsAgainst: team.id === "t-2" ? 1 : 0,
    isDayLeader: team.id === "t-1",
  }));
}

function boardGame(goalOrder: BoardMode): LiveGame {
  const goals =
    goalOrder === "goal" || goalOrder === "states"
      ? [{ id: "lg-1", playerProfileId: FIDELIS, displayName: "Fidelis", ownGoal: false, teamCreditedId: "t-1" }]
      : [];
  return {
    id: "game-1",
    order: 1,
    status: "Finished",
    homeTeamId: "t-1",
    awayTeamId: "t-2",
    homeScore: goals.length,
    awayScore: 0,
    decidedByPenalties: false,
    goals,
    penaltyWinnerTeamId: null,
    winnerTeamId: "t-1",
    penaltySaves: [],
  };
}

/**
 * As 4 telas do board de seletores (Sleep 1/2/3/4):
 * - goal: autor do gol (Checagem > Editar partida > PlayerSelect);
 * - best: melhores da partida (Fim > multi-select até 3);
 * - keepers: melhores goleiros (Fim > multi-select até 2);
 * - states: estados do CustomSelect (vazio, preenchido, foco, chips, busca sem resultado).
 */
export function createBoardState(mode: BoardMode): MockState {
  const s = createState({ authenticated: true });
  configureGroup(s);
  setSession(s, "Admin", ADMIN_USER, "Admin", "11988880999");
  s.draw = null;
  s.round = null;
  s.matches = [];
  const teams = boardTeams(mode !== "goal");
  const players = boardLivePlayers(mode);
  const day: LiveDay = {
    matchId: MATCH,
    localDate: "2026-12-03",
    matchStatus: "InProgress",
    version: 5,
    teams,
    games: [boardGame(mode)],
    standings: boardStandings(teams),
    players,
    suggestedNext: null,
  };
  s.live = day;
  s.players = players.map((player) => ({
    playerProfileId: player.playerProfileId,
    registeredName: player.displayName,
    nickname: player.displayName,
    displayName: player.displayName,
    phone: "11999990000",
    isMonthlyMember: false,
    lineRating: 7.0,
    canPlayGoalkeeper: player.playedGoalkeeper,
    goalkeeperRating: player.playedGoalkeeper ? 7.0 : null,
    primaryRole: playerRole(player.playedGoalkeeper ? "Goalkeeper" : "Line"),
  }));
  s.members = [];
  s.match = {
    match: matchSummary({
      title: "Pelada de quinta",
      startsAt: "2026-12-03T23:00:00.000Z",
      location: "Arena Central",
      status: "InProgress",
      confirmedCount: players.length,
      waitlistCount: 0,
      spotsRemaining: 0,
      goalkeeperLimit: 4,
      goalkeeperConfirmedCount: players.filter((player) => player.playedGoalkeeper).length,
      goalkeeperWaitlistCount: 0,
      goalkeeperSpotsRemaining: 0,
    }),
    myStatus: null,
    myWaitlistPosition: null,
    confirmed: [],
    waitlist: [],
    goalkeeperConfirmed: [],
    goalkeeperWaitlist: [],
    version: 5,
    groupTimeZoneId: GOLEIROS_TIME_ZONE,
    registrationWindows: windows(),
    leaveFineAmount: null,
  };
  return s;
}

/**
 * Instala a simulação e evita 404 em leituras opcionais (sorteio/rodada) que o app trata como
 * ausência de dado: 200 com `null` mantém o console do navegador limpo na revisão.
 */
export async function mockGoleirosApi(page: Page, state: MockState): Promise<void> {
  await mockApi(page, state);
  await page.route("**/api/**", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/home/bootstrap") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: state.user,
          group: state.group,
          upcoming: state.match ?? null,
          myPayments: null,
          season: null,
          playerHistory: null,
          notifications: state.notifications ?? null,
        }),
      });
    }
    if (!state.draw && /^\/api\/matches\/[^/]+\/draw$/.test(path)) {
      return route.fulfill({ status: 200, contentType: "application/json", body: "null" });
    }
    if (!state.round && /^\/api\/matches\/[^/]+\/result\/round$/.test(path)) {
      return route.fulfill({ status: 200, contentType: "application/json", body: "null" });
    }
    return route.fallback();
  });
}

export { GROUP, MATCH };
