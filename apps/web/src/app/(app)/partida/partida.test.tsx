// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Draw, LiveDay, MatchDetail, MatchSummary, RegistrationPlayer } from "@/lib/api";
import PartidaPage from "./page";

const h = vi.hoisted(() => ({
  session: { current: null as unknown },
  api: {
    upcomingMatch: vi.fn(),
    getMatch: vi.fn(),
    getDraw: vi.fn(),
    getLive: vi.fn(),
    listMatches: vi.fn(),
    joinMatch: vi.fn(),
    leaveMatch: vi.fn(),
    removeRegistration: vi.fn(),
    createMatch: vi.fn(),
    listPlayers: vi.fn(),
    adminEnroll: vi.fn(),
    adjustRegistrationStatus: vi.fn(),
    updateRegistrationWindows: vi.fn(),
    moveWaitlist: vi.fn(),
    waitlistAudit: vi.fn(),
    updateMatch: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/partida",
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div data-testid="app-shell">{children}</div>,
}));

vi.mock("@/lib/useSession", () => ({
  useSession: () => h.session.current,
  matchStatusLabel: (status: string) => {
    const map: Record<string, string> = {
      Draft: "Rascunho",
      RegistrationOpen: "Inscrições abertas",
      RegistrationClosed: "Inscrições encerradas",
      Drawn: "Times sorteados",
      InProgress: "Em andamento",
      AwaitingClose: "Aguardando fechamento",
      Completed: "Concluída",
      Cancelled: "Cancelada",
    };
    return map[status] ?? status;
  },
  registrationStatusLabel: (status: string | null | undefined) => {
    if (!status) return "Não inscrito";
    const map: Record<string, string> = { Confirmed: "Confirmado", Waitlisted: "Na fila", Withdrawn: "Desistiu", Removed: "Removido" };
    return map[status] ?? status;
  },
}));

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  api: h.api,
}));

const user = {
  id: "u1",
  phone: "11988880000",
  registeredName: "Lucas Silva",
  nickname: "Lucas 7",
  displayName: "Lucas 7",
  playerProfileId: "p1",
  memberships: [{ groupId: "g1", groupName: "Pelada", groupSlug: "pelada", role: "Player", status: "Active" }],
};

const group = { id: "g1", name: "Pelada", slug: "pelada", timeZoneId: "America/Sao_Paulo", role: "Player" };

const baseDetail: MatchDetail = {
  match: {
    id: "m1",
    groupId: "g1",
    title: "Pelada de Hoje",
    startsAt: "2026-11-26T23:00:00Z",
    location: "Arena Pombal",
    playerLimit: 18,
    status: "RegistrationOpen",
    confirmedCount: 18,
    waitlistCount: 1,
    spotsRemaining: 0,
  },
  myStatus: "Confirmed",
  myWaitlistPosition: null,
  confirmed: [
    { registrationId: "r1", playerProfileId: "p1", displayName: "Lucas 7", status: "Confirmed", priorityClass: "Monthly", waitlistPosition: null, skillRating: null },
    { registrationId: "r2", playerProfileId: "p2", displayName: "Bruno G", status: "Confirmed", priorityClass: "Casual", waitlistPosition: null, skillRating: null },
  ],
  waitlist: [
    { registrationId: "r3", playerProfileId: "p3", displayName: "Arana", status: "Waitlisted", priorityClass: "Casual", waitlistPosition: 1, skillRating: null },
  ],
  version: 1,
  groupTimeZoneId: "America/Sao_Paulo",
  leaveFineAmount: null,
};

const goalkeeperConfirmed: RegistrationPlayer[] = [
  { registrationId: "g1", playerProfileId: "p4", displayName: "LABUBÔNICO", status: "Confirmed", priorityClass: "Casual", waitlistPosition: null, skillRating: null, canPlayGoalkeeper: true, primaryRole: "Goalkeeper", slot: "Goalkeeper" },
  { registrationId: "g2", playerProfileId: "p5", displayName: "CARECA", status: "Confirmed", priorityClass: "Monthly", waitlistPosition: null, skillRating: null, canPlayGoalkeeper: true, primaryRole: "Line", slot: "Goalkeeper" },
];

const goalkeeperWaitlist: RegistrationPlayer[] = [
  { registrationId: "g3", playerProfileId: "p6", displayName: "ZÉ DA LUVA", status: "Waitlisted", priorityClass: "Casual", waitlistPosition: 1, skillRating: null, canPlayGoalkeeper: true, primaryRole: "Line", slot: "Goalkeeper" },
];

const gkLineDetail: MatchDetail = {
  ...baseDetail,
  canPlayGoalkeeper: true,
  primaryRole: "Line",
  mySlot: "Line",
  confirmed: [
    { ...baseDetail.confirmed[0], priorityClass: "Casual" },
    baseDetail.confirmed[1],
  ],
  goalkeeperConfirmed,
  goalkeeperWaitlist,
  match: {
    ...baseDetail.match,
    goalkeeperLimit: 3,
    goalkeeperConfirmedCount: 2,
    goalkeeperWaitlistCount: 1,
    goalkeeperSpotsRemaining: 1,
  },
};

const fullGoalkeeperFineDetail: MatchDetail = {
  ...gkLineDetail,
  leaveFineAmount: 15,
  goalkeeperConfirmed: [
    ...goalkeeperConfirmed,
    {
      registrationId: "g4",
      playerProfileId: "p7",
      displayName: "MURALHA",
      status: "Confirmed",
      priorityClass: "Casual",
      waitlistPosition: null,
      skillRating: null,
      canPlayGoalkeeper: true,
      primaryRole: "Goalkeeper",
      slot: "Goalkeeper",
    },
  ],
  match: {
    ...gkLineDetail.match,
    goalkeeperLimit: 3,
    goalkeeperConfirmedCount: 3,
    goalkeeperSpotsRemaining: 0,
  },
};

const gkToFullLineFineDetail: MatchDetail = {
  ...gkLineDetail,
  mySlot: "Goalkeeper",
  leaveFineAmount: 15,
  confirmed: gkLineDetail.confirmed.filter((p) => p.playerProfileId !== "p1"),
  goalkeeperConfirmed: [
    ...goalkeeperConfirmed,
    { ...gkLineDetail.confirmed[0], status: "Confirmed", primaryRole: "Line", slot: "Goalkeeper" },
  ],
};

const freeGoalkeeperFineDetail: MatchDetail = {
  ...gkLineDetail,
  leaveFineAmount: 15,
  goalkeeperWaitlist: [],
  match: {
    ...gkLineDetail.match,
    goalkeeperWaitlistCount: 0,
  },
};

const registrationWindows = {
  isConfigured: true,
  monthlyOpensAt: "2026-11-25T20:00:00Z",
  casualOpensAt: "2026-11-26T20:00:00Z",
  serverNowUtc: "2026-11-26T21:00:00Z",
  myEligibility: "Monthly" as const,
  isAdminEarlyBypass: false,
  canJoinNow: true,
  myOpensAt: null,
  reasonCode: null,
};

const adminLineConfirmed: RegistrationPlayer[] = Array.from({ length: 12 }, (_, index) => ({
  registrationId: `al${index + 1}`,
  playerProfileId: index === 0 ? "p1" : `alp${index + 1}`,
  displayName: index === 0 ? "Lucas 7" : `Linha ${index + 1}`,
  status: "Confirmed",
  priorityClass: index % 2 === 0 ? "Monthly" : "Casual",
  waitlistPosition: null,
  skillRating: 7,
}));

const adminLineWaitlist: RegistrationPlayer[] = [
  { registrationId: "aw1", playerProfileId: "ap1", displayName: "Nando", status: "Waitlisted", priorityClass: "Casual", waitlistPosition: 1, skillRating: null },
  { registrationId: "aw2", playerProfileId: "ap2", displayName: "Otávio", status: "Waitlisted", priorityClass: "Casual", waitlistPosition: 2, skillRating: null },
];

const adminGoalkeeperConfirmed: RegistrationPlayer[] = [
  { registrationId: "ag1", playerProfileId: "p4", displayName: "LABUBÔNICO", status: "Confirmed", priorityClass: "Casual", waitlistPosition: null, skillRating: null, canPlayGoalkeeper: true, primaryRole: "Goalkeeper", slot: "Goalkeeper", goalkeeperRating: 8.5 },
  { registrationId: "ag2", playerProfileId: "p5", displayName: "CARECA", status: "Confirmed", priorityClass: "Monthly", waitlistPosition: null, skillRating: 7, canPlayGoalkeeper: true, primaryRole: "Line", slot: "Goalkeeper", goalkeeperRating: 7 },
];

const adminGoalkeeperWaitlist: RegistrationPlayer[] = [
  { registrationId: "agw1", playerProfileId: "p6", displayName: "ZÉ DA LUVA", status: "Waitlisted", priorityClass: "Casual", waitlistPosition: 1, skillRating: null, canPlayGoalkeeper: true, primaryRole: "Line", slot: "Goalkeeper", goalkeeperRating: 6 },
];

const adminRegistrationDetail: MatchDetail = {
  ...baseDetail,
  confirmed: adminLineConfirmed,
  waitlist: adminLineWaitlist,
  goalkeeperConfirmed: adminGoalkeeperConfirmed,
  goalkeeperWaitlist: adminGoalkeeperWaitlist,
  version: 7,
  registrationWindows,
  match: {
    ...baseDetail.match,
    playerLimit: 14,
    confirmedCount: 12,
    waitlistCount: 2,
    spotsRemaining: 2,
    goalkeeperLimit: 3,
    goalkeeperConfirmedCount: 2,
    goalkeeperWaitlistCount: 1,
    goalkeeperSpotsRemaining: 1,
  },
};

const gkWindowNoticeDetail: MatchDetail = {
  ...gkToFullLineFineDetail,
  leaveFineAmount: null,
  registrationWindows: {
    isConfigured: true,
    monthlyOpensAt: "2026-11-20T12:00:00Z",
    casualOpensAt: "2026-11-25T12:00:00Z",
    serverNowUtc: "2026-11-24T12:00:00Z",
    myEligibility: "Casual",
    isAdminEarlyBypass: false,
    canJoinNow: false,
    myOpensAt: "2026-11-25T12:00:00Z",
    reasonCode: "CASUAL_WINDOW_NOT_OPEN",
  },
};

const draw: Draw = {
  id: "d1",
  matchId: "m1",
  seed: "s1",
  status: "Confirmed",
  teamCount: 3,
  algorithmVersion: "v1",
  isLegacy: false,
  createdAt: "2026-11-26T20:00:00Z",
  confirmedAt: "2026-11-26T20:05:00Z",
  strengthDelta: 0,
  lineAverageSpread: 0,
  lineSumSpread: 0,
  lineCountSpread: 0,
  totalCountSpread: 0,
  goalkeepersAssigned: 3,
  goalkeeperSpread: 0,
  warnings: [],
  blockers: [],
  rosterChanged: false,
  rosterChanges: [],
  canConfirm: false,
  isLocked: true,
  teams: [
    {
      id: "t1",
      name: "Time Laranja",
      color: "Laranja",
      sortOrder: 1,
      lineCount: 2,
      lineSum: 14,
      lineAverage: 7,
      goalkeeperName: "Muralha",
      goalkeeperRating: 8,
      totalSkill: 22,
      members: [
        { playerProfileId: "p2", displayName: "Bruno G", role: "Line", skillRating: 7, goalkeeperRating: null },
        { playerProfileId: "p4", displayName: "Muralha", role: "Goalkeeper", skillRating: null, goalkeeperRating: 8 },
      ],
    },
    {
      id: "t2",
      name: "Time Preto",
      color: "Preto",
      sortOrder: 2,
      lineCount: 2,
      lineSum: 14,
      lineAverage: 7,
      goalkeeperName: "Marcão",
      goalkeeperRating: 8,
      totalSkill: 22,
      members: [
        { playerProfileId: "p5", displayName: "Marcão", role: "Goalkeeper", skillRating: null, goalkeeperRating: 8 },
        { playerProfileId: "p6", displayName: "Arrasca", role: "Line", skillRating: 7, goalkeeperRating: null },
      ],
    },
    {
      id: "t3",
      name: "Time Verde",
      color: "Verde",
      sortOrder: 3,
      lineCount: 2,
      lineSum: 14,
      lineAverage: 7,
      goalkeeperName: "Gigante",
      goalkeeperRating: 8,
      totalSkill: 22,
      members: [
        { playerProfileId: "p7", displayName: "Gigante", role: "Goalkeeper", skillRating: null, goalkeeperRating: 8 },
        { playerProfileId: "p8", displayName: "Veiga", role: "Line", skillRating: 7, goalkeeperRating: null },
      ],
    },
  ],
};

const liveDay: LiveDay = {
  matchId: "m1",
  localDate: "2026-11-26",
  matchStatus: "InProgress",
  version: 2,
  teams: [
    { id: "t1", name: "Time Laranja", color: "Laranja" },
    { id: "t2", name: "Time Preto", color: "Preto" },
    { id: "t3", name: "Time Verde", color: "Verde" },
  ],
  games: [
    {
      id: "g1",
      order: 1,
      status: "Finished",
      homeTeamId: "t1",
      awayTeamId: "t2",
      homeScore: 2,
      awayScore: 1,
      decidedByPenalties: false,
      goals: [],
      penaltyWinnerTeamId: null,
      winnerTeamId: "t1",
      penaltySaves: [],
    },
  ],
  standings: [
    { teamId: "t1", played: 1, wins: 1, winsRegular: 1, winsPenalties: 0, losses: 0, goalsFor: 2, goalsAgainst: 1, isDayLeader: true },
    { teamId: "t2", played: 1, wins: 0, winsRegular: 0, winsPenalties: 0, losses: 1, goalsFor: 1, goalsAgainst: 2, isDayLeader: false },
    { teamId: "t3", played: 0, wins: 0, winsRegular: 0, winsPenalties: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, isDayLeader: false },
  ],
  players: [],
  suggestedNext: null,
};

type Setup = { detail?: MatchDetail; draw?: Draw | null; live?: LiveDay | null; admin?: boolean };

function setup({ detail = baseDetail, draw: drawValue = null, live = null, admin = false }: Setup = {}) {
  const currentUser = admin
    ? { ...user, memberships: [{ ...user.memberships[0], role: "Admin" }] }
    : user;
  h.session.current = { user: currentUser, group, loading: false, error: null, isAdmin: admin, refresh: vi.fn(), applyUser: vi.fn() };
  for (const fn of Object.values(h.api)) fn.mockReset();
  h.api.upcomingMatch.mockResolvedValue(detail);
  h.api.getMatch.mockResolvedValue(detail);
  h.api.getDraw.mockResolvedValue(drawValue);
  h.api.getLive.mockResolvedValue(live);
  h.api.listMatches.mockResolvedValue(admin ? [detail.match] : []);
  h.api.joinMatch.mockResolvedValue(detail);
  h.api.leaveMatch.mockResolvedValue({ ...detail, myStatus: "Withdrawn" });
  h.api.removeRegistration.mockResolvedValue(detail);
  h.api.createMatch.mockResolvedValue(detail.match);
  h.api.listPlayers.mockResolvedValue([]);
  h.api.adminEnroll.mockResolvedValue(detail);
  h.api.adjustRegistrationStatus.mockResolvedValue(detail);
  h.api.updateRegistrationWindows.mockResolvedValue(detail);
  h.api.moveWaitlist.mockResolvedValue(detail);
  h.api.waitlistAudit.mockResolvedValue([]);
  h.api.updateMatch.mockResolvedValue(detail);
}

async function renderPage() {
  render(<PartidaPage />);
  await screen.findByText("Pelada de Hoje");
}

afterEach(cleanup);

describe("Partida do jogador", () => {
  it("sessão carregando: skeleton no formato da partida, sem texto de carregamento", () => {
    setup();
    h.session.current = { ...(h.session.current as object), loading: true };
    render(<PartidaPage />);

    expect(screen.getByRole("status", { name: "Carregando a partida" }).getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText(/Carregando/)).toBeNull();
  });

  it("mostra o cabeçalho, o card da pelada, os confirmados numerados e a fila", async () => {
    setup();
    await renderPage();

    expect(screen.getByText("LISTA DA PARTIDA")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("PRÓXIMA PELADA");
    expect(screen.getByText(/26 de nov\., 20:00 · Arena Pombal/)).toBeTruthy();
    expect(screen.getByText("18/18 vagas · fila 1")).toBeTruthy();
    expect(screen.getByText("Inscrições abertas")).toBeTruthy();
    expect(screen.getByText("Você está na lista de linha · Mensalista")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Atualizar lista" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sair da lista" }).getAttribute("data-variant")).toBe("ghost");

    const confirmed = screen.getByRole("region", { name: "Confirmados (2)" });
    const rows = within(confirmed).getAllByRole("listitem");
    expect(rows[0].textContent).toContain("1.");
    expect(rows[0].textContent).toContain("Lucas 7");
    expect(rows[0].textContent).toContain("Você");
    const name = within(rows[0]).getByText("Lucas 7");
    expect(name.className).toContain("break-words");
    expect(name.className).not.toContain("truncate");
    expect(rows[1].textContent).toContain("2.");
    expect(rows[1].textContent).not.toContain("Você");

    expect(screen.getByRole("heading", { name: "Fila de espera (1)" })).toBeTruthy();
    expect(screen.getByText("Arana")).toBeTruthy();

    const payments = screen.getByRole("link", { name: /Pagamentos & Pix/ });
    expect(payments.getAttribute("href")).toBe("/pagamentos");
    expect(payments.textContent).toContain("A diária é lançada quando o admin fecha a rodada.");
  });

  it("segue o 04s: título branco inteiro e ao vivo, times, pagamentos e fila nesta ordem", async () => {
    setup({
      detail: { ...baseDetail, match: { ...baseDetail.match, status: "InProgress" } },
      draw,
      live: liveDay,
    });
    await renderPage();

    const title = screen.getByRole("heading", { level: 1 });
    expect(title.textContent).toBe("PRÓXIMA PELADA");
    expect(title.querySelector(".text-fg-brand")).toBeNull();
    expect(title.className).toContain("text-fg");

    const teams = await screen.findByRole("heading", { name: "Times da rodada" });
    const live = await screen.findByRole("heading", { name: "Pelada ao vivo" });
    const payments = screen.getByRole("link", { name: /Pagamentos & Pix/ });
    const queue = screen.getByRole("heading", { name: "Fila de espera (1)" });
    expect(live.compareDocumentPosition(teams) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(teams.compareDocumentPosition(payments) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(payments.compareDocumentPosition(queue) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("mostra a fila vazia no estado vazio", async () => {
    setup({
      detail: {
        ...baseDetail,
        waitlist: [],
        match: { ...baseDetail.match, waitlistCount: 0 },
      },
    });
    await renderPage();

    expect(screen.getByRole("heading", { name: "Fila de espera (0)" })).toBeTruthy();
    expect(screen.getByText("Fila vazia")).toBeTruthy();
  });

  it("Atualizar lista recarrega a partida da API", async () => {
    setup();
    await renderPage();
    expect(h.api.upcomingMatch).toHaveBeenCalledTimes(1);

    const refresh = screen.getByRole("button", { name: "Atualizar lista" });
    expect(refresh.querySelector('[data-icon="refresh"]')).toBeTruthy();
    fireEvent.click(refresh);

    await waitFor(() => expect(h.api.upcomingMatch).toHaveBeenCalledTimes(2));
  });

  it("falha na leitura inicial mostra aviso e Tentar de novo recarrega só a partida", async () => {
    setup();
    let resolveRetry: (value: MatchDetail) => void = () => undefined;
    const pending = new Promise<MatchDetail>((resolve) => {
      resolveRetry = resolve;
    });
    h.api.upcomingMatch.mockRejectedValueOnce(new Error("A API demorou para responder. Tente de novo.")).mockReturnValueOnce(pending);
    render(<PartidaPage />);

    expect(await screen.findByText("A API demorou para responder. Tente de novo.")).toBeTruthy();
    expect(screen.queryByText("Nenhuma partida aberta no momento.")).toBeNull();

    const retry = screen.getByRole("button", { name: "Tentar de novo" });
    fireEvent.click(retry);
    await waitFor(() => expect(retry.getAttribute("aria-busy")).toBe("true"));
    expect(h.api.joinMatch).not.toHaveBeenCalled();
    expect(h.api.leaveMatch).not.toHaveBeenCalled();

    resolveRetry(baseDetail);
    expect(await screen.findByText("Pelada de Hoje")).toBeTruthy();
    expect(h.api.upcomingMatch).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });

  it("com a partida em andamento fecha o elenco e esconde Sair da lista", async () => {
    setup({ detail: { ...baseDetail, match: { ...baseDetail.match, status: "InProgress" } } });
    await renderPage();

    expect(screen.getByText("Elenco fechado após o início. Não vai jogar? Avise o admin.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sair da lista" })).toBeNull();
  });

  it("abre a confirmação de saída e informa que não há multa no prazo", async () => {
    setup();
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Sair da lista" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Sair da lista?" });
    expect(within(dialog).getByText("Sua vaga será liberada e o admin será avisado da sua ausência.")).toBeTruthy();
    expect(within(dialog).getByText("Cancelamentos dentro do prazo não geram multa.")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Manter minha vaga" })).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar saída" }));
    await waitFor(() => expect(h.api.leaveMatch).toHaveBeenCalledWith("m1"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("mostra o valor da multa antes de confirmar a saída", async () => {
    setup({ detail: { ...baseDetail, leaveFineAmount: 15 } });
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Sair da lista" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Sair da lista?" });
    expect(within(dialog).getByText("Sair agora gera multa de R$ 15,00")).toBeTruthy();
    expect(within(dialog).queryByText("Cancelamentos dentro do prazo não geram multa.")).toBeNull();
  });

  it("com os times confirmados, jogador comum vê times, pelada ao vivo e fila, sem a lista geral de confirmados", async () => {
    setup({
      detail: { ...baseDetail, match: { ...baseDetail.match, status: "InProgress" } },
      draw,
      live: liveDay,
    });
    await renderPage();

    expect(await screen.findByRole("heading", { name: "Times da rodada" })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Pelada ao vivo" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Fila de espera (1)" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Confirmados (2)" })).toBeNull();
    expect(screen.queryByText("Gerenciar lista geral de confirmados")).toBeNull();
  });

  it("admin com times confirmados e elenco aberto vê a lista geral recolhida em details para remoções excepcionais", async () => {
    setup({
      admin: true,
      detail: { ...baseDetail, match: { ...baseDetail.match, status: "Drawn" } },
      draw,
    });
    await renderPage();

    const summary = await screen.findByText("Gerenciar lista geral de confirmados");
    expect(summary.tagName).toBe("SUMMARY");
    const details = summary.closest("details");
    expect(details).toBeTruthy();
    expect(details!.open).toBe(false);
    expect(within(details!).getByText("Confirmados (2)")).toBeTruthy();
    expect(within(details!).getByText("Lucas 7")).toBeTruthy();
    expect(within(details!).getByText("Bruno G")).toBeTruthy();
  });

  it("antes dos times definidos, a lista geral de confirmados aparece normalmente acima da fila", async () => {
    setup();
    await renderPage();

    const confirmed = screen.getByRole("region", { name: "Confirmados (2)" });
    expect(within(confirmed).getByText("Lucas 7")).toBeTruthy();
    expect(screen.queryByText("Gerenciar lista geral de confirmados")).toBeNull();
    const queue = screen.getByRole("heading", { name: "Fila de espera (1)" });
    expect(confirmed.compareDocumentPosition(queue) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("admin: resposta atrasada do sorteio da partida anterior não substitui os times da partida atual", async () => {
    const detailA = { ...baseDetail, match: { ...baseDetail.match, status: "Drawn" } };
    const detailB = { ...baseDetail, match: { ...baseDetail.match, id: "m2", title: "Partida B", status: "Drawn" } };
    const drawB: Draw = {
      ...draw,
      id: "d2",
      matchId: "m2",
      teams: draw.teams.map((team, index) => ({
        ...team,
        id: `b${index + 1}`,
        name: index === 0 ? "Vermelho" : index === 1 ? "Preto" : "Verde",
        color: index === 0 ? "Vermelho" : index === 1 ? "Preto" : "Verde",
      })),
    };
    setup({ admin: true, detail: detailA });
    let resolveDrawA: (value: Draw) => void = () => undefined;
    const pendingDrawA = new Promise<Draw>((resolve) => {
      resolveDrawA = resolve;
    });
    h.api.listMatches.mockResolvedValue([detailA.match, detailB.match]);
    h.api.getMatch.mockImplementation((matchId: string) => Promise.resolve(matchId === "m2" ? detailB : detailA));
    h.api.getDraw.mockImplementation((matchId: string) => (matchId === "m1" ? pendingDrawA : Promise.resolve(drawB)));
    render(<PartidaPage />);

    const select = await screen.findByRole("combobox", { name: "Partida para administrar" });
    fireEvent.click(select);
    fireEvent.click(within(screen.getByRole("listbox", { name: "Partida para administrar" })).getByRole("option", { name: /Partida B/ }));

    expect(await screen.findByText("Partida B")).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Vermelho" })).toBeTruthy();

    await act(async () => {
      resolveDrawA({ ...draw, matchId: "m1" });
    });
    expect(screen.getByRole("heading", { name: "Vermelho" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Laranja" })).toBeNull();
  });

  it("jogador ignora sorteio de outra partida e mantém a lista geral de confirmados", async () => {
    setup({ draw: { ...draw, matchId: "m2" } });
    await renderPage();

    expect(screen.queryByRole("heading", { name: "Times da rodada" })).toBeNull();
    expect(screen.getByRole("region", { name: "Confirmados (2)" })).toBeTruthy();
  });

  it("admin ignora sorteio de outra partida ao decidir times e lista de confirmados", async () => {
    setup({
      admin: true,
      detail: { ...baseDetail, match: { ...baseDetail.match, status: "InProgress" } },
      draw: { ...draw, matchId: "m2" },
    });
    await renderPage();

    expect(screen.queryByRole("heading", { name: "Times da rodada" })).toBeNull();
    expect(screen.queryByText("Gerenciar lista geral de confirmados")).toBeNull();
    expect(screen.getByRole("region", { name: "Confirmados (2)" })).toBeTruthy();
  });

  it("admin com lista geral oculta não soma confirmados na contagem da busca", async () => {
    setup({
      admin: true,
      detail: { ...baseDetail, match: { ...baseDetail.match, status: "InProgress" } },
      draw,
    });
    await renderPage();

    expect(screen.queryByText("Confirmados (2)")).toBeNull();
    expect(screen.getByText("1 resultado")).toBeTruthy();
    expect(screen.queryByText("3 resultados")).toBeNull();

    fireEvent.change(screen.getByLabelText("Buscar na lista ou fila"), { target: { value: "Lucas" } });
    expect(screen.getByText("0 resultados")).toBeTruthy();
  });

  it("depois do sorteio mostra os 3 times com goleiro e a tabela da pelada ao vivo", async () => {
    setup({
      detail: { ...baseDetail, match: { ...baseDetail.match, status: "InProgress" } },
      draw,
      live: liveDay,
    });
    await renderPage();

    expect(await screen.findByRole("heading", { name: "Times da rodada" })).toBeTruthy();
    const orange = screen.getByRole("heading", { name: "Laranja" }).closest("[data-tone]") as HTMLElement;
    const players = within(orange).getAllByRole("listitem");
    expect(players[0].textContent).toContain("Muralha");
    expect(players[0].textContent).toContain("· gol");

    expect(await screen.findByRole("heading", { name: "Pelada ao vivo" })).toBeTruthy();
    expect(screen.getByText("Vitória no tempo normal ou nos pênaltis vale 1.")).toBeTruthy();
    const table = screen.getByRole("table");
    for (const header of ["Cor", "J", "V", "VP", "D", "SG", "G"]) {
      expect(within(table).getByRole("columnheader", { name: header })).toBeTruthy();
    }
    expect(within(table).getByRole("rowheader", { name: /Laranja/ })).toBeTruthy();
    expect(within(table).getByRole("img", { name: "Líder do dia" })).toBeTruthy();
  });

  it("mantém os atalhos do admin funcionando na mesma tela", async () => {
    setup({ admin: true });
    await renderPage();

    expect(screen.getByText("Partida para administrar")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Gerenciar rodada/ }).getAttribute("href")).toBe("/admin");
  });

  it("admin vê o gerenciar lista no padrão do 04a", async () => {
    setup({ admin: true });
    await renderPage();

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("GERENCIAR LISTA");
    expect(screen.getByText("LISTA").className).toContain("text-fg-brand");
    expect(screen.getByLabelText("Buscar na lista ou fila")).toBeTruthy();

    const pair = screen.getByRole("link", { name: "Aberturas" }).parentElement!;
    expect(pair.className).toContain("grid-cols-2");
    expect(screen.getByRole("link", { name: "Reordenar fila" }).getAttribute("href")).toBe("/admin/fila");
  });

  it("admin vê os estados vazios quando confirmados e fila vêm nulos", async () => {
    const detail = { ...baseDetail, confirmed: null, waitlist: undefined } as unknown as MatchDetail;
    setup({ detail, admin: true });
    h.api.listMatches.mockResolvedValue(null);

    await renderPage();

    expect(screen.getByText("Ninguém confirmado ainda.")).toBeTruthy();
    expect(screen.getByText("Fila vazia")).toBeTruthy();
    expect(screen.queryByText(/Application error/)).toBeNull();
  });

  it("admin sem próxima partida: falha ao listar partidas mostra alerta e Tentar de novo repete só essa leitura", async () => {
    setup({ admin: true });
    h.api.upcomingMatch.mockResolvedValue(null);
    let resolveRetry: (value: MatchSummary[]) => void = () => undefined;
    const pending = new Promise<MatchSummary[]>((resolve) => {
      resolveRetry = resolve;
    });
    h.api.listMatches
      .mockRejectedValueOnce(new Error("A API demorou para responder. Tente de novo."))
      .mockReturnValueOnce(pending);
    render(<PartidaPage />);

    expect(await screen.findByText("A API demorou para responder. Tente de novo.")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("A API demorou para responder. Tente de novo.");
    // Vazio legítimo e criação continuam visíveis: o histórico falhou, a próxima partida não.
    expect(screen.getByText("Nenhuma partida aberta no momento.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Criar partida e abrir lista" })).toBeTruthy();
    expect(h.api.upcomingMatch).toHaveBeenCalledTimes(1);
    expect(h.api.listMatches).toHaveBeenCalledTimes(1);
    expect(h.api.createMatch).not.toHaveBeenCalled();

    const retry = screen.getByRole("button", { name: "Tentar de novo" });
    fireEvent.click(retry);
    await waitFor(() => expect(retry.getAttribute("aria-busy")).toBe("true"));
    expect(h.api.listMatches).toHaveBeenCalledTimes(2);
    expect(h.api.upcomingMatch).toHaveBeenCalledTimes(1);
    expect(h.api.createMatch).not.toHaveBeenCalled();
    expect(h.api.joinMatch).not.toHaveBeenCalled();
    expect(h.api.leaveMatch).not.toHaveBeenCalled();

    resolveRetry([baseDetail.match]);
    expect(await screen.findByText("Partida para administrar")).toBeTruthy();
    expect(screen.queryByText("A API demorou para responder. Tente de novo.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(h.api.listMatches).toHaveBeenCalledTimes(2);
    expect(h.api.upcomingMatch).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Nenhuma partida aberta no momento.")).toBeTruthy();
  });

  it("admin sem próxima partida: retry do histórico que falha de novo mantém o alerta até o sucesso", async () => {
    setup({ admin: true });
    h.api.upcomingMatch.mockResolvedValue(null);
    h.api.listMatches
      .mockRejectedValueOnce(new Error("A API demorou para responder. Tente de novo."))
      .mockRejectedValueOnce(new Error("A API continua sem responder."))
      .mockResolvedValueOnce([baseDetail.match]);
    render(<PartidaPage />);

    expect(await screen.findByText("A API demorou para responder. Tente de novo.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("A API continua sem responder.")).toBeTruthy();
    expect(h.api.upcomingMatch).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Partida para administrar")).toBeTruthy();
    expect(screen.queryByText(/A API (demorou|continua)/)).toBeNull();
    expect(h.api.listMatches).toHaveBeenCalledTimes(3);
    expect(h.api.upcomingMatch).toHaveBeenCalledTimes(1);
    expect(h.api.createMatch).not.toHaveBeenCalled();
  });

  it("admin: troca de grupo com retry em voo descarta a resposta tardia e não mexe no ocupado do grupo novo", async () => {
    setup({ admin: true });
    h.api.upcomingMatch.mockResolvedValue(null);
    const g2Match: MatchSummary = { ...baseDetail.match, id: "m2", groupId: "g2", title: "Partida do outro grupo" };
    let resolveG1Retry: (value: MatchSummary[]) => void = () => undefined;
    let resolveG2Retry: (value: MatchSummary[]) => void = () => undefined;
    let g1Calls = 0;
    let g2Calls = 0;
    h.api.listMatches.mockImplementation((groupId: string): Promise<MatchSummary[]> => {
      if (groupId === "g2") {
        g2Calls += 1;
        if (g2Calls === 1) return Promise.reject(new Error("Erro do grupo novo."));
        return new Promise<MatchSummary[]>((resolve) => {
          resolveG2Retry = resolve;
        });
      }
      g1Calls += 1;
      if (g1Calls === 1) return Promise.reject(new Error("Erro do grupo anterior."));
      return new Promise<MatchSummary[]>((resolve) => {
        resolveG1Retry = resolve;
      });
    });
    const { rerender } = render(<PartidaPage />);

    expect(await screen.findByText("Erro do grupo anterior.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Tentar de novo" }).getAttribute("aria-busy")).toBe("true"));
    expect(g1Calls).toBe(2);

    h.session.current = {
      user: { ...user, memberships: [{ ...user.memberships[0], groupId: "g2", role: "Admin" }] },
      group: { ...group, id: "g2" },
      loading: false,
      error: null,
      isAdmin: true,
      refresh: vi.fn(),
      applyUser: vi.fn(),
    };
    rerender(<PartidaPage />);

    expect(await screen.findByText("Erro do grupo novo.")).toBeTruthy();
    expect(screen.queryByText("Erro do grupo anterior.")).toBeNull();
    expect(g2Calls).toBe(1);

    const retryNovo = screen.getByRole("button", { name: "Tentar de novo" });
    fireEvent.click(retryNovo);
    await waitFor(() => expect(retryNovo.getAttribute("aria-busy")).toBe("true"));
    expect(g2Calls).toBe(2);

    // A resposta do grupo anterior chega depois da troca, com o retry do grupo novo em voo.
    await act(async () => {
      resolveG1Retry([baseDetail.match]);
    });
    expect(screen.getByText("Erro do grupo novo.")).toBeTruthy();
    expect(retryNovo.getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText(/Pelada de Hoje/)).toBeNull();
    expect(screen.queryByText(/Partida do outro grupo/)).toBeNull();

    await act(async () => {
      resolveG2Retry([g2Match]);
    });
    const selector = await screen.findByRole("combobox", { name: "Partida para administrar" });
    expect(selector).toBeTruthy();
    expect(screen.queryByText(/Pelada de Hoje/)).toBeNull();
    expect(screen.queryByText("Erro do grupo novo.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(h.api.createMatch).not.toHaveBeenCalled();
    fireEvent.click(selector);
    expect(screen.getByRole("option", { name: /Partida do outro grupo/ })).toBeTruthy();
  });

  it("admin sem próxima partida e histórico vazio: vazio legítimo sem alerta nem Tentar de novo", async () => {
    setup({ admin: true });
    h.api.upcomingMatch.mockResolvedValue(null);
    h.api.listMatches.mockResolvedValue([]);
    render(<PartidaPage />);

    expect(await screen.findByText("Nenhuma partida aberta no momento.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(screen.getByRole("button", { name: "Criar partida e abrir lista" })).toBeTruthy();
    expect(h.api.listMatches).toHaveBeenCalledTimes(1);
    expect(h.api.upcomingMatch).toHaveBeenCalledTimes(1);
  });

  it("04s-G: jogador apto na lista de linha vê status, CTA de goleiros, aviso e as duas listas", async () => {
    setup({ detail: gkLineDetail });
    await renderPage();

    expect(screen.getByText("Você está na lista de linha · Avulso")).toBeTruthy();
    expect(screen.getByText("Você é apto para o gol: fica em uma lista por vez.")).toBeTruthy();
    const gkButton = screen.getByRole("button", { name: "Entrar na lista de goleiros" });
    expect((gkButton as HTMLButtonElement).disabled).toBe(false);
    expect(gkButton.querySelector('[data-icon="sports_handball"]')).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sair da lista" }).getAttribute("data-variant")).toBe("ghost");

    const line = screen.getByRole("region", { name: "Lista de linha" });
    expect(within(line).getByRole("heading", { name: "LISTA DE LINHA" })).toBeTruthy();
    expect(within(line).getByText("18/18 vagas · fila 1")).toBeTruthy();
    expect(within(line).getByRole("heading", { name: "Confirmados (2)" })).toBeTruthy();
    expect(within(line).getByRole("heading", { name: "Fila de espera (1)" })).toBeTruthy();

    const goalkeepers = screen.getByRole("region", { name: "Lista de goleiros" });
    expect(within(goalkeepers).getByRole("heading", { name: "LISTA DE GOLEIROS" })).toBeTruthy();
    expect(within(goalkeepers).getByText("2/3 vagas · fila 1")).toBeTruthy();
    expect(
      within(goalkeepers).getByText("Uma vaga de goleiro por time (Time 1, 2 e 3). Só entra quem está apto para o gol."),
    ).toBeTruthy();
    expect(within(goalkeepers).getByRole("heading", { name: "Goleiros confirmados (2)" })).toBeTruthy();
    expect(within(goalkeepers).getByRole("heading", { name: "Fila de goleiros (1)" })).toBeTruthy();

    const rows = within(goalkeepers).getAllByRole("listitem");
    expect(rows[0].textContent).toContain("1.");
    expect(rows[0].textContent).toContain("LABUBÔNICO");
    expect(rows[0].textContent).toContain("Goleiro principal");
    expect(rows[1].textContent).toContain("2.");
    expect(rows[1].textContent).toContain("CARECA");
    expect(rows[1].textContent).toContain("Apto para o gol");
    expect(rows[2].textContent).toContain("1");
    expect(rows[2].textContent).toContain("ZÉ DA LUVA");
    expect(rows[2].textContent).toContain("Apto para o gol");

    expect(line.compareDocumentPosition(goalkeepers) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("04s-G: jogador apto na linha entra na lista de goleiros trocando de lista", async () => {
    const switched: MatchDetail = {
      ...gkLineDetail,
      mySlot: "Goalkeeper",
      confirmed: gkLineDetail.confirmed.filter((p) => p.playerProfileId !== "p1"),
      goalkeeperConfirmed: [
        ...goalkeeperConfirmed,
        { ...gkLineDetail.confirmed[0], primaryRole: "Line", slot: "Goalkeeper", status: "Confirmed" },
      ],
      match: { ...gkLineDetail.match, goalkeeperConfirmedCount: 3, goalkeeperSpotsRemaining: 0 },
    };
    setup({ detail: gkLineDetail });
    h.api.joinMatch.mockResolvedValue(switched);
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Entrar na lista de goleiros" }));

    await waitFor(() => expect(h.api.joinMatch).toHaveBeenCalledWith("m1", { slot: "Goalkeeper", switchSlot: true }));
    expect(await screen.findByText("Você está na lista de goleiros · Avulso")).toBeTruthy();
    expect((await screen.findAllByText("Inscrição registrada na lista de goleiros.")).length).toBeGreaterThan(0);
  });

  it("04s-H: jogador sem aptidão vê botão de goleiros bloqueado com cadeado e aviso âmbar", async () => {
    const noGkDetail: MatchDetail = {
      ...baseDetail,
      myStatus: null,
      mySlot: null,
      myWaitlistPosition: null,
      canPlayGoalkeeper: false,
      primaryRole: "Line",
      confirmed: baseDetail.confirmed.filter((p) => p.playerProfileId !== "p1"),
      waitlist: [],
      goalkeeperConfirmed,
      goalkeeperWaitlist,
      match: {
        ...baseDetail.match,
        confirmedCount: 12,
        playerLimit: 14,
        waitlistCount: 2,
        goalkeeperLimit: 3,
        goalkeeperConfirmedCount: 2,
        goalkeeperWaitlistCount: 1,
        goalkeeperSpotsRemaining: 1,
      },
    };
    setup({ detail: noGkDetail });
    await renderPage();

    expect(screen.getByText("Fora da lista")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Entrar na lista" })).toBeTruthy();
    const gkButton = screen.getByRole("button", { name: "Entrar na lista de goleiros" }) as HTMLButtonElement;
    expect(gkButton.disabled).toBe(true);
    expect(gkButton.querySelector('[data-icon="lock"]')).toBeTruthy();

    const note = screen.getByRole("note");
    expect(note.className).toContain("bg-warning-bg");
    const noteText = within(note).getByText(
      "Você não está marcado como apto para o gol. Só o admin muda isso em Elenco & Notas. Fale com ele se quiser jogar no gol.",
    );
    expect(noteText.className).toContain("text-warning");

    const goalkeepers = screen.getByRole("region", { name: "Lista de goleiros" });
    expect(within(goalkeepers).getByRole("heading", { name: "Goleiros confirmados (2)" })).toBeTruthy();
    expect(within(goalkeepers).getByRole("heading", { name: "Fila de goleiros (1)" })).toBeTruthy();
    expect(within(goalkeepers).getByText("LABUBÔNICO")).toBeTruthy();
    expect(within(goalkeepers).getByText("ZÉ DA LUVA")).toBeTruthy();

    fireEvent.click(gkButton);
    expect(h.api.joinMatch).not.toHaveBeenCalled();
  });

  it("jogador com função principal goleiro fora das listas entra na lista de linha normalmente", async () => {
    const outsideDetail: MatchDetail = {
      ...baseDetail,
      myStatus: null,
      mySlot: null,
      myWaitlistPosition: null,
      canPlayGoalkeeper: true,
      primaryRole: "Goalkeeper",
      confirmed: baseDetail.confirmed.filter((p) => p.playerProfileId !== "p1"),
      waitlist: [],
      goalkeeperConfirmed,
      goalkeeperWaitlist,
      match: {
        ...baseDetail.match,
        confirmedCount: 12,
        playerLimit: 14,
        waitlistCount: 2,
        goalkeeperLimit: 3,
        goalkeeperConfirmedCount: 2,
        goalkeeperWaitlistCount: 1,
        goalkeeperSpotsRemaining: 1,
      },
    };
    setup({ detail: outsideDetail });
    await renderPage();

    const lineButton = screen.getByRole("button", { name: "Entrar na lista" });
    expect((lineButton as HTMLButtonElement).disabled).toBe(false);
    const gkButton = screen.getByRole("button", { name: "Entrar na lista de goleiros" }) as HTMLButtonElement;
    expect(gkButton.disabled).toBe(false);

    fireEvent.click(lineButton);
    await waitFor(() => expect(h.api.joinMatch).toHaveBeenCalledWith("m1"));
    expect((await screen.findAllByText("Inscrição registrada.")).length).toBeGreaterThan(0);
  });

  it("volta ao app: quem foi promovido da fila vê a inscrição atual, e não a cópia guardada", async () => {
    const waitlisted: MatchDetail = { ...gkWindowNoticeDetail, myStatus: "Waitlisted", myWaitlistPosition: 1 };
    const promoted: MatchDetail = {
      ...waitlisted,
      myStatus: "Confirmed",
      myWaitlistPosition: null,
      version: (waitlisted.version ?? 0) + 1,
    };
    setup({ detail: waitlisted });
    h.api.getMatch.mockImplementation(async (_id: string, options?: { awaitRevalidation?: boolean }) =>
      options?.awaitRevalidation ? promoted : waitlisted,
    );
    await renderPage();
    expect(screen.queryByText(/Você está na lista de/)).toBeNull();

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(await screen.findByText(/Você está na lista de/)).toBeTruthy();
  });

  it("admin: re-selecionar a opção atual no seletor não prende a tela no skeleton", async () => {
    setup({ admin: true });
    await renderPage();
    const getMatchCalls = h.api.getMatch.mock.calls.length;
    const upcomingCalls = h.api.upcomingMatch.mock.calls.length;

    fireEvent.click(screen.getByRole("combobox", { name: "Partida para administrar" }));
    fireEvent.click(screen.getByRole("option", { name: "Próxima partida" }));

    expect(screen.getByText("Pelada de Hoje")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Carregando a partida" })).toBeNull();
    expect(h.api.getMatch).toHaveBeenCalledTimes(getMatchCalls);
    expect(h.api.upcomingMatch).toHaveBeenCalledTimes(upcomingCalls);
  });

  it("troca para lista de goleiros lotada com multa pede confirmação antes de chamar a API", async () => {
    setup({ detail: fullGoalkeeperFineDetail });
    await renderPage();

    const gkButton = screen.getByRole("button", { name: "Entrar na lista de goleiros" });
    fireEvent.click(gkButton);

    let dialog = await screen.findByRole("alertdialog", { name: "Trocar de lista?" });
    expect(within(dialog).getByText(/Trocar agora gera multa de R\$ 15,00/)).toBeTruthy();
    expect(h.api.joinMatch).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Manter minha vaga" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(h.api.joinMatch).not.toHaveBeenCalled();

    fireEvent.click(gkButton);
    dialog = await screen.findByRole("alertdialog", { name: "Trocar de lista?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar troca" }));

    await waitFor(() => expect(h.api.joinMatch).toHaveBeenCalledWith("m1", { slot: "Goalkeeper", switchSlot: true }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("troca para lista de linha lotada com multa também pede confirmação", async () => {
    setup({ detail: gkToFullLineFineDetail });
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Entrar na lista" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Trocar de lista?" });
    expect(within(dialog).getByText(/Trocar agora gera multa de R\$ 15,00/)).toBeTruthy();
    expect(h.api.joinMatch).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar troca" }));
    await waitFor(() => expect(h.api.joinMatch).toHaveBeenCalledWith("m1", { slot: "Line", switchSlot: true }));
  });

  it("troca para lista de goleiros com vaga livre não pergunta sobre multa", async () => {
    setup({ detail: freeGoalkeeperFineDetail });
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Entrar na lista de goleiros" }));
    await waitFor(() => expect(h.api.joinMatch).toHaveBeenCalledWith("m1", { slot: "Goalkeeper", switchSlot: true }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("troca para lista com vaga livre mas fila pendente com multa pede confirmação", async () => {
    setup({ detail: { ...gkLineDetail, leaveFineAmount: 15 } });
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Entrar na lista de goleiros" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Trocar de lista?" });
    expect(within(dialog).getByText(/Trocar agora gera multa de R\$ 15,00/)).toBeTruthy();
    expect(h.api.joinMatch).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar troca" }));
    await waitFor(() => expect(h.api.joinMatch).toHaveBeenCalledWith("m1", { slot: "Goalkeeper", switchSlot: true }));
  });

  it("jogador confirmado como goleiro vê o aviso da janela com o botão Entrar na lista desabilitado", async () => {
    setup({ detail: gkWindowNoticeDetail });
    await renderPage();

    expect(screen.getByText("Você está na lista de goleiros · Avulso")).toBeTruthy();
    const lineButton = screen.getByRole("button", { name: "Entrar na lista" }) as HTMLButtonElement;
    expect(lineButton.disabled).toBe(true);
    expect(screen.getByText(/A inscrição de diaristas abre em/)).toBeTruthy();
  });

  it("admin: seletor de partida usa CustomSelect em folha, sem select nativo", async () => {
    setup({ admin: true });
    h.api.listMatches.mockResolvedValue([
      baseDetail.match,
      { ...baseDetail.match, id: "m2", title: "Partida B" },
    ]);
    const { container } = render(<PartidaPage />);
    await screen.findByText("Pelada de Hoje");

    expect(container.querySelector("select")).toBeNull();
    const trigger = screen.getByRole("combobox", { name: "Partida para administrar" });
    expect(trigger.getAttribute("aria-haspopup")).toBe("listbox");
    expect(trigger.textContent).toContain("Próxima partida");

    fireEvent.click(trigger);
    const listbox = screen.getByRole("listbox", { name: "Partida para administrar" });
    expect(within(listbox).getByRole("option", { name: /Partida B/ })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("admin: contadores reais somam linha e goleiros e batem com as abas", async () => {
    setup({ admin: true, detail: adminRegistrationDetail });
    await renderPage();

    const confirmedStat = screen.getByText("CONFIRMADOS").parentElement!;
    const freeStat = screen.getByText("LIVRES").parentElement!;
    const queueStat = screen.getByText("NA FILA").parentElement!;
    expect(confirmedStat.textContent).toContain("14");
    expect(freeStat.textContent).toContain("3");
    expect(queueStat.textContent).toContain("3");

    const tablist = screen.getByRole("tablist", { name: "Listas da partida" });
    const lineTab = within(tablist).getByRole("tab", { name: "Linha 12/14 · fila 2" });
    const gkTab = within(tablist).getByRole("tab", { name: "Goleiros 2/3 · fila 1" });
    expect(lineTab.getAttribute("aria-selected")).toBe("true");
    expect(gkTab.getAttribute("aria-selected")).toBe("false");
    expect(screen.getByRole("tabpanel", { name: "Linha 12/14 · fila 2" })).toBeTruthy();
    const linePanel = document.getElementById(lineTab.getAttribute("aria-controls")!)!;
    const gkPanel = document.getElementById(gkTab.getAttribute("aria-controls")!)!;
    expect(linePanel.className).toContain("flex");
    expect(linePanel.className).not.toContain("hidden");
    expect(gkPanel.className).toContain("hidden");
    expect(gkPanel.className).not.toContain("flex");
    expect(gkPanel.hasAttribute("hidden")).toBe(true);

    fireEvent.click(gkTab);
    expect(gkTab.getAttribute("aria-selected")).toBe("true");
    expect(lineTab.getAttribute("aria-selected")).toBe("false");
    expect(screen.getByRole("tabpanel", { name: "Goleiros 2/3 · fila 1" })).toBeTruthy();
    expect(screen.queryByRole("tabpanel", { name: "Linha 12/14 · fila 2" })).toBeNull();
    expect(gkPanel.className).toContain("flex");
    expect(gkPanel.className).not.toContain("hidden");
    expect(linePanel.className).toContain("hidden");
    expect(linePanel.className).not.toContain("flex");
    expect(linePanel.hasAttribute("hidden")).toBe(true);
  });

  it("admin: aba Goleiros mostra aviso âmbar, listas e Inscrever goleiro filtrado a aptos com slot Goalkeeper", async () => {
    const semAptidao = { playerProfileId: "p9", registeredName: "Caio", nickname: null, displayName: "Caio", phone: "11999990000", isMonthlyMember: false, lineRating: 6, canPlayGoalkeeper: false, goalkeeperRating: null };
    const apto = { playerProfileId: "p10", registeredName: "Goleiro Novo", nickname: null, displayName: "Goleiro Novo", phone: "11999990001", isMonthlyMember: false, lineRating: 5, canPlayGoalkeeper: true, goalkeeperRating: 7 };
    setup({ admin: true, detail: adminRegistrationDetail });
    h.api.listPlayers.mockResolvedValue([semAptidao, apto]);
    h.api.adminEnroll.mockResolvedValue(adminRegistrationDetail);
    await renderPage();

    fireEvent.click(screen.getByRole("tab", { name: "Goleiros 2/3 · fila 1" }));

    const warning = screen.getByRole("note");
    expect(warning.className).toContain("bg-warning-bg");
    expect(warning.textContent).toContain("Falta 1 goleiro para os 3 times");
    expect(screen.getByRole("heading", { name: "Goleiros confirmados (2)" })).toBeTruthy();
    expect(screen.getByText("LABUBÔNICO")).toBeTruthy();
    expect(screen.getByText("CARECA")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Fila de goleiros (1)" })).toBeTruthy();
    expect(screen.getByText("ZÉ DA LUVA")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Inscrever goleiro" }));
    const dialog = await screen.findByRole("dialog", { name: "Inscrever goleiro por exceção" });
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.querySelector("select")).toBeNull();

    fireEvent.click(within(dialog).getByRole("combobox", { name: "Membro do grupo" }));
    const listbox = screen.getByRole("listbox", { name: "Membro do grupo" });
    expect(within(listbox).queryByRole("option", { name: "Caio" })).toBeNull();
    fireEvent.click(within(listbox).getByRole("option", { name: "Goleiro Novo" }));
    fireEvent.change(within(dialog).getByLabelText(/Motivo/), { target: { value: "Goleiro confirmado de última hora" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(h.api.adminEnroll).toHaveBeenCalledTimes(1));
    expect(h.api.adminEnroll).toHaveBeenCalledWith("m1", {
      reason: "Goleiro confirmado de última hora",
      expectedVersion: 7,
      playerProfileId: "p10",
      placement: "Auto",
      targetWaitlistPosition: undefined,
      demotePlayerProfileId: undefined,
      slot: "Goalkeeper",
    });
  });

  it("admin: move goleiro confirmado para a fila de goleiros com confirmação", async () => {
    setup({ admin: true, detail: adminRegistrationDetail });
    await renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "Goleiros 2/3 · fila 1" }));

    fireEvent.click(screen.getByRole("button", { name: "Ações para LABUBÔNICO" }));
    fireEvent.click(screen.getByRole("button", { name: "Mover para a fila" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Mover LABUBÔNICO para a fila?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mover para a fila" }));

    await waitFor(() => expect(h.api.adjustRegistrationStatus).toHaveBeenCalledTimes(1));
    expect(h.api.adjustRegistrationStatus).toHaveBeenCalledWith("m1", "p4", {
      reason: "Movido para a fila pelo admin na lista da partida.",
      expectedVersion: 7,
      targetStatus: "Waitlisted",
      promoteNext: true,
    });
  });

  it("admin: remove goleiro confirmado com confirmação", async () => {
    setup({ admin: true, detail: adminRegistrationDetail });
    await renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "Goleiros 2/3 · fila 1" }));

    fireEvent.click(screen.getByRole("button", { name: "Ações para CARECA" }));
    fireEvent.click(screen.getByRole("button", { name: "Remover" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Remover CARECA?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remover" }));

    await waitFor(() => expect(h.api.removeRegistration).toHaveBeenCalledWith("m1", "p5"));
  });

  it("admin: criar partida sem editar limites omite playerLimit e goalkeeperLimit", async () => {
    setup({ admin: true, detail: baseDetail });
    h.api.upcomingMatch.mockResolvedValue(null);
    h.api.listMatches.mockResolvedValue([]);
    render(<PartidaPage />);
    await screen.findByText("Nenhuma partida aberta no momento.");

    const playerLimit = screen.getByLabelText("Limite") as HTMLInputElement;
    const gkLimit = screen.getByLabelText("Limite de goleiros") as HTMLInputElement;
    expect(playerLimit.value).toBe("");
    expect(playerLimit.placeholder).toBe("Padrão do grupo");
    expect(gkLimit.value).toBe("");
    expect(gkLimit.placeholder).toBe("Padrão do grupo");

    fireEvent.click(screen.getByRole("button", { name: "Criar partida e abrir lista" }));
    await waitFor(() => expect(h.api.createMatch).toHaveBeenCalledTimes(1));
    const payload = h.api.createMatch.mock.calls[0][0];
    expect(payload).toEqual(expect.objectContaining({ groupId: "g1", openRegistrations: true }));
    expect(payload).not.toHaveProperty("playerLimit");
    expect(payload).not.toHaveProperty("goalkeeperLimit");
  });

  it("admin: criar partida envia playerLimit e goalkeeperLimit quando preenchidos", async () => {
    setup({ admin: true, detail: baseDetail });
    h.api.upcomingMatch.mockResolvedValue(null);
    h.api.listMatches.mockResolvedValue([]);
    render(<PartidaPage />);
    await screen.findByText("Nenhuma partida aberta no momento.");

    fireEvent.change(screen.getByLabelText("Limite"), { target: { value: "15" } });
    fireEvent.change(screen.getByLabelText("Limite de goleiros"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar partida e abrir lista" }));
    await waitFor(() => expect(h.api.createMatch).toHaveBeenCalledTimes(1));
    expect(h.api.createMatch).toHaveBeenCalledWith(expect.objectContaining({ playerLimit: 15, goalkeeperLimit: 5 }));
  });
});
