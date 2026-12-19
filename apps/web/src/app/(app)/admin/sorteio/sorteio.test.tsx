// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/sorteio", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/useSession", () => {
  const session = {
    user: { id: "u1", displayName: "Admin", memberships: [] },
    group: { id: "g1", timeZoneId: "America/Sao_Paulo" },
    loading: false,
    isAdmin: true,
  };
  return { useSession: () => session, matchStatusLabel: () => "Inscrições encerradas" };
});
vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/components/pwa/InstallAppBanner", () => ({ InstallAppBanner: () => null }));

const api = vi.hoisted(() => ({
  upcomingMatch: vi.fn(),
  getDraw: vi.fn(),
  getMatch: vi.fn(),
  createDraw: vi.fn(),
  createManualDraw: vi.fn(),
  updateDrawRoster: vi.fn(),
  updateDrawColors: vi.fn(),
  getTeamColors: vi.fn(),
  updateTeamColors: vi.fn(),
  confirmDraw: vi.fn(),
  swapPlayers: vi.fn(),
  transitionMatch: vi.fn(),
  readNotification: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api }));

import SorteioPage from "./page";

type Member = { playerProfileId: string; displayName: string; role: string; skillRating: number | null; goalkeeperRating: number | null };

const COLORS = ["Vermelho", "Verde", "Laranja", "Preto"];
const DEFAULT_ACTIVE_COLORS = ["Vermelho", "Verde", "Laranja"];

const member = (id: string, displayName: string, role: "Goalkeeper" | "Line", rating: number): Member => ({
  playerProfileId: id,
  displayName,
  role,
  skillRating: role === "Line" ? rating : null,
  goalkeeperRating: role === "Goalkeeper" ? rating : null,
});

function teams(colors: (string | null)[] = [null, null, null]) {
  return [
    {
      id: "t1",
      name: "Time 1",
      color: colors[0] ?? null,
      sortOrder: 0,
      lineCount: 4,
      lineSum: 24,
      lineAverage: 6,
      goalkeeperName: "Diego",
      goalkeeperRating: 7,
      members: [member("diego", "Diego", "Goalkeeper", 7), member("ana", "Ana", "Line", 6), member("bruno", "Bruno", "Line", 6), member("caio", "Caio", "Line", 6), member("duda", "Duda", "Line", 6)],
      totalSkill: 31,
    },
    {
      id: "t2",
      name: "Time 2",
      color: colors[1] ?? null,
      sortOrder: 1,
      lineCount: 3,
      lineSum: 18.3,
      lineAverage: 6.1,
      goalkeeperName: "Marcão",
      goalkeeperRating: 7.2,
      members: [member("marcao", "Marcão", "Goalkeeper", 7.2), member("edu", "Edu", "Line", 6.1), member("fabio", "Fábio", "Line", 6.1), member("pedro", "Pedro 9", "Line", 6.1)],
      totalSkill: 25.5,
    },
    {
      id: "t3",
      name: "Time 3",
      color: colors[2] ?? null,
      sortOrder: 2,
      lineCount: 4,
      lineSum: 23.6,
      lineAverage: 5.9,
      goalkeeperName: "Muralha",
      goalkeeperRating: 6.8,
      members: [member("muralha", "Muralha", "Goalkeeper", 6.8), member("gui", "Gui", "Line", 5.9), member("henrique", "Henrique", "Line", 5.9), member("joao", "João", "Line", 5.9), member("lucas", "Lucas 7", "Line", 5.9)],
      totalSkill: 30.4,
    },
  ];
}

function makeDraw(overrides: Record<string, unknown> = {}) {
  return {
    id: "d1",
    matchId: "m1",
    seed: "auditoria-2911b",
    status: "Draft",
    teamCount: 3,
    algorithmVersion: "three-color-v1",
    isLegacy: false,
    createdAt: "2026-12-03T12:00:00Z",
    confirmedAt: null,
    strengthDelta: 0,
    lineAverageSpread: 0.2,
    lineSumSpread: 0.7,
    lineCountSpread: 0,
    totalCountSpread: 0,
    goalkeepersAssigned: 3,
    goalkeeperSpread: 0.4,
    warnings: [] as string[],
    blockers: [] as string[],
    rosterChanged: false,
    rosterChanges: [] as string[],
    canConfirm: true,
    isLocked: false,
    teams: teams(),
    ...overrides,
  };
}

const confirmedDraw = (overrides: Record<string, unknown> = {}) => makeDraw({ status: "Confirmed", confirmedAt: "2026-12-03T12:05:00Z", ...overrides });

function makeMatch(status = "RegistrationClosed", count = 14) {
  return {
    match: {
      id: "m1",
      groupId: "g1",
      title: "Pelada de quinta",
      startsAt: "2026-12-10T23:00:00Z",
      location: "Arena Pombal",
      playerLimit: 14,
      status,
      notes: null,
      confirmedCount: count,
      waitlistCount: 0,
      spotsRemaining: 14 - count,
    },
    confirmed: Array.from({ length: count }, (_, i) => ({
      registrationId: `r${i + 1}`,
      playerProfileId: `p${i + 1}`,
      displayName: `Jogador ${i + 1}`,
      status: "Confirmed",
      priorityClass: "Casual",
      skillRating: null,
    })),
    waitlist: [],
    version: 1,
  };
}

type ColorAssignment = { teamId?: string | null; color?: string | null };

function withColors<T extends { teams: { id: string; color: string | null }[] }>(draw: T, assignments: ColorAssignment[]): T {
  return {
    ...draw,
    teams: draw.teams.map((team) => {
      const assignment = assignments.find((a) => a.teamId === team.id);
      return assignment ? { ...team, color: assignment.color ?? null } : team;
    }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.upcomingMatch.mockResolvedValue(makeMatch("RegistrationClosed"));
  api.getDraw.mockResolvedValue(makeDraw());
  api.getMatch.mockResolvedValue(makeMatch("RegistrationClosed"));
  api.createDraw.mockResolvedValue(makeDraw());
  api.createManualDraw.mockResolvedValue(makeDraw({ seed: "manual", algorithmVersion: "manual-v1" }));
  api.updateDrawRoster.mockResolvedValue(makeDraw());
  api.updateDrawColors.mockResolvedValue(makeDraw());
  api.getTeamColors.mockResolvedValue({ availableColors: [...COLORS], activeColors: [...DEFAULT_ACTIVE_COLORS] });
  api.updateTeamColors.mockImplementation((_groupId: string, activeColors: string[]) =>
    Promise.resolve({ availableColors: [...COLORS], activeColors }),
  );
  api.confirmDraw.mockResolvedValue(confirmedDraw());
  api.swapPlayers.mockResolvedValue(makeDraw({ lineAverageSpread: 0.05 }));
  api.transitionMatch.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: undefined });
});

describe("Sorteio 3 cores", () => {
  it("mostra a etapa, o título com destaque, os confirmados e o equilíbrio da linha", async () => {
    render(<SorteioPage />);

    const title = await screen.findByRole("heading", { level: 1, name: "SORTEIO 3 CORES" });
    expect(title.textContent).toBe("SORTEIO 3 CORES");
    const trail = screen.getByRole("navigation", { name: "Trilha" });
    expect(within(trail).getByText("ETAPA 2 DE 4 · SORTEIO")).toBeTruthy();
    expect(within(trail).getByText("Não confirmado")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Módulos do admin" })).toBeNull();
    expect(screen.getByText(/14 confirmados · Primeiro equilibra a linha, depois os goleiros\. Toque em dois jogadores para trocar\./)).toBeTruthy();

    const balance = screen.getByRole("heading", { name: "Equilíbrio da linha" }).closest("section");
    expect(balance).not.toBeNull();
    expect(within(balance as HTMLElement).getByText("Dif. médias: 0,20")).toBeTruthy();
    expect(within(balance as HTMLElement).getByText("6,00").className).toContain("font-display");
    expect(within(balance as HTMLElement).getByText("Time 2")).toBeTruthy();
  });

  it("mostra a etapa 2 da rodada com o selo Confirmado quando o sorteio está confirmado", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockResolvedValue(confirmedDraw());
    render(<SorteioPage />);

    const trail = await screen.findByRole("navigation", { name: "Trilha" });
    expect(within(trail).getByText("ETAPA 2 DE 4 · SORTEIO")).toBeTruthy();
    expect(within(trail).getByText("Confirmado")).toBeTruthy();
    expect(within(trail).getByRole("link", { name: "Admin" }).getAttribute("href")).toBe("/admin");
  });

  it("pinta a barra do equilíbrio por time: Preto em prata e os demais na cor do time", async () => {
    api.getDraw.mockResolvedValue(makeDraw({ teams: teams(["Vermelho", "Preto", "Laranja"]) }));
    render(<SorteioPage />);

    const expected = { "Time 1": "bg-team-red", "Time 2": "bg-podium-silver", "Time 3": "bg-team-orange" } as const;
    for (const [label, className] of Object.entries(expected)) {
      const meter = await screen.findByRole("meter", { name: `Média de linha do ${label}` });
      expect(meter.firstElementChild?.className).toContain(className);
    }
    const time2 = screen.getByRole("article", { name: "Time 2" });
    expect(within(time2).getByRole("heading", { name: "Time 2" })).toBeTruthy();
  });

  it("mantém Copiar lista e Refazer no mesmo par de botões em uma linha", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockResolvedValue(confirmedDraw());
    render(<SorteioPage />);

    const copy = await screen.findByRole("button", { name: "Copiar lista" });
    const redo = screen.getByRole("button", { name: "Refazer" });
    expect(copy.parentElement).toBe(redo.parentElement);
    expect(copy.parentElement?.className).toContain("grid-cols-2");
    expect(copy.className).toContain("border-line-control");
  });

  it("revela Time 1, Time 2 e Time 3 em cascata com 0, 40 e 80 ms", async () => {
    render(<SorteioPage />);
    await screen.findByRole("heading", { name: "Equilíbrio da linha" });

    for (const [label, delay] of [
      ["Time 1", "0ms"],
      ["Time 2", "40ms"],
      ["Time 3", "80ms"],
    ] as const) {
      const card = screen.getByRole("article", { name: label });
      expect(card.className).toContain("fa-cascade-item");
      expect(card.style.animationDelay).toBe(delay);
    }
  });

  it("põe o goleiro primeiro, mostra GOL e a nota de cada jogador", async () => {
    render(<SorteioPage />);

    const card = await screen.findByRole("article", { name: "Time 1" });
    const players = within(card).getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") !== null);
    expect(players[0].getAttribute("aria-label")).toBe("Diego, goleiro do Time 1");
    expect(within(card).getByText("GOL 7,0")).toBeTruthy();
    expect(within(card).getAllByText("6,0")).toHaveLength(4);
    expect(within(card).getByText("4 na linha · média 6,00")).toBeTruthy();
  });

  it("seleciona no primeiro toque e Cancelar desfaz sem trocar", async () => {
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Ana, linha do Time 1" }));
    expect(screen.getByText("Selecione outro jogador para trocar")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ana, linha do Time 1, selecionado para troca" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText("Selecione outro jogador para trocar")).toBeNull();
    expect(api.swapPlayers).not.toHaveBeenCalled();
  });

  it("o segundo toque mostra a prévia, confirma a troca e recalcula a diferença", async () => {
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Ana, linha do Time 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Gui, linha do Time 3" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Prévia da troca" });
    expect(within(dialog).getByText(/Ana sai do Time 1/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar troca" }));

    await waitFor(() => expect(api.swapPlayers).toHaveBeenCalledWith("m1", "d1", "ana", "gui"));
    expect(await screen.findByText("Dif. médias: 0,05")).toBeTruthy();
  });

  it("mostra só Iniciar partida como primário e faz a transição para InProgress", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockResolvedValue(confirmedDraw());
    render(<SorteioPage />);

    await screen.findByRole("heading", { name: "Equilíbrio da linha" });
    const primaries = screen.getAllByRole("button").filter((b) => b.getAttribute("data-variant") === "primary");
    expect(primaries).toHaveLength(1);
    expect(primaries[0].textContent).toBe("Iniciar partida");

    fireEvent.click(primaries[0]);
    await waitFor(() => expect(api.transitionMatch).toHaveBeenCalledWith("m1", "InProgress"));
  });

  it("avisa quando a escalação ficou desatualizada e bloqueia o início", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockResolvedValue(confirmedDraw({ rosterChanged: true, rosterChanges: ["Ana saiu da lista"] }));
    render(<SorteioPage />);

    expect(await screen.findByText("A lista mudou depois do sorteio. Refaça o sorteio antes de confirmar.")).toBeTruthy();
    expect(screen.getByText("Ana saiu da lista")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Iniciar partida" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("copia a lista com Time 1/2/3 quando os times estão sem cor", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockResolvedValue(confirmedDraw());
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<SorteioPage />);

    expect(await screen.findByText("Semente do sorteio (auditoria-2911b)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Copiar lista" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const text = writeText.mock.calls[0][0] as string;
    expect(text).toContain("Times");
    expect(text).toContain("Time 1: Diego (gol)");
    expect(text).toContain("Time 2: Marcão (gol)");
    expect(text).toContain("Time 3: Muralha (gol)");
  });

  it("copia a lista mostrando a cor do colete quando atribuída", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockResolvedValue(confirmedDraw({ teams: teams(["Vermelho", "Preto", "Verde"]) }));
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<SorteioPage />);

    await screen.findByRole("heading", { name: "Equilíbrio da linha" });
    fireEvent.click(screen.getByRole("button", { name: "Copiar lista" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const text = writeText.mock.calls[0][0] as string;
    expect(text).toContain("Vermelho: Diego (gol)");
    expect(text).toContain("Preto: Marcão (gol)");
    expect(text).toContain("Verde: Muralha (gol)");
  });

  it("Refazer pede confirmação antes de gerar outro sorteio", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockResolvedValue(confirmedDraw());
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Refazer" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Refazer o sorteio?" });
    expect(api.createDraw).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "Montar times manualmente" })).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Refazer" }));
    await waitFor(() => expect(api.createDraw).toHaveBeenCalledWith("m1", undefined));
  });

  it("ao refazer oferece montar manualmente e abre o editor com os confirmados", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("RegistrationClosed", 6));
    api.getMatch.mockResolvedValue(makeMatch("RegistrationClosed", 6));
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Refazer" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Refazer o sorteio?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Montar times manualmente" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Montar times manualmente" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Time de Jogador 1" })).toBeTruthy();
    expect(api.createDraw).not.toHaveBeenCalled();
    expect(api.createManualDraw).not.toHaveBeenCalled();
  });

  it("sem sorteio, o primário sortear times chama a API existente e oferece montar manualmente", async () => {
    api.getDraw.mockResolvedValue(null);
    render(<SorteioPage />);

    const sortear = await screen.findByRole("button", { name: "Sortear times" });
    expect(sortear.getAttribute("data-variant")).toBe("primary");
    expect(screen.getByRole("button", { name: "Montar times manualmente" })).toBeTruthy();
    fireEvent.click(sortear);
    await waitFor(() => expect(api.createDraw).toHaveBeenCalledWith("m1", undefined));
  });

  it("mostra Time 1, Time 2 e Time 3 sem cor depois do sorteio automático", async () => {
    api.getDraw.mockResolvedValue(null);
    api.createDraw.mockResolvedValue(makeDraw());
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Sortear times" }));

    for (const name of ["Time 1", "Time 2", "Time 3"]) {
      const card = await screen.findByRole("article", { name });
      const color = within(card).getByRole("combobox", { name: `Cor do ${name}` }) as HTMLSelectElement;
      expect(color.value).toBe("");
      expect(Array.from(color.options).map((option) => option.textContent)).toEqual(["Sem cor", ...COLORS]);
    }
  });

  it("monta times manualmente, valida a alocação e salva via createManualDraw", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("RegistrationClosed", 6));
    api.getMatch.mockResolvedValue(makeMatch("RegistrationClosed", 6));
    api.getDraw.mockResolvedValue(null);
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Montar times manualmente" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Montar times manualmente" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Salvar times" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Aloque todos os jogadores confirmados/);
    expect(api.createManualDraw).not.toHaveBeenCalled();

    const allocation: Record<string, string> = { "Jogador 1": "0", "Jogador 2": "0", "Jogador 3": "1", "Jogador 4": "1", "Jogador 5": "2", "Jogador 6": "2" };
    for (const [name, team] of Object.entries(allocation)) {
      fireEvent.change(screen.getByRole("combobox", { name: `Time de ${name}` }), { target: { value: team } });
    }
    for (const name of ["Jogador 1", "Jogador 3", "Jogador 5"]) {
      fireEvent.click(screen.getByRole("checkbox", { name: `${name} como goleiro` }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Salvar times" }));

    await waitFor(() => expect(api.createManualDraw).toHaveBeenCalledTimes(1));
    const [matchId, body] = api.createManualDraw.mock.calls[0];
    expect(matchId).toBe("m1");
    expect(body).toEqual({
      teams: [
        { name: "Time 1", members: [{ playerProfileId: "p1", role: "Goalkeeper" }, { playerProfileId: "p2", role: "Line" }] },
        { name: "Time 2", members: [{ playerProfileId: "p3", role: "Goalkeeper" }, { playerProfileId: "p4", role: "Line" }] },
        { name: "Time 3", members: [{ playerProfileId: "p5", role: "Goalkeeper" }, { playerProfileId: "p6", role: "Line" }] },
      ],
    });
    expect(await screen.findByText("Times montados manualmente. Revise o equilíbrio antes de confirmar.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Equilíbrio da linha" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2, name: "Montar times manualmente" })).toBeNull();
  });

  it("edita o elenco movendo jogador de time e alternando Goleiro/Linha via updateDrawRoster sem cor", async () => {
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Editar escalação" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Editar escalação" })).toBeTruthy();

    fireEvent.change(screen.getByRole("combobox", { name: "Time de Ana" }), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Ana como goleiro" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(api.updateDrawRoster).toHaveBeenCalledTimes(1));
    const [matchId, drawId, body] = api.updateDrawRoster.mock.calls[0];
    expect(matchId).toBe("m1");
    expect(drawId).toBe("d1");
    expect(body.teams.map((team: { teamId: string }) => team.teamId)).toEqual(["t1", "t2", "t3"]);
    for (const team of body.teams) {
      expect(team).not.toHaveProperty("color");
      expect(team.name).toMatch(/^Time [123]$/);
    }
    expect(body.teams[0].members.find((m: { playerProfileId: string }) => m.playerProfileId === "ana")).toBeUndefined();
    expect(body.teams[1].members).toContainEqual({ playerProfileId: "ana", role: "Goalkeeper" });
    expect(body.teams.reduce((total: number, team: { members: unknown[] }) => total + team.members.length, 0)).toBe(14);
    expect(await screen.findByText("Escalação atualizada. Revise o equilíbrio antes de confirmar.")).toBeTruthy();
  });

  it("atribui cor ao time, impede repetir a mesma cor em outro time e permite trocar", async () => {
    let current = makeDraw();
    api.getDraw.mockImplementation(() => Promise.resolve(current));
    api.updateDrawColors.mockImplementation((_matchId: string, _drawId: string, body: { teams: ColorAssignment[] }) => {
      current = withColors(current, body.teams);
      return Promise.resolve(current);
    });
    render(<SorteioPage />);

    const time1 = (await screen.findByRole("combobox", { name: "Cor do Time 1" })) as HTMLSelectElement;
    fireEvent.change(time1, { target: { value: "Vermelho" } });

    await waitFor(() => expect(api.updateDrawColors).toHaveBeenCalledWith("m1", "d1", { teams: [{ teamId: "t1", color: "Vermelho" }] }));
    await waitFor(() => expect((screen.getByRole("combobox", { name: "Cor do Time 1" }) as HTMLSelectElement).value).toBe("Vermelho"));
    expect(await screen.findByText("Cor Vermelho aplicada ao Time 1.")).toBeTruthy();

    const time2 = screen.getByRole("combobox", { name: "Cor do Time 2" }) as HTMLSelectElement;
    expect((within(time2).getByRole("option", { name: "Vermelho" }) as HTMLOptionElement).disabled).toBe(true);
    fireEvent.change(time2, { target: { value: "Vermelho" } });
    expect((await screen.findByRole("alert")).textContent).toMatch(/Vermelho já está no Time 1/);
    expect(api.updateDrawColors).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByRole("combobox", { name: "Cor do Time 1" }), { target: { value: "Verde" } });
    await waitFor(() => expect(api.updateDrawColors).toHaveBeenLastCalledWith("m1", "d1", { teams: [{ teamId: "t1", color: "Verde" }] }));
    await waitFor(() => expect((screen.getByRole("combobox", { name: "Cor do Time 1" }) as HTMLSelectElement).value).toBe("Verde"));
  });

  it("permite trocar cor em partida InProgress mesmo com o elenco travado", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("InProgress"));
    api.getMatch.mockResolvedValue(makeMatch("InProgress"));
    api.getDraw.mockResolvedValue(makeDraw({ status: "Confirmed", isLocked: true }));
    api.updateDrawColors.mockResolvedValue(makeDraw({ status: "Confirmed", isLocked: true, teams: teams(["Verde", null, null]) }));
    render(<SorteioPage />);

    const color = (await screen.findByRole("combobox", { name: "Cor do Time 1" })) as HTMLSelectElement;
    expect(color.disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Ana, linha do Time 1" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Aplicar cores padrão" }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.change(color, { target: { value: "Verde" } });
    await waitFor(() => expect(api.updateDrawColors).toHaveBeenCalledWith("m1", "d1", { teams: [{ teamId: "t1", color: "Verde" }] }));
  });

  it.each(["Completed", "Cancelled"])("desabilita troca de cor em partida %s", async (status) => {
    api.upcomingMatch.mockResolvedValue(makeMatch(status));
    api.getDraw.mockResolvedValue(makeDraw({ status: "Confirmed", isLocked: true }));
    render(<SorteioPage />);

    const color = (await screen.findByRole("combobox", { name: "Cor do Time 1" })) as HTMLSelectElement;
    expect(color.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Aplicar cores padrão" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("aplica as 3 cores ativas padrão do grupo aos times", async () => {
    api.updateDrawColors.mockResolvedValue(makeDraw({ teams: teams(["Vermelho", "Verde", "Laranja"]) }));
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Aplicar cores padrão" }));

    await waitFor(() =>
      expect(api.updateDrawColors).toHaveBeenCalledWith("m1", "d1", {
        teams: [
          { teamId: "t1", color: "Vermelho" },
          { teamId: "t2", color: "Verde" },
          { teamId: "t3", color: "Laranja" },
        ],
      }),
    );
  });

  it("carrega e salva as 3 cores ativas do grupo com validação e sucesso", async () => {
    render(<SorteioPage />);

    await waitFor(() => expect(api.getTeamColors).toHaveBeenCalledWith("g1"));
    const vermelho = (await screen.findByRole("checkbox", { name: "Vermelho" })) as HTMLInputElement;
    const verde = screen.getByRole("checkbox", { name: "Verde" }) as HTMLInputElement;
    const laranja = screen.getByRole("checkbox", { name: "Laranja" }) as HTMLInputElement;
    const preto = screen.getByRole("checkbox", { name: "Preto" }) as HTMLInputElement;
    expect([vermelho.checked, verde.checked, laranja.checked, preto.checked]).toEqual([true, true, true, false]);

    fireEvent.click(preto);
    expect((await screen.findByRole("alert")).textContent).toMatch(/exatamente 3 cores ativas/);
    expect(preto.checked).toBe(false);

    fireEvent.click(vermelho);
    fireEvent.click(screen.getByRole("button", { name: "Salvar cores ativas" }));
    expect(api.updateTeamColors).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/Selecione exatamente 3 cores ativas/);

    fireEvent.click(preto);
    fireEvent.click(screen.getByRole("button", { name: "Salvar cores ativas" }));
    await waitFor(() => expect(api.updateTeamColors).toHaveBeenCalledWith("g1", ["Verde", "Laranja", "Preto"]));
    expect(await screen.findByText("Cores ativas do grupo atualizadas.")).toBeTruthy();
    expect((screen.getByRole("checkbox", { name: "Preto" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("checkbox", { name: "Vermelho" }) as HTMLInputElement).checked).toBe(false);
  });

  it("com prévia, confirmar escalação chama a API existente", async () => {
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Confirmar escalação" }));
    await waitFor(() => expect(api.confirmDraw).toHaveBeenCalledWith("m1", "d1"));
  });
});
