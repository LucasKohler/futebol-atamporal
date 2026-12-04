// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { LiveDay, LiveGame } from "@/lib/api";

const api = vi.hoisted(() => ({ addLiveGoal: vi.fn(), removeLiveGoal: vi.fn(), finishLiveGame: vi.fn(), updateLiveGame: vi.fn(), startLiveGame: vi.fn() }));
vi.mock("@/lib/api", () => ({ api }));

import { LiveTab, type Mutate } from "./LiveTab";

const teams = [
  { id: "V", name: "Verde", color: "Verde" },
  { id: "P", name: "Preto", color: "Preto" },
  { id: "L", name: "Laranja", color: "Laranja" },
];
const player = (id: string, name: string, teamId: string, gk = false) => ({
  playerProfileId: id,
  displayName: name,
  teamId,
  present: true,
  playedGoalkeeper: gk,
  goals: 0,
  ownGoals: 0,
  gamesWon: 0,
  gamesWonOnPenalties: 0,
  penaltySaves: 0,
  teamGoalsConceded: null,
  soleGoalkeeperForTeam: gk,
});
const game = (o: Partial<LiveGame> = {}): LiveGame => ({
  id: "g3",
  order: 3,
  status: "InProgress",
  homeTeamId: "V",
  awayTeamId: "P",
  homeScore: 2,
  awayScore: 1,
  decidedByPenalties: false,
  goals: [
    { id: "x1", playerProfileId: "joao", displayName: "João", ownGoal: false, teamCreditedId: "V" },
    { id: "x2", playerProfileId: "fabio", displayName: "Fábio", ownGoal: false, teamCreditedId: "P" },
    { id: "x3", playerProfileId: "joao", displayName: "João", ownGoal: false, teamCreditedId: "V" },
  ],
  penaltyWinnerTeamId: null,
  winnerTeamId: null,
  penaltySaves: [],
  ...o,
});
const day = (g: LiveGame = game()): LiveDay =>
  ({
    matchId: "m1",
    localDate: "2026-11-29",
    matchStatus: "InProgress",
    version: 7,
    teams,
    games: [g],
    standings: [],
    players: [player("muralha", "Muralha", "V", true), player("joao", "João", "V"), player("marcao", "Marcão", "P", true), player("fabio", "Fábio", "P")],
    suggestedNext: null,
  }) as unknown as LiveDay;

afterEach(cleanup);

function setup(mutate: Mutate, d = day()) {
  return render(
    <ToastProvider>
      <LiveTab day={d} busy={false} mutate={mutate} onGoToCheck={() => {}} />
    </ToastProvider>,
  );
}

describe("Súmula ao vivo (16b)", () => {
  it("placar em Barlow 47, último autor e Desfazer com o nome sempre visível", () => {
    setup(vi.fn(() => Promise.resolve(true)));
    expect(screen.getByLabelText("Verde 2 gols").className).toContain("text-display-score");
    expect(screen.getByRole("button", { name: /Desfazer o último gol do Verde, de João/ }).textContent).toContain("Desfazer · João");
  });

  it("botões de gol têm alvo de 56 px e nome sem corte", () => {
    setup(vi.fn(() => Promise.resolve(true)));
    const b = screen.getByRole("button", { name: "Gol de João (Verde)" });
    expect(b.className).toContain("min-h-touch-game");
    expect(b.innerHTML).not.toContain("truncate");
  });

  it("tocar no jogador envia o gol na hora e pisca na cor do time", async () => {
    const mutate = vi.fn(() => Promise.resolve(true));
    setup(mutate);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Gol de João (Verde)" }));
    });
    expect(mutate).toHaveBeenCalledTimes(1);
    const b = screen.getByRole("button", { name: "Gol de João (Verde)" });
    expect(b.className).toContain("fa-team-flash");
    expect(b.getAttribute("style")).toContain("--team-flash: var(--team-green)");
  });

  it("falha ao salvar o gol mostra toast com Tentar de novo reaproveitando o mesmo gol", async () => {
    const mutate = vi.fn<Mutate>(() => Promise.resolve(false));
    setup(mutate);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Gol de João (Verde)" }));
    });
    expect(await screen.findByText("Gol de João não foi salvo.")).toBeTruthy();
    const firstCall = mutate.mock.calls[0][0];
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    });
    expect(mutate).toHaveBeenCalledTimes(2);
    // Mesmo goalId nas duas tentativas (idempotente no servidor).
    api.addLiveGoal.mockResolvedValue(day());
    await firstCall(7, day());
    await mutate.mock.calls[1][0](7, day());
    expect(api.addLiveGoal.mock.calls[0][2].goalId).toBe(api.addLiveGoal.mock.calls[1][2].goalId);
  });

  it("desfazer avisa Gol desfeito", async () => {
    setup(vi.fn(() => Promise.resolve(true)));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Desfazer o último gol do Verde/ }));
    });
    expect(await screen.findByText("Gol desfeito")).toBeTruthy();
  });

  it("empate mostra o painel de pênaltis com alvos de 56 px", () => {
    setup(vi.fn(() => Promise.resolve(true)), day(game({ homeScore: 1, awayScore: 1 })));
    expect(screen.getByText("Empate · disputa de pênaltis")).toBeTruthy();
    const radio = screen.getAllByRole("radio")[0].closest("label")!;
    expect(radio.className).toContain("min-h-touch-game");
  });
});
