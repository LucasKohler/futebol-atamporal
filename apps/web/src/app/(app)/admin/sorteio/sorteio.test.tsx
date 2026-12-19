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
  confirmDraw: vi.fn(),
  swapPlayers: vi.fn(),
  transitionMatch: vi.fn(),
  readNotification: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api }));

import SorteioPage from "./page";

type Member = { playerProfileId: string; displayName: string; role: string; skillRating: number | null; goalkeeperRating: number | null };

const member = (id: string, displayName: string, role: "Goalkeeper" | "Line", rating: number): Member => ({
  playerProfileId: id,
  displayName,
  role,
  skillRating: role === "Line" ? rating : null,
  goalkeeperRating: role === "Goalkeeper" ? rating : null,
});

function teams() {
  return [
    {
      id: "t1",
      name: "Laranja",
      color: "Laranja",
      sortOrder: 1,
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
      name: "Preto",
      color: "Preto",
      sortOrder: 2,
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
      name: "Verde",
      color: "Verde",
      sortOrder: 3,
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

function makeMatch(status = "RegistrationClosed") {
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
      confirmedCount: 14,
      waitlistCount: 0,
      spotsRemaining: 0,
    },
    confirmed: Array.from({ length: 14 }, (_, i) => ({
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

beforeEach(() => {
  api.upcomingMatch.mockResolvedValue(makeMatch("RegistrationClosed"));
  api.getDraw.mockResolvedValue(makeDraw());
  api.getMatch.mockResolvedValue(makeMatch("RegistrationClosed"));
  api.createDraw.mockResolvedValue(makeDraw());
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
    expect(within(balance as HTMLElement).getByText("Preto")).toBeTruthy();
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
    render(<SorteioPage />);

    const expected = { Laranja: "bg-team-orange", Preto: "bg-podium-silver", Verde: "bg-team-green" } as const;
    for (const [label, className] of Object.entries(expected)) {
      const meter = await screen.findByRole("meter", { name: `Média de linha do ${label}` });
      expect(meter.firstElementChild?.className).toContain(className);
    }
    // O ponto do time continua preto (a barra é que vira prata).
    const preto = screen.getByRole("meter", { name: "Média de linha do Preto" });
    expect(preto.firstElementChild?.className).not.toContain("bg-team-black");
    expect(screen.getAllByText("Preto").some((el) => el.className.includes("text-fg"))).toBe(true);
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

  it("revela Laranja, Preto e Verde em cascata com 0, 40 e 80 ms", async () => {
    render(<SorteioPage />);
    await screen.findByRole("heading", { name: "Equilíbrio da linha" });

    for (const [label, delay] of [
      ["Laranja", "0ms"],
      ["Preto", "40ms"],
      ["Verde", "80ms"],
    ] as const) {
      const card = screen.getByRole("article", { name: `Time ${label}` });
      expect(card.className).toContain("fa-cascade-item");
      expect(card.style.animationDelay).toBe(delay);
    }
  });

  it("põe o goleiro primeiro, mostra GOL e a nota de cada jogador", async () => {
    render(<SorteioPage />);

    const card = await screen.findByRole("article", { name: "Time Laranja" });
    const players = within(card).getAllByRole("button");
    expect(players[0].getAttribute("aria-label")).toBe("Diego, goleiro do Laranja");
    expect(within(card).getByText("GOL 7,0")).toBeTruthy();
    expect(within(card).getAllByText("6,0")).toHaveLength(4);
    expect(within(card).getByText("4 na linha · média 6,00")).toBeTruthy();
  });

  it("seleciona no primeiro toque e Cancelar desfaz sem trocar", async () => {
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Ana, linha do Laranja" }));
    expect(screen.getByText("Selecione outro jogador para trocar")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ana, linha do Laranja, selecionado para troca" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText("Selecione outro jogador para trocar")).toBeNull();
    expect(api.swapPlayers).not.toHaveBeenCalled();
  });

  it("o segundo toque mostra a prévia, confirma a troca e recalcula a diferença", async () => {
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Ana, linha do Laranja" }));
    fireEvent.click(screen.getByRole("button", { name: "Gui, linha do Verde" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Prévia da troca" });
    expect(within(dialog).getByText(/Ana sai do Laranja/)).toBeTruthy();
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

  it("copia a lista com o texto do WhatsApp e mostra a semente no rodapé", async () => {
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
    expect(text).toContain("Laranja");
    expect(text).toContain("Diego (gol)");
  });

  it("Refazer pede confirmação antes de gerar outro sorteio", async () => {
    api.upcomingMatch.mockResolvedValue(makeMatch("Drawn"));
    api.getDraw.mockResolvedValue(confirmedDraw());
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Refazer" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Refazer o sorteio?" });
    expect(api.createDraw).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Refazer" }));
    await waitFor(() => expect(api.createDraw).toHaveBeenCalledWith("m1", undefined));
  });

  it("sem sorteio, o primário sortear times chama a API existente", async () => {
    api.getDraw.mockResolvedValue(null);
    render(<SorteioPage />);

    const sortear = await screen.findByRole("button", { name: "Sortear times" });
    expect(sortear.getAttribute("data-variant")).toBe("primary");
    fireEvent.click(sortear);
    await waitFor(() => expect(api.createDraw).toHaveBeenCalledWith("m1", undefined));
  });

  it("com prévia, confirmar escalação chama a API existente", async () => {
    render(<SorteioPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Confirmar escalação" }));
    await waitFor(() => expect(api.confirmDraw).toHaveBeenCalledWith("m1", "d1"));
  });
});
