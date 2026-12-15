// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveDay } from "@/lib/api";

vi.mock("@/lib/useSession", () => ({ useSession: () => ({ group: { id: "g1" } }) }));
vi.mock("@/components/live/DayBoard", () => ({ colorResolver: () => (id: string) => ({ V: "Verde", L: "Laranja" })[id] ?? id, standingColumns: () => [] }));
const api = vi.hoisted(() => ({ listPlayers: vi.fn(), paymentSettings: vi.fn(), updateLivePresence: vi.fn(), closeLiveDay: vi.fn() }));
vi.mock("@/lib/api", () => ({ api }));

import { CloseDayTab } from "./CloseDayTab";

const pl = (id: string, name: string, teamId: string, o: Record<string, unknown> = {}) => ({
  playerProfileId: id,
  displayName: name,
  teamId,
  present: true,
  playedGoalkeeper: false,
  goals: 0,
  ownGoals: 0,
  gamesWon: 0,
  gamesWonOnPenalties: 0,
  penaltySaves: 0,
  teamGoalsConceded: null,
  soleGoalkeeperForTeam: false,
  ...o,
});
const day = (status = "AwaitingClose") =>
  ({
    matchId: "m1",
    localDate: "2026-12-04",
    matchStatus: status,
    version: 9,
    teams: [],
    games: [{ id: "g1", status: "Finished" }],
    standings: [],
    players: [
      pl("gui", "Gui", "L", { goals: 2, gamesWon: 1 }),
      pl("fabio", "Fábio", "V", { goals: 1, gamesWon: 2, gamesWonOnPenalties: 2 }),
      pl("muralha", "Muralha", "V", { playedGoalkeeper: true }),
      pl("mensal", "Mensal", "L"),
      pl("faltou", "Faltou", "L", { present: false }),
    ],
    suggestedNext: null,
  }) as unknown as LiveDay;

beforeEach(() => {
  api.listPlayers.mockResolvedValue([{ playerProfileId: "mensal", isMonthlyMember: true }, { playerProfileId: "muralha", isMonthlyMember: true }]);
  api.paymentSettings.mockResolvedValue({ defaultMatchDayFee: 25 });
});
afterEach(cleanup);

describe("Fim e melhores (18b)", () => {
  it("resumo: só avulsos presentes recebem diária; mensalistas não pagam", async () => {
    render(<CloseDayTab day={day()} round={null} busy={false} mutate={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText(/2 diaristas presentes receberão diária de R\$\s25,00/)).toBeTruthy();
    expect(screen.getByText(/Mensalistas ativos não pagam diária/)).toBeTruthy();
    expect(screen.getByText("4 presentes · 1 no gol")).toBeTruthy();
  });

  it("prêmios com Sem prêmio e resumo de gols e vitórias", async () => {
    render(<CloseDayTab day={day()} round={null} busy={false} mutate={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getAllByRole("option", { name: "Sem prêmio" }).length).toBe(2);
    expect(screen.getAllByRole("option", { name: /Gui · Laranja \(2 gols · 1 vitória\)/ }).length).toBeGreaterThan(0);
  });

  it("concluir pede confirmação com quantidade e valor e celebra ao lançar", async () => {
    const onClose = vi.fn(() => Promise.resolve(true));
    render(<CloseDayTab day={day()} round={null} busy={false} mutate={vi.fn()} onClose={onClose} />);
    await screen.findByText(/2 diaristas presentes/);
    fireEvent.click(screen.getByRole("button", { name: "Concluir dia e lançar diárias" }));
    const dialog = screen.getByRole("alertdialog", { name: "Concluir a pelada?" });
    expect(dialog.textContent).toMatch(/As diárias de 2 diaristas \(R\$\s25,00\) serão lançadas agora/);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirmar e lançar diárias" }));
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledWith(expect.objectContaining({ expectedLiveVersion: 9 })));
    expect(await screen.findByText(/Rodada concluída · 2 diárias lançadas/)).toBeTruthy();
  });

  it("presença vira chip Veio/Gol com estado acessível", () => {
    const mutate = vi.fn();
    render(<CloseDayTab day={day()} round={null} busy={false} mutate={mutate} onClose={vi.fn()} />);
    const veio = screen.getByRole("button", { name: "Gui presente" });
    expect(veio.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(veio);
    expect(mutate).toHaveBeenCalled();
  });
});
