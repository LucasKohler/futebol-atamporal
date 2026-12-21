// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  listMatches: vi.fn(),
  getLive: vi.fn(),
  getRound: vi.fn(),
  closeLiveDay: vi.fn(),
  correctRoundV2: vi.fn(),
}));

const sessionMock = vi.hoisted(() => ({
  group: { id: "group-1", name: "Futebol Atemporal", slug: "futebol-atemporal", timeZoneId: "America/Sao_Paulo", role: "Admin" },
  user: null,
  loading: false,
  error: null,
  isAdmin: true,
  refresh: vi.fn(),
  applyUser: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  api: apiMock,
  ApiError: class ApiError extends Error {},
}));
vi.mock("@/lib/useSession", () => ({
  useSession: () => sessionMock,
  matchStatusLabel: (status: string) => status,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin/registro",
}));
vi.mock("@/components/admin/AdminShell", () => ({
  AdminShell: ({ children, title, stage }: { children: ReactNode; title?: string; stage?: { step: number; label: string; badge?: ReactNode } }) => (
    <div data-testid="admin-shell" data-title={title ?? ""} data-stage={stage ? `${stage.step}:${stage.label}` : ""}>
      {stage?.badge}
      {children}
    </div>
  ),
}));

import RegistroPage from "./page";

const LIVE_DAY = {
  matchId: "m1",
  localDate: "2026-12-05",
  matchStatus: "InProgress",
  version: 1,
  teams: [
    { id: "V", name: "Verde", color: "Verde" },
    { id: "P", name: "Preto", color: "Preto" },
    { id: "L", name: "Laranja", color: "Laranja" },
  ],
  games: [
    {
      id: "g1",
      order: 1,
      status: "InProgress",
      homeTeamId: "V",
      awayTeamId: "P",
      homeScore: 0,
      awayScore: 0,
      decidedByPenalties: false,
      goals: [],
      penaltyWinnerTeamId: null,
      winnerTeamId: null,
      penaltySaves: [],
    },
  ],
  standings: [],
  players: [],
  suggestedNext: null,
};

beforeEach(() => {
  apiMock.listMatches.mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Súmula / registro do dia", () => {
  it("mostra o estado vazio quando a API devolve a lista de partidas nula", async () => {
    const { container } = render(<RegistroPage />);

    expect(await screen.findByText("Nenhum dia de pelada com sorteio confirmado ainda.")).toBeTruthy();
    const day = screen.getByRole("combobox", { name: "Dia da pelada" });
    expect(day.textContent).toContain("Nenhum dia com sorteio");
    expect(container.querySelector("select")).toBeNull();
    expect(screen.queryByText(/list\.filter is not a function/)).toBeNull();
    expect(screen.queryByText(/Application error/)).toBeNull();
  });

  it("seleciona outro dia de pelada no seletor customizado em folha", async () => {
    apiMock.listMatches.mockResolvedValue([
      { id: "m1", title: "Pelada A", status: "InProgress", startsAt: "2026-12-05T18:00:00Z" },
      { id: "m2", title: "Pelada B", status: "Completed", startsAt: "2026-12-12T18:00:00Z" },
    ]);
    apiMock.getLive.mockImplementation((id: string) => Promise.resolve({ ...LIVE_DAY, matchId: id }));
    apiMock.getRound.mockResolvedValue(null);
    const { container } = render(<RegistroPage />);

    const day = await screen.findByRole("combobox", { name: "Dia da pelada" });
    await waitFor(() => expect(day.textContent).toContain("05/12/2026 · Pelada A · InProgress"));
    expect(container.querySelector("select")).toBeNull();

    fireEvent.click(day);
    const listbox = screen.getByRole("listbox", { name: "Dia da pelada" });
    expect(
      within(listbox).getByRole("option", { name: "05/12/2026 · Pelada A · InProgress" }).getAttribute("aria-selected"),
    ).toBe("true");
    fireEvent.click(within(listbox).getByRole("option", { name: "12/12/2026 · Pelada B · Completed" }));

    await waitFor(() => expect(apiMock.getLive).toHaveBeenCalledWith("m2"));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Dia da pelada" }).textContent).toContain(
      "12/12/2026 · Pelada B · Completed",
    );
  });

  it("moldura da etapa, selo Fora e segmentado Ao vivo / Checagem / Fim", async () => {
    apiMock.listMatches.mockResolvedValue([
      { id: "m1", title: "Pelada", status: "InProgress", startsAt: "2026-12-05T18:00:00Z" },
    ]);
    apiMock.getLive.mockResolvedValue(LIVE_DAY);
    apiMock.getRound.mockResolvedValue(null);

    render(<RegistroPage />);

    expect(await screen.findByRole("tab", { name: "Ao vivo (#1)" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Checagem (1)" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Fim" })).toBeTruthy();
    expect(screen.getByText("Fora: Laranja")).toBeTruthy();

    const shell = screen.getByTestId("admin-shell");
    expect(shell.getAttribute("data-stage")).toBe("3:Jogo");
    expect(shell.getAttribute("data-title")).toBe("");
    expect(screen.getByRole("heading", { level: 1, name: /Partida #1 · ao vivo/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Checagem (1)" }));
    expect(shell.getAttribute("data-title")).toBe("Checagem do dia");
    expect(shell.getAttribute("data-stage")).toBe("3:Súmula");
  });
});
