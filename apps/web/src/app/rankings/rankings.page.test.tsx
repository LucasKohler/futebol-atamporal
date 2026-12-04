// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SeasonStats } from "@/lib/api";

const h = vi.hoisted(() => ({
  router: { replace: vi.fn() },
  search: new URLSearchParams("aba=artilharia&mes=2026-11"),
  api: { season: vi.fn() },
  session: { current: null as unknown },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => h.router,
  useSearchParams: () => h.search,
  usePathname: () => "/rankings",
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/lib/useSession", () => ({
  useSession: () => h.session.current,
}));

vi.mock("@/lib/api", () => ({ api: h.api }));

import RankingsPage from "./page";

const scorer = (id: string, name: string, goals: number, position: number, isLeader: boolean) => ({
  playerProfileId: id,
  displayName: name,
  goals,
  position,
  isLeader,
});

const player = (id: string, name: string, extra: Partial<SeasonStats["players"][number]> = {}) => ({
  playerProfileId: id,
  displayName: name,
  roundsPlayed: 0,
  roundsWon: 0,
  gamesWon: 0,
  goals: 0,
  ownGoals: 0,
  bestPlayer: 0,
  bestGoalkeeper: 0,
  gamesWonOnPenalties: 0,
  penaltySaves: 0,
  ...extra,
});

const allSeason: SeasonStats = {
  year: 2026,
  month: null,
  timeZoneId: "America/Sao_Paulo",
  monthScorers: [],
  yearScorers: [scorer("admin", "Administrador", 5, 1, true), scorer("fabio", "Fábio", 4, 2, false), scorer("lucas", "Lucas 7", 2, 3, false)],
  colors: [],
  players: [
    player("admin", "Administrador", { roundsPlayed: 42, roundsWon: 26, goals: 38 }),
    player("fabio", "Fábio", { roundsPlayed: 39, roundsWon: 24, goals: 34 }),
    player("lucas", "Lucas 7", { roundsPlayed: 35, roundsWon: 20, goals: 25 }),
    player("sumido", "Sumido"),
  ],
  rounds: [
    { matchId: "r1", title: "Quinta", localDate: "2026-11-29", isLegacy: false, winnerColors: ["Laranja"], games: [] },
    { matchId: "r2", title: "Quinta", localDate: "2026-11-22", isLegacy: false, winnerColors: ["Preto"], games: [] },
    { matchId: "r3", title: "Sexta", localDate: "2026-10-30", isLegacy: false, winnerColors: ["Verde"], games: [] },
    { matchId: "r4", title: "Quinta", localDate: "2025-11-20", isLegacy: false, winnerColors: ["Laranja"], games: [] },
  ],
};

const periodSeason: SeasonStats = {
  year: 2026,
  month: 11,
  timeZoneId: "America/Sao_Paulo",
  monthScorers: [
    scorer("admin", "Administrador", 3, 1, true),
    scorer("fabio", "Fábio", 3, 1, true),
    scorer("henrique", "Henrique", 2, 3, false),
    scorer("lucas", "Lucas 7", 1, 4, false),
  ],
  yearScorers: allSeason.yearScorers,
  colors: [
    { color: "Verde", roundsWon: 0, wins: 10, draws: 2, losses: 10, goalsFor: 0, goalsAgainst: 0 },
    { color: "Laranja", roundsWon: 2, wins: 14, draws: 1, losses: 8, goalsFor: 0, goalsAgainst: 0 },
    { color: "Preto", roundsWon: 1, wins: 12, draws: 0, losses: 10, goalsFor: 0, goalsAgainst: 0 },
  ],
  players: [
    player("fabio", "Fábio", { bestPlayer: 2 }),
    player("gui", "Gui", { bestPlayer: 2 }),
    player("muralha", "Muralha", { bestGoalkeeper: 2 }),
    player("marcos", "Marcão", { bestGoalkeeper: 1 }),
  ],
  rounds: [
    { matchId: "r1", title: "Quinta", localDate: "2026-11-29", isLegacy: false, winnerColors: ["Laranja"], games: [] },
    { matchId: "r2", title: "Quinta", localDate: "2026-11-22", isLegacy: false, winnerColors: ["Preto"], games: [] },
  ],
};

beforeEach(() => {
  h.search = new URLSearchParams("aba=artilharia&mes=2026-11");
  h.router.replace.mockReset();
  h.api.season.mockReset().mockImplementation(async (_groupId: string, _year?: number, _month?: number, all?: boolean) =>
    all ? allSeason : periodSeason,
  );
  h.session.current = {
    user: {
      id: "u1",
      phone: "11988880000",
      registeredName: "Lucas Silva",
      displayName: "Lucas 7",
      playerProfileId: "lucas",
      memberships: [],
    },
    group: { id: "g1", name: "Pelada", slug: "pelada", timeZoneId: "America/Sao_Paulo", role: "Player" },
    loading: false,
    error: null,
    isAdmin: false,
    refresh: vi.fn(),
    applyUser: vi.fn(),
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Rankings em 4 abas", () => {
  it("mostra o título, as abas na ordem e os chips de mês e ano", async () => {
    render(<RankingsPage />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("RANKINGS");
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Artilharia", "Cores e rodadas", "Prêmios", "Histórico"]);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");

    expect(await screen.findByRole("button", { name: "Novembro" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Outubro" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "2026" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "2025" })).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Prêmios" }));
    expect(h.router.replace).toHaveBeenCalledWith("?aba=premios&mes=2026-11");
  });

  it("Artilharia: título com o mês em dourado, frase de liderança, pódio em cascata e selo Você", async () => {
    render(<RankingsPage />);

    expect(await screen.findByRole("heading", { level: 2, name: /ARTILHEIRO DE NOVEMBRO/ })).toBeTruthy();
    expect(screen.getByText("NOVEMBRO").className).toContain("text-fg-brand");
    expect(screen.getByText("Administrador e Fábio dividem a liderança · 3 gols")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Artilheiro de 2026" })).toBeTruthy();
    expect(screen.getAllByText("Você").length).toBeGreaterThan(0);

    await waitFor(() => expect(document.querySelectorAll(".fa-cascade-item")).toHaveLength(3));
    const rows = screen.getAllByRole("listitem");
    expect(rows[0].textContent).toContain("1º");
    expect(rows[0].textContent).toContain("Administrador");
    expect(rows[1].textContent).toContain("Fábio");
    expect(rows[2].textContent).toContain("3º");
    expect(rows[2].textContent).toContain("Henrique");
  });

  it("troca de mês atualiza a URL e os números sem cascata", async () => {
    const { rerender } = render(<RankingsPage />);
    await waitFor(() => expect(document.querySelectorAll(".fa-cascade-item")).toHaveLength(3));

    fireEvent.click(screen.getByRole("button", { name: "Outubro" }));
    expect(h.router.replace).toHaveBeenCalledWith("?aba=artilharia&mes=2026-10");

    h.search = new URLSearchParams("aba=artilharia&mes=2026-10");
    rerender(<RankingsPage />);

    await waitFor(() => expect(document.querySelectorAll(".fa-cascade-item")).toHaveLength(0));
    expect(await screen.findByRole("heading", { level: 2, name: /ARTILHEIRO DE OUTUBRO/ })).toBeTruthy();
  });

  it("a cascata roda na primeira exibição da aba e não volta ao retornar a ela", async () => {
    const { rerender } = render(<RankingsPage />);
    await waitFor(() => expect(document.querySelectorAll(".fa-cascade-item")).toHaveLength(3));

    h.search = new URLSearchParams("aba=cores&mes=2026-11");
    rerender(<RankingsPage />);
    expect(await screen.findByRole("heading", { level: 2, name: /CORES EM NOVEMBRO/ })).toBeTruthy();
    expect(document.querySelectorAll(".fa-cascade-item")).toHaveLength(0);

    h.search = new URLSearchParams("aba=artilharia&mes=2026-11");
    rerender(<RankingsPage />);
    expect(await screen.findByRole("heading", { level: 2, name: /ARTILHEIRO DE NOVEMBRO/ })).toBeTruthy();
    expect(document.querySelectorAll(".fa-cascade-item")).toHaveLength(0);
  });

  it("mantém a cascata quando o conteúdo aparece depois da sessão carregar", async () => {
    const ready = h.session.current;
    h.session.current = { ...(ready as object), group: null, loading: true };
    const { rerender } = render(<RankingsPage />);
    expect(screen.getByText("Carregando…")).toBeTruthy();

    h.session.current = ready;
    rerender(<RankingsPage />);
    await waitFor(() => expect(document.querySelectorAll(".fa-cascade-item")).toHaveLength(3));
  });

  it("Cores e rodadas: aproveitamento por cor, campeão do dia e selo Fechada", async () => {
    h.search = new URLSearchParams("aba=cores&mes=2026-11");
    render(<RankingsPage />);

    expect(await screen.findByRole("heading", { level: 2, name: /CORES EM NOVEMBRO/ })).toBeTruthy();
    expect(screen.getByText("61% · 14 vitórias")).toBeTruthy();
    expect(screen.getByText("55% · 12 vitórias")).toBeTruthy();
    expect(screen.getByText("45% · 10 vitórias")).toBeTruthy();
    expect(screen.getByText("29/11/2026 · Quinta")).toBeTruthy();
    expect(screen.getByText("Campeão do dia: Laranja")).toBeTruthy();
    expect(screen.getAllByText("Fechada")).toHaveLength(2);
  });

  it("sem rodadas no período mostra estado vazio", async () => {
    h.search = new URLSearchParams("aba=cores&mes=2026-11");
    h.api.season.mockImplementation(async (_groupId: string, _year?: number, _month?: number, all?: boolean) =>
      all ? allSeason : { ...periodSeason, colors: [], rounds: [] },
    );
    render(<RankingsPage />);

    expect(await screen.findByText("Sem rodadas no período")).toBeTruthy();
    expect(screen.getByText("Sem cores no período")).toBeTruthy();
  });

  it("link direto abre Prêmios com empate no 1º lugar", async () => {
    h.search = new URLSearchParams("?aba=premios&mes=2026-11");
    render(<RankingsPage />);

    expect(screen.getByRole("tab", { name: "Prêmios" }).getAttribute("aria-selected")).toBe("true");
    expect(await screen.findByRole("heading", { level: 2, name: /CRAQUES DE NOVEMBRO/ })).toBeTruthy();
    expect(screen.getByText("Melhor Goleiro do mês")).toBeTruthy();
    expect(screen.getByText("Fábio")).toBeTruthy();
    expect(screen.getByText("Gui")).toBeTruthy();
    expect(screen.getByText("Muralha")).toBeTruthy();

    const rows = screen.getAllByRole("listitem");
    expect(rows[0].textContent).toContain("1º");
    expect(rows[1].textContent).toContain("1º");
  });

  it("Histórico: totais gerais e tabela ordenada por vitórias, com a temporada completa", async () => {
    h.search = new URLSearchParams("?aba=historico&mes=2026-11");
    render(<RankingsPage />);

    const region = await screen.findByRole("region", { name: "GERAL · HISTÓRICO" });
    expect(screen.getByText("RODADAS").parentElement?.textContent).toContain("4");
    expect(screen.getByText("GOLS").parentElement?.textContent).toContain("97");
    expect(screen.getByText("ATLETAS").parentElement?.textContent).toContain("3");

    const rows = within(region).getAllByRole("row");
    expect(rows.slice(1).map((row) => within(row).getAllByRole("rowheader")[0]?.textContent?.replace("Você", ""))).toEqual([
      "Administrador",
      "Fábio",
      "Lucas 7",
    ]);
    expect(h.api.season).toHaveBeenCalledWith("g1", undefined, undefined, true);
    expect(h.api.season).toHaveBeenCalledWith("g1", 2026, 11);
  });

  it("mostra o rodapé de regras com o fuso do grupo", async () => {
    render(<RankingsPage />);
    expect(await screen.findByText("Fuso America/Sao_Paulo · Gol contra não conta · Empate divide a liderança.")).toBeTruthy();
  });
});
