// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Draw, LiveDay } from "@/lib/api";
import { ConfirmedTeams } from "./ConfirmedTeams";
import { PublicStandings } from "./DayBoard";

const day: LiveDay = {
  matchId: "m1",
  localDate: "2026-11-26",
  matchStatus: "InProgress",
  version: 3,
  teams: [
    { id: "t1", name: "Time Laranja", color: "Laranja" },
    { id: "t2", name: "Time Vermelho", color: "Vermelho" },
    { id: "t3", name: "Time Verde", color: "Verde" },
  ],
  games: [],
  standings: [
    { teamId: "t1", played: 2, wins: 1, winsRegular: 1, winsPenalties: 0, losses: 1, goalsFor: 3, goalsAgainst: 1, isDayLeader: true },
    { teamId: "t2", played: 1, wins: 1, winsRegular: 1, winsPenalties: 0, losses: 0, goalsFor: 2, goalsAgainst: 1, isDayLeader: false },
    { teamId: "t3", played: 1, wins: 0, winsRegular: 0, winsPenalties: 0, losses: 1, goalsFor: 0, goalsAgainst: 3, isDayLeader: false },
  ],
  players: [],
  suggestedNext: null,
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
      lineCount: 1,
      lineSum: 7,
      lineAverage: 7,
      goalkeeperName: "Muralha",
      goalkeeperRating: 8,
      totalSkill: 15,
      members: [
        { playerProfileId: "p2", displayName: "Bruno G", role: "Line", skillRating: 7, goalkeeperRating: null },
        { playerProfileId: "p1", displayName: "Muralha", role: "Goalkeeper", skillRating: null, goalkeeperRating: 8 },
      ],
    },
    {
      id: "t2",
      name: "Time Vermelho",
      color: "Vermelho",
      sortOrder: 2,
      lineCount: 1,
      lineSum: 7,
      lineAverage: 7,
      goalkeeperName: null,
      goalkeeperRating: null,
      totalSkill: 7,
      members: [{ playerProfileId: "p3", displayName: "Arrasca", role: "Line", skillRating: 7, goalkeeperRating: null }],
    },
  ],
};

afterEach(cleanup);

describe("Pelada ao vivo (04s)", () => {
  it("tabela com a cor do time, troféu do líder e G dourado", () => {
    render(<PublicStandings day={day} />);

    const table = screen.getByRole("table", { name: "Pelada ao vivo" });
    for (const header of ["Cor", "J", "V", "VP", "D", "SG", "G"]) {
      expect(within(table).getByRole("columnheader", { name: header })).toBeTruthy();
    }

    const leader = screen.getByRole("rowheader", { name: /Laranja/ }).closest("tr") as HTMLElement;
    expect(within(leader).getByRole("img", { name: "Líder do dia" })).toBeTruthy();
    const cells = within(leader).getAllByRole("cell");
    expect(cells.map((cell) => cell.textContent)).toEqual(["2", "1", "0", "1", "2", "3"]);
    expect(cells[5].querySelector(".text-fg-brand")).toBeTruthy();

    const other = screen.getByRole("rowheader", { name: /Vermelho/ }).closest("tr") as HTMLElement;
    expect(within(other).queryByRole("img", { name: "Líder do dia" })).toBeNull();
    expect(within(other).getAllByRole("cell")[5].querySelector(".text-fg-brand")).toBeNull();
  });

  it("times da rodada: goleiro primeiro, borda na cor do time e aviso de rodízio", () => {
    render(<ConfirmedTeams draw={draw} />);

    expect(screen.getByRole("heading", { name: "Times da rodada" })).toBeTruthy();
    const orange = screen.getByRole("heading", { name: "Laranja" }).closest("[data-tone]") as HTMLElement;
    expect(orange.className).toContain("border-team-orange");
    const orangePlayers = within(orange).getAllByRole("listitem");
    expect(orangePlayers[0].textContent).toContain("Muralha");
    expect(orangePlayers[0].textContent).toContain("· gol");

    const black = screen.getByRole("heading", { name: "Vermelho" }).closest("[data-tone]") as HTMLElement;
    expect(black.textContent).toContain("Gol em rodízio");
  });
});
