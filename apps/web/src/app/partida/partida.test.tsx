// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Draw, LiveDay, MatchDetail } from "@/lib/api";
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
}

async function renderPage() {
  render(<PartidaPage />);
  await screen.findByText("Pelada de Hoje");
}

afterEach(cleanup);

describe("Partida do jogador", () => {
  it("mostra o cabeçalho, o card da pelada, os confirmados numerados e a fila", async () => {
    setup();
    await renderPage();

    expect(screen.getByText("LISTA DA PARTIDA")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("PRÓXIMA PELADA");
    expect(screen.getByText(/26 de nov\., 20:00 · Arena Pombal/)).toBeTruthy();
    expect(screen.getByText("18/18 vagas · fila 1")).toBeTruthy();
    expect(screen.getByText("Inscrições abertas")).toBeTruthy();
    expect(screen.getByText("Mensalista")).toBeTruthy();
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
    expect(payments.textContent).toContain("A diária desta pelada é lançada quando o admin fecha a rodada.");
  });

  it("segue o 04s: título branco inteiro e times, tabela, pagamentos e fila nesta ordem", async () => {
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
    expect(teams.compareDocumentPosition(live) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(live.compareDocumentPosition(payments) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
});
