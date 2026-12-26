// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/sorteio", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const sessionState = vi.hoisted(() => ({
  user: { id: "u1", displayName: "Admin", memberships: [] },
  group: { id: "g1", timeZoneId: "America/Sao_Paulo" },
  loading: false,
  isAdmin: true,
}));
vi.mock("@/lib/useSession", () => ({ useSession: () => sessionState, matchStatusLabel: () => "Inscrições encerradas" }));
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
  updateGoalkeeperPairs: vi.fn(),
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

function teams(colors: (string | null)[] = [null, null, null], names: string[] = ["Time 1", "Time 2", "Time 3"]) {
  return [
    {
      id: "t1",
      name: names[0],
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
      name: names[1],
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
      name: names[2],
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function chooseOption(name: string, optionName: string) {
  fireEvent.click(screen.getByRole("combobox", { name }));
  fireEvent.click(within(screen.getByRole("listbox", { name })).getByRole("option", { name: optionName }));
}

function confirmedFromDraw(draw = makeDraw()) {
  const members = draw.teams.flatMap((team) => team.members);
  const base = makeMatch("RegistrationClosed", members.length);
  return {
    ...base,
    match: { ...base.match, confirmedCount: members.length },
    confirmed: members.map((m, i) => ({
      registrationId: `r${i + 1}`,
      playerProfileId: m.playerProfileId,
      displayName: m.displayName,
      status: "Confirmed",
      priorityClass: "Casual",
      skillRating: null,
    })),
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
  sessionState.group = { id: "g1", timeZoneId: "America/Sao_Paulo" };
  sessionState.isAdmin = true;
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
      const color = within(card).getByRole("combobox", { name: `Cor do ${name}` });
      expect(color.textContent).toContain("Sem cor");
      fireEvent.click(color);
      const listbox = screen.getByRole("listbox", { name: `Cor do ${name}` });
      expect(within(listbox).getAllByRole("option").map((option) => option.textContent)).toEqual(["Sem cor", ...COLORS]);
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("listbox")).toBeNull();
    }
  });

  it("não usa select nativo e abre a folha de cor do time pelo seletor customizado", async () => {
    const { container } = render(<SorteioPage />);
    await screen.findByRole("heading", { name: "Equilíbrio da linha" });
    expect(container.querySelector("select")).toBeNull();

    fireEvent.click(screen.getByRole("combobox", { name: "Cor do Time 1" }));
    const listbox = screen.getByRole("listbox", { name: "Cor do Time 1" });
    expect(within(listbox).getByRole("option", { name: "Vermelho" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("editor manual usa seletor customizado em folha para o time de cada jogador", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("RegistrationClosed", 3));
    api.getMatch.mockResolvedValue(makeMatch("RegistrationClosed", 3));
    api.getDraw.mockResolvedValue(null);
    const { container } = render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Montar times manualmente" }));
    await screen.findByRole("heading", { level: 2, name: "Montar times manualmente" });
    expect(container.querySelector("select")).toBeNull();

    const player = screen.getByRole("combobox", { name: "Time de Jogador 1" });
    expect(player.textContent).toContain("Sem time");
    fireEvent.click(player);
    const listbox = screen.getByRole("listbox", { name: "Time de Jogador 1" });
    expect(within(listbox).getAllByRole("option").map((option) => option.textContent)).toEqual(["Sem time", "Time 1", "Time 2", "Time 3"]);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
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

    const allocation: Record<string, string> = {
      "Jogador 1": "Time 1",
      "Jogador 2": "Time 1",
      "Jogador 3": "Time 2",
      "Jogador 4": "Time 2",
      "Jogador 5": "Time 3",
      "Jogador 6": "Time 3",
    };
    for (const [name, team] of Object.entries(allocation)) {
      chooseOption(`Time de ${name}`, team);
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
    const detail = confirmedFromDraw();
    api.upcomingMatch.mockResolvedValue(detail);
    api.getMatch.mockResolvedValue(detail);
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Editar escalação" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Editar escalação" })).toBeTruthy();

    chooseOption("Time de Ana", "Time 2");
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

  it("remove uma alocação existente escolhendo Sem time e bloqueia salvar", async () => {
    const detail = confirmedFromDraw();
    api.upcomingMatch.mockResolvedValue(detail);
    api.getMatch.mockResolvedValue(detail);
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Editar escalação" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Editar escalação" })).toBeTruthy();

    chooseOption("Time de Ana", "Sem time");
    expect(screen.getByRole("combobox", { name: "Time de Ana" }).textContent).toContain("Sem time");

    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Aloque todos os jogadores confirmados/);
    expect(api.updateDrawRoster).not.toHaveBeenCalled();
  });

  it("re-selecionar a cor já ativa do time não chama updateDrawColors", async () => {
    api.getDraw.mockResolvedValue(makeDraw({ teams: teams(["Vermelho", null, null]) }));
    render(<SorteioPage />);

    expect(await screen.findByRole("combobox", { name: "Cor do Time 1" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Cor do Time 1" }).textContent).toContain("Vermelho");

    chooseOption("Cor do Time 1", "Vermelho");
    expect(screen.getByRole("combobox", { name: "Cor do Time 1" }).textContent).toContain("Vermelho");
    expect(api.updateDrawColors).not.toHaveBeenCalled();
  });

  it("atribui cor ao time, impede repetir a mesma cor em outro time e permite trocar", async () => {
    let current = makeDraw();
    api.getDraw.mockImplementation(() => Promise.resolve(current));
    api.updateDrawColors.mockImplementation((_matchId: string, _drawId: string, body: { teams: ColorAssignment[] }) => {
      current = withColors(current, body.teams);
      return Promise.resolve(current);
    });
    render(<SorteioPage />);

    expect(await screen.findByRole("combobox", { name: "Cor do Time 1" })).toBeTruthy();
    chooseOption("Cor do Time 1", "Vermelho");

    await waitFor(() => expect(api.updateDrawColors).toHaveBeenCalledWith("m1", "d1", { teams: [{ teamId: "t1", color: "Vermelho" }] }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Cor do Time 1" }).textContent).toContain("Vermelho"));
    expect(await screen.findByText("Cor Vermelho aplicada ao Time 1.")).toBeTruthy();

    fireEvent.click(screen.getByRole("combobox", { name: "Cor do Time 2" }));
    const listbox = screen.getByRole("listbox", { name: "Cor do Time 2" });
    const repeated = within(listbox).getByRole("option", { name: "Vermelho" });
    expect(repeated.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(repeated);
    expect(api.updateDrawColors).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("alert")).toBeNull();

    chooseOption("Cor do Time 1", "Verde");
    await waitFor(() => expect(api.updateDrawColors).toHaveBeenLastCalledWith("m1", "d1", { teams: [{ teamId: "t1", color: "Verde" }] }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Cor do Time 1" }).textContent).toContain("Verde"));
  });

  it("permite trocar cor em partida InProgress mesmo com o elenco travado", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("InProgress"));
    api.getMatch.mockResolvedValue(makeMatch("InProgress"));
    api.getDraw.mockResolvedValue(makeDraw({ status: "Confirmed", isLocked: true }));
    api.updateDrawColors.mockResolvedValue(makeDraw({ status: "Confirmed", isLocked: true, teams: teams(["Verde", null, null]) }));
    render(<SorteioPage />);

    const color = await screen.findByRole("combobox", { name: "Cor do Time 1" });
    expect(color.getAttribute("aria-disabled")).toBeNull();
    expect((screen.getByRole("button", { name: "Ana, linha do Time 1" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Aplicar cores padrão" }) as HTMLButtonElement).disabled).toBe(false);

    chooseOption("Cor do Time 1", "Verde");
    await waitFor(() => expect(api.updateDrawColors).toHaveBeenCalledWith("m1", "d1", { teams: [{ teamId: "t1", color: "Verde" }] }));
  });

  it.each(["Completed", "Cancelled"])("desabilita troca de cor em partida %s", async (status) => {
    api.upcomingMatch.mockResolvedValue(makeMatch(status));
    api.getDraw.mockResolvedValue(makeDraw({ status: "Confirmed", isLocked: true }));
    render(<SorteioPage />);

    const color = await screen.findByRole("combobox", { name: "Cor do Time 1" });
    expect(color.getAttribute("aria-disabled")).toBe("true");
    expect(color.getAttribute("tabindex")).toBe("-1");
    fireEvent.click(color);
    expect(screen.queryByRole("listbox")).toBeNull();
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

  it("sincroniza o editor manual de edição com os confirmados atuais antes de salvar", async () => {
    const draw = makeDraw();
    const confirmedMembers = draw.teams.flatMap((team) => team.members).filter((m) => m.playerProfileId !== "ana");
    const base = makeMatch("RegistrationClosed", confirmedMembers.length + 1);
    const detail = {
      ...base,
      match: { ...base.match, confirmedCount: confirmedMembers.length + 1 },
      confirmed: [
        ...confirmedMembers.map((m, i) => ({
          registrationId: `r${i + 1}`,
          playerProfileId: m.playerProfileId,
          displayName: m.displayName,
          status: "Confirmed",
          priorityClass: "Casual",
          skillRating: null,
        })),
        {
          registrationId: "r-novo",
          playerProfileId: "novo",
          displayName: "Novo Jogador",
          status: "Confirmed",
          priorityClass: "Casual",
          skillRating: null,
        },
      ],
    };
    api.upcomingMatch.mockResolvedValue(detail);
    api.getMatch.mockResolvedValue(detail);
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Editar escalação" }));
    await screen.findByRole("heading", { level: 2, name: "Editar escalação" });

    expect(screen.queryByRole("combobox", { name: "Time de Ana" })).toBeNull();
    const novo = screen.getByRole("combobox", { name: "Time de Novo Jogador" });
    expect(novo.textContent).toContain("Sem time");

    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Aloque todos os jogadores confirmados/);
    expect(api.updateDrawRoster).not.toHaveBeenCalled();

    chooseOption("Time de Novo Jogador", "Time 2");
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(api.updateDrawRoster).toHaveBeenCalledTimes(1));
    const [, , body] = api.updateDrawRoster.mock.calls[0];
    expect(body.teams[0].members.find((m: { playerProfileId: string }) => m.playerProfileId === "ana")).toBeUndefined();
    expect(body.teams[1].members).toContainEqual({ playerProfileId: "novo", role: "Line" });
    expect(body.teams.reduce((total: number, team: { members: unknown[] }) => total + team.members.length, 0)).toBe(14);
  });

  it("fecha o editor e usa o Draw retornado quando a leitura complementar falha após createManualDraw", async () => {
    const read = deferred<ReturnType<typeof makeMatch>>();
    api.upcomingMatch.mockResolvedValue(makeMatch("RegistrationClosed", 3));
    api.getMatch.mockReturnValueOnce(read.promise);
    api.getDraw.mockResolvedValue(null);
    api.createManualDraw.mockResolvedValue(
      makeDraw({ seed: "manual", algorithmVersion: "manual-v1", teams: teams(["Vermelho", null, null]) }),
    );
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Montar times manualmente" }));
    await screen.findByRole("heading", { level: 2, name: "Montar times manualmente" });
    chooseOption("Time de Jogador 1", "Time 1");
    chooseOption("Time de Jogador 2", "Time 2");
    chooseOption("Time de Jogador 3", "Time 3");
    fireEvent.click(screen.getByRole("button", { name: "Salvar times" }));

    await waitFor(() => expect(api.createManualDraw).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("heading", { level: 2, name: "Montar times manualmente" })).toBeNull());
    expect(await screen.findByText("Times montados manualmente. Revise o equilíbrio antes de confirmar.")).toBeTruthy();
    expect(screen.getByText("Semente do sorteio (manual)")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Cor do Time 1" }).textContent).toContain("Vermelho");

    await act(async () => {
      read.reject(new Error("Falha de leitura"));
      await read.promise.catch(() => undefined);
    });
    expect(screen.queryByText("Falha de leitura")).toBeNull();
    expect(screen.getByText("Times montados manualmente. Revise o equilíbrio antes de confirmar.")).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2, name: "Montar times manualmente" })).toBeNull();
  });

  it("ignora resposta antiga de carregamento do sorteio ao recarregar", async () => {
    const oldLoad = deferred<ReturnType<typeof makeDraw>>();
    const oldDraw = makeDraw({ seed: "antigo" });
    const newDraw = makeDraw({ seed: "novo" });
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockImplementationOnce(() => oldLoad.promise).mockResolvedValueOnce(newDraw);
    const { rerender } = render(<SorteioPage />);

    await waitFor(() => expect(api.getDraw).toHaveBeenCalledTimes(1));
    sessionState.group = { id: "g1", timeZoneId: "America/Sao_Paulo" };
    rerender(<SorteioPage />);
    await waitFor(() => expect(api.getDraw).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Semente do sorteio (novo)")).toBeTruthy();

    await act(async () => {
      oldLoad.resolve(oldDraw);
      await oldLoad.promise;
    });
    expect(screen.queryByText("Semente do sorteio (antigo)")).toBeNull();
    expect(screen.getByText("Semente do sorteio (novo)")).toBeTruthy();
  });

  it("não renderiza nem opera sobre sorteio de outra partida", async () => {
    const base = makeMatch("Drawn");
    api.upcomingMatch.mockResolvedValue({ ...base, match: { ...base.match, id: "m2" } });
    api.getDraw.mockResolvedValue(makeDraw({ matchId: "m1", seed: "antigo" }));
    render(<SorteioPage />);

    expect(await screen.findByRole("button", { name: "Sortear times" })).toBeTruthy();
    expect(screen.queryByRole("article", { name: "Time 1" })).toBeNull();
    expect(screen.queryByText("Semente do sorteio (antigo)")).toBeNull();
  });

  it("Aplicar cores padrão usa as cores salvas do grupo e não o rascunho dos checkboxes", async () => {
    render(<SorteioPage />);

    const vermelho = (await screen.findByRole("checkbox", { name: "Vermelho" })) as HTMLInputElement;
    await waitFor(() => expect(vermelho.checked).toBe(true));
    fireEvent.click(vermelho);
    fireEvent.click(screen.getByRole("checkbox", { name: "Preto" }));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar cores padrão" }));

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

  it("após salvar novas cores ativas, Aplicar cores padrão usa as novas salvas", async () => {
    render(<SorteioPage />);

    const vermelho = (await screen.findByRole("checkbox", { name: "Vermelho" })) as HTMLInputElement;
    await waitFor(() => expect(vermelho.checked).toBe(true));
    fireEvent.click(vermelho);
    fireEvent.click(screen.getByRole("checkbox", { name: "Preto" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar cores ativas" }));
    await waitFor(() => expect(api.updateTeamColors).toHaveBeenCalledWith("g1", ["Verde", "Laranja", "Preto"]));
    expect(await screen.findByText("Cores ativas do grupo atualizadas.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Aplicar cores padrão" }));
    await waitFor(() =>
      expect(api.updateDrawColors).toHaveBeenCalledWith("m1", "d1", {
        teams: [
          { teamId: "t1", color: "Verde" },
          { teamId: "t2", color: "Laranja" },
          { teamId: "t3", color: "Preto" },
        ],
      }),
    );
  });

  it("desabilita os controles do editor manual enquanto o salvamento está em andamento", async () => {
    const pending = deferred<ReturnType<typeof makeDraw>>();
    api.upcomingMatch.mockResolvedValue(makeMatch("RegistrationClosed", 3));
    api.getMatch.mockResolvedValue(makeMatch("RegistrationClosed", 3));
    api.getDraw.mockResolvedValue(null);
    api.createManualDraw.mockReturnValueOnce(pending.promise);
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Montar times manualmente" }));
    await screen.findByRole("heading", { level: 2, name: "Montar times manualmente" });
    chooseOption("Time de Jogador 1", "Time 1");
    chooseOption("Time de Jogador 2", "Time 2");
    chooseOption("Time de Jogador 3", "Time 3");
    fireEvent.click(screen.getByRole("button", { name: "Salvar times" }));

    await waitFor(() => expect(api.createManualDraw).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("combobox", { name: "Time de Jogador 1" }).getAttribute("aria-disabled")).toBe("true");
    expect((screen.getByRole("checkbox", { name: "Jogador 1 como goleiro" }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Cancelar" }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      pending.resolve(makeDraw({ seed: "manual" }));
      await pending.promise;
    });
    await waitFor(() => expect(screen.queryByRole("heading", { level: 2, name: "Montar times manualmente" })).toBeNull());
  });

  it("mantém o foco dentro do diálogo Refazer e devolve o foco ao fechar", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockResolvedValue(confirmedDraw());
    render(<SorteioPage />);

    const trigger = await screen.findByRole("button", { name: "Refazer" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("alertdialog", { name: "Refazer o sorteio?" });
    expect(dialog.contains(document.activeElement)).toBe(true);

    const first = within(dialog).getByRole("button", { name: "Refazer" });
    const cancel = within(dialog).getByRole("button", { name: "Cancelar" });
    trigger.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);
    cancel.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);
    first.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(cancel);

    fireEvent.click(cancel);
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "Refazer o sorteio?" })).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("não anuncia remoção de cor quando o time legado mantém a cor pelo nome", async () => {
    const legacy = makeDraw({ teams: teams(["Laranja", null, null], ["Vermelho", "Time 2", "Time 3"]) });
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockResolvedValue(legacy);
    api.updateDrawColors.mockResolvedValue(legacy);
    render(<SorteioPage />);

    expect(await screen.findByRole("combobox", { name: "Cor do Vermelho" })).toBeTruthy();
    chooseOption("Cor do Vermelho", "Sem cor");

    await waitFor(() => expect(api.updateDrawColors).toHaveBeenCalledWith("m1", "d1", { teams: [{ teamId: "t1", color: null }] }));
    expect(await screen.findByText("O Vermelho mantém a cor Laranja pelo nome legado.")).toBeTruthy();
    expect(screen.queryByText("Cor removida do Vermelho.")).toBeNull();
  });

  it("sincroniza o rascunho do editor manual com os confirmados após falha ao salvar e permite salvar de novo", async () => {
    const draw = makeDraw();
    const detailA = confirmedFromDraw(draw);
    const remaining = draw.teams.flatMap((team) => team.members).filter((m) => m.playerProfileId !== "bruno");
    const baseB = makeMatch("RegistrationClosed", remaining.length + 1);
    const detailB = {
      ...baseB,
      match: { ...baseB.match, confirmedCount: remaining.length + 1 },
      confirmed: [
        ...remaining.map((m, i) => ({
          registrationId: `r${i + 1}`,
          playerProfileId: m.playerProfileId,
          displayName: m.displayName,
          status: "Confirmed",
          priorityClass: "Casual",
          skillRating: null,
        })),
        {
          registrationId: "r-novo",
          playerProfileId: "novo",
          displayName: "Novo Jogador",
          status: "Confirmed",
          priorityClass: "Casual",
          skillRating: null,
        },
      ],
    };
    api.upcomingMatch.mockResolvedValueOnce(detailA).mockResolvedValue(detailB);
    api.getMatch.mockResolvedValue(detailB);
    api.getDraw.mockResolvedValue(draw);
    api.updateDrawRoster.mockRejectedValueOnce(new Error("Falha ao salvar")).mockResolvedValue(makeDraw());
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Editar escalação" }));
    await screen.findByRole("heading", { level: 2, name: "Editar escalação" });
    chooseOption("Time de Ana", "Time 2");
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    expect(await screen.findByText("Falha ao salvar")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Time de Novo Jogador" })).toBeTruthy());
    expect(await screen.findByRole("heading", { level: 2, name: "Editar escalação" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Time de Bruno" })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Time de Ana" }).textContent).toContain("Time 2");
    const novo = screen.getByRole("combobox", { name: "Time de Novo Jogador" });
    expect(novo.textContent).toContain("Sem time");

    await waitFor(() => expect((screen.getByRole("button", { name: "Salvar alterações" }) as HTMLButtonElement).disabled).toBe(false));
    chooseOption("Time de Novo Jogador", "Time 1");
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(api.updateDrawRoster).toHaveBeenCalledTimes(2));
    const [, , body] = api.updateDrawRoster.mock.calls[1];
    expect(body.teams[0].members).toContainEqual({ playerProfileId: "novo", role: "Line" });
    expect(body.teams[1].members).toContainEqual({ playerProfileId: "ana", role: "Line" });
    expect(body.teams.flatMap((team: { members: { playerProfileId: string }[] }) => team.members).some((m: { playerProfileId: string }) => m.playerProfileId === "bruno")).toBe(false);
    expect(body.teams.reduce((total: number, team: { members: unknown[] }) => total + team.members.length, 0)).toBe(14);
  });

  it("oculta as ações de criação enquanto o sorteio da partida recém-carregada ainda está carregando", async () => {
    const drawA = confirmedDraw({ seed: "sorteio-a" });
    const detailA = confirmedFromDraw(drawA);
    const drawB = makeDraw({ id: "d2", matchId: "m2", seed: "sorteio-b" });
    const baseB = makeMatch("Drawn", 14);
    const detailB = { ...baseB, match: { ...baseB.match, id: "m2" } };
    const pendingDraw = deferred<ReturnType<typeof makeDraw>>();
    api.upcomingMatch.mockResolvedValueOnce(detailA).mockResolvedValueOnce(detailB);
    api.getDraw.mockResolvedValueOnce(drawA).mockReturnValueOnce(pendingDraw.promise);
    const { rerender } = render(<SorteioPage />);

    expect(await screen.findByText("Semente do sorteio (sorteio-a)")).toBeTruthy();
    sessionState.group = { id: "g1", timeZoneId: "America/Sao_Paulo" };
    rerender(<SorteioPage />);
    await waitFor(() => expect(api.getDraw).toHaveBeenLastCalledWith("m2", { awaitRevalidation: true }));

    expect(screen.queryByRole("button", { name: "Sortear times" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Montar times manualmente" })).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/Carregando sorteio/);

    await act(async () => {
      pendingDraw.resolve(drawB);
      await pendingDraw.promise;
    });
    expect(await screen.findByText("Semente do sorteio (sorteio-b)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sortear times" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Montar times manualmente" })).toBeNull();
  });

  it("ignora leitura complementar antiga de getMatch ao trocar de partida", async () => {
    const oldRefresh = deferred<ReturnType<typeof makeMatch>>();
    const drawA = makeDraw({ seed: "sorteio-a" });
    const detailA = confirmedFromDraw(drawA);
    const drawB = makeDraw({ id: "d2", matchId: "m2", seed: "sorteio-b" });
    const baseB = makeMatch("Drawn", 5);
    const detailB = { ...baseB, match: { ...baseB.match, id: "m2" } };
    api.upcomingMatch.mockResolvedValueOnce(detailA).mockResolvedValue(detailB);
    api.getDraw.mockResolvedValueOnce(drawA).mockResolvedValue(drawB);
    api.getMatch.mockReturnValueOnce(oldRefresh.promise);
    api.confirmDraw.mockResolvedValue(confirmedDraw({ seed: "sorteio-a" }));
    const { rerender } = render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Confirmar escalação" }));
    await waitFor(() => expect(api.getMatch).toHaveBeenCalledWith("m1"));
    sessionState.group = { id: "g1", timeZoneId: "America/Sao_Paulo" };
    rerender(<SorteioPage />);
    expect(await screen.findByText("Semente do sorteio (sorteio-b)")).toBeTruthy();
    expect(screen.getByText(/5 confirmados/)).toBeTruthy();

    await act(async () => {
      oldRefresh.resolve(detailA);
      await oldRefresh.promise;
    });
    expect(screen.getByText("Semente do sorteio (sorteio-b)")).toBeTruthy();
    expect(screen.queryByText("Semente do sorteio (sorteio-a)")).toBeNull();
    expect(screen.getByText(/5 confirmados/)).toBeTruthy();
  });

  it("leva o foco ao conteúdo da página quando Refazer fecha com o botão acionador desabilitado", async () => {
    const pending = deferred<ReturnType<typeof makeDraw>>();
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockResolvedValue(confirmedDraw());
    api.createDraw.mockReturnValueOnce(pending.promise);
    render(<SorteioPage />);

    const trigger = await screen.findByRole("button", { name: "Refazer" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("alertdialog", { name: "Refazer o sorteio?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Refazer" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "Refazer o sorteio?" })).toBeNull());

    const active = document.activeElement as HTMLElement | null;
    expect(active).not.toBe(document.body);
    expect(active?.getAttribute("tabindex")).toBe("-1");
    expect(active?.contains(screen.getByRole("heading", { level: 1, name: "SORTEIO 3 CORES" }))).toBe(true);

    await act(async () => {
      pending.resolve(makeDraw());
      await pending.promise;
    });
  });

  it("foca o editor manual ao escolher montar times manualmente no diálogo Refazer", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("RegistrationClosed", 6));
    api.getMatch.mockResolvedValue(makeMatch("RegistrationClosed", 6));
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Refazer" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Refazer o sorteio?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Montar times manualmente" }));
    const heading = await screen.findByRole("heading", { level: 2, name: "Montar times manualmente" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("anuncia remoção de cor quando a API retorna o time sem cor", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockResolvedValue(makeDraw({ teams: teams(["Verde", null, null]) }));
    api.updateDrawColors.mockResolvedValue(makeDraw({ teams: teams([null, null, null]) }));
    render(<SorteioPage />);

    expect(await screen.findByRole("combobox", { name: "Cor do Time 1" })).toBeTruthy();
    chooseOption("Cor do Time 1", "Sem cor");

    await waitFor(() => expect(api.updateDrawColors).toHaveBeenCalledWith("m1", "d1", { teams: [{ teamId: "t1", color: null }] }));
    expect(await screen.findByText("Cor removida do Time 1.")).toBeTruthy();
  });

  it("mostra erro com Tentar novamente quando getDraw falha e não oferece ações de criação", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw
      .mockRejectedValueOnce(new Error("Falha de rede ao carregar o sorteio"))
      .mockResolvedValueOnce(makeDraw());
    render(<SorteioPage />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Falha de rede ao carregar o sorteio");
    const retry = within(alert).getByRole("button", { name: "Tentar novamente" });
    expect(screen.queryByText("Nenhum sorteio ainda")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sortear times" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Montar times manualmente" })).toBeNull();

    fireEvent.click(retry);
    expect(await screen.findByRole("heading", { name: "Equilíbrio da linha" })).toBeTruthy();
    expect(screen.getByText("Semente do sorteio (auditoria-2911b)")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sincroniza o rascunho manual com os confirmados mesmo quando getDraw falha no reload após erro ao salvar", async () => {
    const draw = makeDraw();
    const detailA = confirmedFromDraw(draw);
    const remaining = draw.teams.flatMap((team) => team.members).filter((member) => member.playerProfileId !== "bruno");
    const baseB = makeMatch("RegistrationClosed", remaining.length + 1);
    const detailB = {
      ...baseB,
      match: { ...baseB.match, confirmedCount: remaining.length + 1 },
      confirmed: [
        ...remaining.map((m, i) => ({
          registrationId: `r${i + 1}`,
          playerProfileId: m.playerProfileId,
          displayName: m.displayName,
          status: "Confirmed",
          priorityClass: "Casual",
          skillRating: null,
        })),
        {
          registrationId: "r-novo",
          playerProfileId: "novo",
          displayName: "Novo Jogador",
          status: "Confirmed",
          priorityClass: "Casual",
          skillRating: null,
        },
      ],
    };
    api.upcomingMatch.mockResolvedValueOnce(detailA).mockResolvedValue(detailB);
    api.getMatch.mockResolvedValue(detailB);
    api.getDraw
      .mockResolvedValueOnce(draw)
      .mockRejectedValueOnce(new Error("Falha ao recarregar o sorteio"));
    api.updateDrawRoster.mockRejectedValueOnce(new Error("Falha ao salvar"));
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Editar escalação" }));
    await screen.findByRole("heading", { level: 2, name: "Editar escalação" });
    chooseOption("Time de Ana", "Time 2");
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    expect(await screen.findByText("Falha ao salvar")).toBeTruthy();
    await waitFor(() => expect(api.getDraw).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Time de Novo Jogador" })).toBeTruthy());
    expect(await screen.findByRole("heading", { level: 2, name: "Editar escalação" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Time de Bruno" })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Time de Ana" }).textContent).toContain("Time 2");
    expect(screen.getByRole("combobox", { name: "Time de Novo Jogador" }).textContent).toContain("Sem time");
  });

  it("fecha o editor manual ao trocar de partida em um reload mesmo com os mesmos confirmados", async () => {
    const detailA = makeMatch("RegistrationClosed", 6);
    const detailB = { ...detailA, match: { ...detailA.match, id: "m2" } };
    api.upcomingMatch.mockResolvedValueOnce(detailA).mockResolvedValue(detailB);
    api.getDraw.mockResolvedValue(null);
    const { rerender } = render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Montar times manualmente" }));
    await screen.findByRole("heading", { level: 2, name: "Montar times manualmente" });
    chooseOption("Time de Jogador 1", "Time 1");

    sessionState.group = { id: "g1", timeZoneId: "America/Sao_Paulo" };
    rerender(<SorteioPage />);

    await waitFor(() => expect(api.upcomingMatch).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("heading", { level: 2, name: "Montar times manualmente" })).toBeNull());
    expect(screen.queryByRole("combobox", { name: "Time de Jogador 1" })).toBeNull();
    expect(api.createManualDraw).not.toHaveBeenCalled();
  });

  it("fecha o diálogo Refazer ao trocar de partida e não o abre nem confirma durante carregamento ou erro do sorteio", async () => {
    const drawA = confirmedDraw({ seed: "sorteio-a" });
    const detailA = confirmedFromDraw(drawA);
    const drawB = makeDraw({ id: "d2", matchId: "m2", seed: "sorteio-b" });
    const baseB = makeMatch("Drawn", 14);
    const detailB = { ...baseB, match: { ...baseB.match, id: "m2" } };
    const pendingDraw = deferred<ReturnType<typeof makeDraw>>();
    api.upcomingMatch.mockResolvedValueOnce(detailA).mockResolvedValue(detailB);
    api.getDraw
      .mockResolvedValueOnce(drawA)
      .mockReturnValueOnce(pendingDraw.promise)
      .mockRejectedValueOnce(new Error("Falha ao carregar sorteio"));
    const { rerender } = render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Refazer" }));
    expect(await screen.findByRole("alertdialog", { name: "Refazer o sorteio?" })).toBeTruthy();

    sessionState.group = { id: "g1", timeZoneId: "America/Sao_Paulo" };
    rerender(<SorteioPage />);
    await waitFor(() => expect(api.upcomingMatch).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "Refazer o sorteio?" })).toBeNull());
    expect(screen.queryByRole("button", { name: "Refazer" })).toBeNull();
    expect(api.createDraw).not.toHaveBeenCalled();

    await act(async () => {
      pendingDraw.resolve(drawB);
      await pendingDraw.promise;
    });
    expect(await screen.findByText("Semente do sorteio (sorteio-b)")).toBeTruthy();
    expect(screen.queryByRole("alertdialog", { name: "Refazer o sorteio?" })).toBeNull();

    sessionState.group = { id: "g1", timeZoneId: "America/Sao_Paulo" };
    rerender(<SorteioPage />);
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Refazer" })).toBeNull();
    expect(screen.queryByRole("alertdialog", { name: "Refazer o sorteio?" })).toBeNull();
    expect(api.createDraw).not.toHaveBeenCalled();
  });

  it("mantém o erro de carregamento e bloqueia as ações se upcomingMatch falhar na nova tentativa", async () => {
    api.upcomingMatch
      .mockResolvedValueOnce(makeMatch("RegistrationClosed", 6))
      .mockRejectedValueOnce(new Error("Falha ao carregar a partida"));
    api.getDraw.mockRejectedValueOnce(new Error("Falha de rede ao carregar o sorteio"));
    render(<SorteioPage />);

    const firstAlert = await screen.findByRole("alert");
    expect(firstAlert.textContent).toContain("Falha de rede ao carregar o sorteio");
    fireEvent.click(within(firstAlert).getByRole("button", { name: "Tentar novamente" }));

    await waitFor(() => expect(api.upcomingMatch).toHaveBeenCalledTimes(2));
    const retryAlert = await screen.findByRole("alert");
    expect(retryAlert.textContent).toContain("Falha ao carregar a partida");
    expect(within(retryAlert).getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sortear times" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Montar times manualmente" })).toBeNull();
  });

  it("aguarda a revalidação ao carregar o sorteio", async () => {
    render(<SorteioPage />);

    await screen.findByRole("heading", { name: "Equilíbrio da linha" });
    expect(api.getDraw).toHaveBeenCalledWith("m1", { awaitRevalidation: true });
  });

  it("aguarda a revalidação de upcomingMatch ao carregar a partida", async () => {
    render(<SorteioPage />);

    await screen.findByRole("heading", { name: "Equilíbrio da linha" });
    expect(api.upcomingMatch).toHaveBeenCalledWith("g1", { awaitRevalidation: true });
  });

  it("mostra erro com Tentar novamente quando upcomingMatch falha na primeira abertura sem cache", async () => {
    api.upcomingMatch
      .mockRejectedValueOnce(new Error("Falha ao carregar a partida"))
      .mockResolvedValueOnce(makeMatch("RegistrationClosed", 6));
    render(<SorteioPage />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Falha ao carregar a partida");
    const retry = within(alert).getByRole("button", { name: "Tentar novamente" });
    expect(screen.queryByText("Nenhuma partida disponível para sortear")).toBeNull();
    expect(screen.queryByRole("link", { name: "Criar partida" })).toBeNull();

    fireEvent.click(retry);
    expect(await screen.findByRole("heading", { name: "Equilíbrio da linha" })).toBeTruthy();
    expect(screen.getByText("Semente do sorteio (auditoria-2911b)")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(api.upcomingMatch).toHaveBeenCalledTimes(2);
  });

  it("desabilita salvar o editor manual durante o carregamento do sorteio e não envia a escrita", async () => {
    const reloadDraw = deferred<ReturnType<typeof makeDraw> | null>();
    api.upcomingMatch.mockResolvedValue(makeMatch("RegistrationClosed", 3));
    api.getMatch.mockResolvedValue(makeMatch("RegistrationClosed", 3));
    api.getDraw.mockResolvedValueOnce(null).mockReturnValueOnce(reloadDraw.promise);
    const { rerender } = render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Montar times manualmente" }));
    await screen.findByRole("heading", { level: 2, name: "Montar times manualmente" });
    chooseOption("Time de Jogador 1", "Time 1");
    chooseOption("Time de Jogador 2", "Time 2");
    chooseOption("Time de Jogador 3", "Time 3");

    sessionState.group = { id: "g1", timeZoneId: "America/Sao_Paulo" };
    rerender(<SorteioPage />);
    await waitFor(() => expect(api.getDraw).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Carregando sorteio…")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Montar times manualmente" })).toBeTruthy();
    const save = screen.getByRole("button", { name: "Salvar times" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Cancelar" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(save);
    expect(api.createManualDraw).not.toHaveBeenCalled();
    expect(api.updateDrawRoster).not.toHaveBeenCalled();

    await act(async () => {
      reloadDraw.resolve(null);
      await reloadDraw.promise;
    });
  });

  it("mostra o erro de carregamento acima do editor manual, bloqueia salvar e mantém Cancelar funcional", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("RegistrationClosed", 3));
    api.getMatch.mockResolvedValue(makeMatch("RegistrationClosed", 3));
    api.getDraw.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("Falha ao recarregar o sorteio"));
    const { rerender } = render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Montar times manualmente" }));
    await screen.findByRole("heading", { level: 2, name: "Montar times manualmente" });
    chooseOption("Time de Jogador 1", "Time 1");
    chooseOption("Time de Jogador 2", "Time 2");
    chooseOption("Time de Jogador 3", "Time 3");

    sessionState.group = { id: "g1", timeZoneId: "America/Sao_Paulo" };
    rerender(<SorteioPage />);
    await waitFor(() => expect(api.getDraw).toHaveBeenCalledTimes(2));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Falha ao recarregar o sorteio");
    expect(within(alert).getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
    const heading = screen.getByRole("heading", { level: 2, name: "Montar times manualmente" });
    expect(alert.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const save = screen.getByRole("button", { name: "Salvar times" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(save);
    expect(api.createManualDraw).not.toHaveBeenCalled();
    expect(api.updateDrawRoster).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("heading", { level: 2, name: "Montar times manualmente" })).toBeNull());
  });
});

describe("rodízio de 4 goleiros", () => {
  const gk = (id: string, name: string) => member(id, name, "Goalkeeper", 7);
  const pair = (n: number, ...members: Member[]) => ({ id: `dupla${n}`, name: `Dupla ${n}`, members });
  const keepers = [gk("g1", "Costela"), gk("g2", "João"), gk("g3", "Labu"), gk("g4", "Wallace")];
  const lineTeams = () => teams().map((team) => ({ ...team, goalkeeperName: null, goalkeeperRating: null, members: team.members.filter((m) => m.role === "Line") }));
  const rotationDraw = (first = [keepers[0], keepers[1]], second = [keepers[2], keepers[3]], overrides = {}) =>
    makeDraw({ teams: lineTeams(), goalkeeperPairs: [pair(1, ...first), pair(2, ...second)], ...overrides });
  const rotationMatch = (count = 4) => {
    const base = makeMatch("RegistrationClosed", 11);
    return {
      ...base,
      goalkeeperConfirmed: keepers.slice(0, count).map((k) => ({ ...base.confirmed[0], registrationId: `rg-${k.playerProfileId}`, playerProfileId: k.playerProfileId, displayName: k.displayName, slot: "Goalkeeper" })),
    };
  };

  it("mostra as duplas e, ao escolher alguém da outra, troca os dois de lugar", async () => {
    api.upcomingMatch.mockResolvedValue(rotationMatch());
    api.getMatch.mockResolvedValue(rotationMatch());
    api.getDraw.mockResolvedValue(rotationDraw());
    api.updateGoalkeeperPairs.mockResolvedValue(rotationDraw([keepers[0], keepers[2]], [keepers[1], keepers[3]]));
    render(<SorteioPage />);

    const card = await screen.findByRole("region", { name: "Duplas de goleiros" });
    expect(within(card).getByRole("combobox", { name: "Goleiro 2 da Dupla 1" }).textContent).toContain("João");
    chooseOption("Goleiro 2 da Dupla 1", "Labu");

    await waitFor(() => expect(api.updateGoalkeeperPairs).toHaveBeenCalledWith("m1", "d1", [["g1", "g3"], ["g2", "g4"]]));
    expect(await screen.findByText("Duplas de goleiros atualizadas.")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Goleiro 1 da Dupla 2" }).textContent).toContain("João");
  });

  it("dá para mudar as duplas com a pelada em andamento, mas não depois de encerrada", async () => {
    const at = (status: string) => ({ ...rotationMatch(), match: { ...rotationMatch().match, status } });
    api.getDraw.mockResolvedValue(rotationDraw(undefined, undefined, { status: "Confirmed", isLocked: true }));
    api.upcomingMatch.mockResolvedValue(at("InProgress"));
    const { unmount } = render(<SorteioPage />);
    expect((await screen.findByRole("combobox", { name: "Goleiro 1 da Dupla 1" })).getAttribute("aria-disabled")).toBeNull();
    unmount();

    api.upcomingMatch.mockResolvedValue(at("Completed"));
    render(<SorteioPage />);
    expect((await screen.findByRole("combobox", { name: "Goleiro 1 da Dupla 1" })).getAttribute("aria-disabled")).toBe("true");
  });

  it("editar escalação ao entrar o 4º goleiro: quem estava no gol de um time volta para a linha", async () => {
    // Sorteio antigo, com goleiro em cada time; agora os jogadores dele estão todos na lista da linha.
    const match = { ...rotationMatch(), confirmed: confirmedFromDraw().confirmed };
    api.upcomingMatch.mockResolvedValue(match);
    api.getMatch.mockResolvedValue(match);
    render(<SorteioPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Editar escalação" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(api.updateDrawRoster).toHaveBeenCalled());
    const body = api.updateDrawRoster.mock.calls[0][2] as { teams: { members: { role: string }[] }[] };
    expect(new Set(body.teams.flatMap((team) => team.members.map((m) => m.role)))).toEqual(new Set(["Line"]));
  });

  it("montagem manual: com 4 goleiros lista só a linha; com 3, os goleiros entram nos times", async () => {
    api.getDraw.mockResolvedValue(null);
    api.upcomingMatch.mockResolvedValue(rotationMatch());
    const { unmount } = render(<SorteioPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Montar times manualmente" }));
    expect(screen.getByRole("combobox", { name: "Time de Jogador 1" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Time de Costela" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Jogador 1 como goleiro" })).toBeNull();
    unmount();

    api.upcomingMatch.mockResolvedValue(rotationMatch(3));
    render(<SorteioPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Montar times manualmente" }));
    expect(screen.getByRole("combobox", { name: "Time de Costela" })).toBeTruthy();
    expect((screen.getByRole("checkbox", { name: "Costela como goleiro" }) as HTMLInputElement).checked).toBe(true);
  });
});
