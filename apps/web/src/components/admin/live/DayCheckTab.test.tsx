// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveDay, LiveGame, RoundResult, RoundSheetV2 } from "@/lib/api";
import type { Mutate } from "@/components/admin/live/LiveTab";

const apiMock = vi.hoisted(() => ({
  updateLiveGame: vi.fn(),
  deleteLiveGame: vi.fn(),
  startLiveGame: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      updateLiveGame: apiMock.updateLiveGame,
      deleteLiveGame: apiMock.deleteLiveGame,
      startLiveGame: apiMock.startLiveGame,
    },
  };
});

import { DayCheckTab } from "./DayCheckTab";

const TEAMS: LiveDay["teams"] = [
  { id: "team-orange", name: "Laranja", color: "Laranja" },
  { id: "team-black", name: "Preto", color: "Preto" },
  { id: "team-green", name: "Verde", color: "Verde" },
];

const PLAYERS: LiveDay["players"] = [
  { playerProfileId: "p-orange-1", displayName: "Gui", teamId: "team-orange", present: true, playedGoalkeeper: false, goals: 2, ownGoals: 0, gamesWon: 1, gamesWonOnPenalties: 0, penaltySaves: 0, teamGoalsConceded: null, soleGoalkeeperForTeam: false },
  { playerProfileId: "p-orange-2", displayName: "Leo", teamId: "team-orange", present: true, playedGoalkeeper: false, goals: 1, ownGoals: 0, gamesWon: 1, gamesWonOnPenalties: 0, penaltySaves: 0, teamGoalsConceded: null, soleGoalkeeperForTeam: false },
  { playerProfileId: "p-black-1", displayName: "Téo", teamId: "team-black", present: true, playedGoalkeeper: false, goals: 1, ownGoals: 0, gamesWon: 0, gamesWonOnPenalties: 0, penaltySaves: 0, teamGoalsConceded: null, soleGoalkeeperForTeam: false },
  { playerProfileId: "p-green-1", displayName: "Fábio", teamId: "team-green", present: true, playedGoalkeeper: true, goals: 1, ownGoals: 0, gamesWon: 1, gamesWonOnPenalties: 1, penaltySaves: 0, teamGoalsConceded: 1, soleGoalkeeperForTeam: true },
  { playerProfileId: "p-green-2", displayName: "Henrique", teamId: "team-green", present: true, playedGoalkeeper: false, goals: 1, ownGoals: 0, gamesWon: 0, gamesWonOnPenalties: 0, penaltySaves: 0, teamGoalsConceded: null, soleGoalkeeperForTeam: false },
];

const GAME_1: LiveGame = {
  id: "game-1",
  order: 1,
  status: "Finished",
  homeTeamId: "team-orange",
  awayTeamId: "team-black",
  homeScore: 2,
  awayScore: 1,
  decidedByPenalties: false,
  goals: [
    { id: "g1", playerProfileId: "p-orange-1", displayName: "Gui", ownGoal: false, teamCreditedId: "team-orange" },
    { id: "g2", playerProfileId: "p-orange-2", displayName: "Leo", ownGoal: false, teamCreditedId: "team-orange" },
    { id: "g3", playerProfileId: "p-black-1", displayName: "Téo", ownGoal: false, teamCreditedId: "team-black" },
  ],
  penaltyWinnerTeamId: null,
  winnerTeamId: "team-orange",
  penaltySaves: [],
};

const GAME_2: LiveGame = {
  id: "game-2",
  order: 2,
  status: "Finished",
  homeTeamId: "team-orange",
  awayTeamId: "team-green",
  homeScore: 1,
  awayScore: 1,
  decidedByPenalties: true,
  goals: [
    { id: "g4", playerProfileId: "p-orange-1", displayName: "Gui", ownGoal: false, teamCreditedId: "team-orange" },
    { id: "g5", playerProfileId: "p-green-1", displayName: "Fábio", ownGoal: false, teamCreditedId: "team-green" },
  ],
  penaltyWinnerTeamId: "team-green",
  winnerTeamId: "team-green",
  penaltySaves: [],
};

const GAME_3: LiveGame = {
  id: "game-3",
  order: 3,
  status: "InProgress",
  homeTeamId: "team-green",
  awayTeamId: "team-black",
  homeScore: 1,
  awayScore: 1,
  decidedByPenalties: false,
  goals: [
    { id: "g6", playerProfileId: "p-green-2", displayName: "Henrique", ownGoal: false, teamCreditedId: "team-green" },
    { id: "g7", playerProfileId: "p-black-1", displayName: "Téo", ownGoal: false, teamCreditedId: "team-black" },
  ],
  penaltyWinnerTeamId: null,
  winnerTeamId: null,
  penaltySaves: [],
};

const STANDINGS: LiveDay["standings"] = [
  { teamId: "team-orange", played: 2, wins: 1, winsRegular: 1, winsPenalties: 0, losses: 1, goalsFor: 3, goalsAgainst: 2, isDayLeader: true },
  { teamId: "team-green", played: 1, wins: 1, winsRegular: 0, winsPenalties: 1, losses: 0, goalsFor: 1, goalsAgainst: 1, isDayLeader: false },
  { teamId: "team-black", played: 1, wins: 0, winsRegular: 0, winsPenalties: 0, losses: 1, goalsFor: 1, goalsAgainst: 2, isDayLeader: false },
];

function makeDay(overrides: Partial<LiveDay> = {}): LiveDay {
  return {
    matchId: "match-1",
    localDate: "2026-12-04",
    matchStatus: "InProgress",
    version: 4,
    teams: TEAMS,
    games: [GAME_1, GAME_2, GAME_3],
    standings: STANDINGS,
    players: PLAYERS,
    suggestedNext: null,
    ...overrides,
  };
}

/** Depois de corrigir o gol 2 da #1 para o Preto: Laranja 1 × 2 Preto. */
const DAY_AFTER_EDIT = makeDay({
  games: [
    {
      ...GAME_1,
      homeScore: 1,
      awayScore: 2,
      winnerTeamId: "team-black",
      goals: [GAME_1.goals[0], { ...GAME_1.goals[1], playerProfileId: "p-black-1", displayName: "Téo", teamCreditedId: "team-black" }, GAME_1.goals[2]],
    },
    GAME_2,
    GAME_3,
  ],
  standings: [
    { teamId: "team-black", played: 1, wins: 1, winsRegular: 1, winsPenalties: 0, losses: 0, goalsFor: 2, goalsAgainst: 1, isDayLeader: true },
    { teamId: "team-green", played: 1, wins: 1, winsRegular: 0, winsPenalties: 1, losses: 0, goalsFor: 1, goalsAgainst: 1, isDayLeader: false },
    { teamId: "team-orange", played: 2, wins: 0, winsRegular: 0, winsPenalties: 0, losses: 2, goalsFor: 2, goalsAgainst: 3, isDayLeader: false },
  ],
});

const COMPLETED_DAY = makeDay({
  matchStatus: "Completed",
  games: [GAME_1],
  standings: [
    { teamId: "team-orange", played: 1, wins: 1, winsRegular: 1, winsPenalties: 0, losses: 0, goalsFor: 2, goalsAgainst: 1, isDayLeader: true },
    { teamId: "team-black", played: 1, wins: 0, winsRegular: 0, winsPenalties: 0, losses: 1, goalsFor: 1, goalsAgainst: 2, isDayLeader: false },
    { teamId: "team-green", played: 0, wins: 0, winsRegular: 0, winsPenalties: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, isDayLeader: false },
  ],
});

function chooseAuthor(index: number, optionName: RegExp) {
  fireEvent.click(screen.getByRole("combobox", { name: (name) => name.startsWith(`Autor do gol ${index}:`) }));
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: optionName }));
}

function rowCells(name: RegExp): string[] {
  const row = screen.getByRole("rowheader", { name }).closest("tr");
  if (!row) throw new Error("linha da tabela não encontrada");
  return within(row).getAllByRole("cell").map((cell) => cell.textContent ?? "");
}

function Harness({ initial, onGoToClose }: { initial: LiveDay; onGoToClose?: () => void }) {
  const [day, setDay] = useState(initial);
  const mutate: Mutate = async (fn) => {
    setDay(await fn(day.version, day));
    return true;
  };
  return (
    <DayCheckTab
      day={day}
      round={null}
      busy={false}
      mutate={mutate}
      onCorrect={async () => true}
      onGoToClose={onGoToClose}
    />
  );
}

beforeEach(() => {
  apiMock.updateLiveGame.mockReset();
  apiMock.deleteLiveGame.mockReset();
  apiMock.startLiveGame.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("Checagem do dia", () => {
  it("mostra o dia, o selo e a tabela do dia com TeamDot", () => {
    render(<Harness initial={makeDay()} />);

    expect(screen.getByRole("heading", { level: 2, name: "DIA 04/12/2026" })).toBeTruthy();
    expect(screen.getByText("Dia em andamento")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Tabela do dia" })).toBeTruthy();
    for (const header of ["Cor", "J", "V", "VP", "D", "SG", "G"]) {
      expect(screen.getByRole("columnheader", { name: header })).toBeTruthy();
    }
    expect(document.querySelectorAll("[data-team-dot]")).toHaveLength(3);
    expect(rowCells(/^Laranja/)).toEqual(["2", "1", "0", "1", "1", "3"]);
    expect(rowCells(/^Verde/)).toEqual(["1", "1", "1", "0", "0", "1"]);
    expect(rowCells(/^Preto/)).toEqual(["1", "0", "0", "1", "-1", "1"]);
  });

  it("lista as partidas com placar, vencedor, gols e pênaltis, com um único primário", () => {
    const onGoToClose = vi.fn();
    render(<Harness initial={makeDay()} onGoToClose={onGoToClose} />);

    const game1 = screen.getByRole("article", { name: "Partida #1" });
    expect(within(game1).getByText("PARTIDA #1")).toBeTruthy();
    expect(within(game1).getByText("Laranja 2 × 1 Preto")).toBeTruthy();
    expect(within(game1).getByText("Vencedor: Laranja")).toBeTruthy();
    expect(within(game1).getByText("Gols: Gui, Leo, Téo")).toBeTruthy();
    expect(within(game1).getByRole("button", { name: /Editar partida 1/ })).toBeTruthy();

    const game2 = screen.getByRole("article", { name: "Partida #2" });
    expect(within(game2).getByText("Laranja 1 × 1 Verde · pênaltis: Verde")).toBeTruthy();
    expect(within(game2).getByText("Vencedor: Verde")).toBeTruthy();
    expect(within(game2).getByText("Gols: Gui, Fábio")).toBeTruthy();

    const game3 = screen.getByRole("article", { name: "Partida #3" });
    expect(within(game3).getByText("Verde 1 × 1 Preto")).toBeTruthy();
    expect(within(game3).getByText("Em andamento")).toBeTruthy();
    expect(within(game3).getByText("Gols: Henrique, Téo")).toBeTruthy();
    expect(within(game3).queryByRole("button", { name: /Editar partida 3/ })).toBeNull();

    const add = screen.getByRole("button", { name: "+ Adicionar partida esquecida" });
    expect(add.getAttribute("data-variant")).toBe("secondary");
    const primary = screen.getByRole("button", { name: "Ir para Fim & melhores" });
    expect(primary.getAttribute("data-variant")).toBe("primary");
    expect(document.querySelectorAll('button[data-variant="primary"]')).toHaveLength(1);

    fireEvent.click(primary);
    expect(onGoToClose).toHaveBeenCalledTimes(1);
  });

  it("adiciona partida esquecida chamando a API com a posição escolhida", async () => {
    apiMock.startLiveGame.mockResolvedValueOnce(makeDay());
    render(<Harness initial={makeDay()} />);

    fireEvent.click(screen.getByRole("button", { name: "+ Adicionar partida esquecida" }));
    const editor = screen.getByRole("group", { name: "Nova partida (já jogada)" });
    fireEvent.click(within(editor).getByRole("radio", { name: "Laranja" }));
    fireEvent.click(within(editor).getByRole("button", { name: "Inserir partida" }));

    await waitFor(() => expect(apiMock.startLiveGame).toHaveBeenCalledTimes(1));
    expect(apiMock.startLiveGame).toHaveBeenCalledWith("match-1", {
      homeTeamId: "team-orange",
      awayTeamId: "team-black",
      insertAt: 3,
      goals: [],
      penaltyWinnerTeamId: "team-orange",
      penaltySaves: [],
      expectedVersion: 4,
    });
    expect(screen.queryByRole("group", { name: "Nova partida (já jogada)" })).toBeNull();
  });

  it("editor de partida usa seletores em folha para as cores e agrupa autores por time", () => {
    render(<Harness initial={makeDay()} />);

    fireEvent.click(screen.getByRole("button", { name: /Editar partida 1/ }));
    const editor = screen.getByRole("group", { name: "Editar Partida #1" });
    expect(editor.querySelector("select")).toBeNull();
    expect(within(editor).getByRole("combobox", { name: "Cor 1" }).textContent).toContain("Laranja");
    expect(within(editor).getByRole("combobox", { name: "Cor 2" }).textContent).toContain("Preto");

    fireEvent.click(within(editor).getByRole("combobox", { name: /^Autor do gol 1:/ }));
    let listbox = screen.getByRole("listbox", { name: /Autor do gol 1/ });
    const laranjaGroup = within(listbox).getByRole("group", { name: "Laranja" });
    expect(within(laranjaGroup).getAllByRole("option").map((option) => option.getAttribute("data-option-id"))).toEqual([
      "p-orange-1",
      "p-orange-2",
    ]);
    expect(within(within(listbox).getByRole("group", { name: "Preto" })).getByRole("option", { name: /Téo/ })).toBeTruthy();
    expect(within(listbox).queryByRole("group", { name: "Verde" })).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(within(editor).getByRole("combobox", { name: "Cor 1" }));
    fireEvent.click(within(screen.getByRole("listbox", { name: "Cor 1" })).getByRole("option", { name: /Verde/ }));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(within(editor).getByRole("combobox", { name: "Cor 1" }).textContent).toContain("Verde");

    fireEvent.click(within(editor).getByRole("combobox", { name: /^Autor do gol 1:/ }));
    listbox = screen.getByRole("listbox", { name: /Autor do gol 1/ });
    expect(within(listbox).getByRole("group", { name: "Verde" })).toBeTruthy();
    expect(within(listbox).getByRole("group", { name: "Preto" })).toBeTruthy();
    expect(within(listbox).queryByRole("group", { name: "Laranja" })).toBeNull();
  });

  it("posição da partida esquecida usa seletor em folha e envia a posição escolhida", async () => {
    apiMock.startLiveGame.mockResolvedValueOnce(makeDay());
    render(<Harness initial={makeDay()} />);

    fireEvent.click(screen.getByRole("button", { name: "+ Adicionar partida esquecida" }));
    expect(document.querySelector("select")).toBeNull();
    const position = screen.getByRole("combobox", { name: "Posição da partida esquecida" });
    expect(position.textContent).toContain("#3");
    fireEvent.click(position);
    fireEvent.click(
      within(screen.getByRole("listbox", { name: "Posição da partida esquecida" })).getByRole("option", { name: "#2" }),
    );
    expect(screen.getByRole("combobox", { name: "Posição da partida esquecida" }).textContent).toContain("#2");

    const editor = screen.getByRole("group", { name: "Nova partida (já jogada)" });
    fireEvent.click(within(editor).getByRole("radio", { name: "Laranja" }));
    fireEvent.click(within(editor).getByRole("button", { name: "Inserir partida" }));

    await waitFor(() => expect(apiMock.startLiveGame).toHaveBeenCalledTimes(1));
    expect(apiMock.startLiveGame).toHaveBeenCalledWith("match-1", expect.objectContaining({ insertAt: 2 }));
  });

  it("escolhe o autor do gol em PlayerSelect com avatar/iniciais e bolinha da cor, sem '(Cor)' no nome", () => {
    const playersWithPhoto = PLAYERS.map((p) => (p.playerProfileId === "p-orange-1" ? { ...p, photoUrl: "/gui.png" } : p));
    render(<Harness initial={makeDay({ players: playersWithPhoto })} />);

    fireEvent.click(screen.getByRole("button", { name: /Editar partida 1/ }));
    const trigger = screen.getByRole("combobox", { name: /^Autor do gol 1:/ });
    expect(trigger.textContent).toContain("Gui");
    fireEvent.click(trigger);

    const listbox = screen.getByRole("listbox", { name: /Autor do gol 1/ });
    expect(within(listbox).getByRole("option", { name: "Autor…" })).toBeTruthy();
    const gui = within(listbox).getByRole("option", { name: /Gui/ });
    expect(gui.querySelector("img")?.getAttribute("src")).toBe("/gui.png");
    expect(gui.querySelector("[data-team-dot]")).toBeTruthy();
    expect(within(gui).getByText("Laranja", { selector: ".sr-only" })).toBeTruthy();

    const teo = within(listbox).getByRole("option", { name: /Téo/ });
    expect(teo.querySelector("img")).toBeNull();
    expect(within(teo).getByText("T")).toBeTruthy();
    expect(within(teo).getByText("Preto", { selector: ".sr-only" })).toBeTruthy();
    expect(screen.queryByText(/\((Laranja|Preto|Verde)\)/)).toBeNull();

    fireEvent.click(teo);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("combobox", { name: /^Autor do gol 1: Téo/ })).toBeTruthy();
    expect(screen.getByText("Placar: Laranja 1 × 2 Preto")).toBeTruthy();
  });

  it("aria-label do gatilho do autor do gol inclui o time do autor selecionado", () => {
    render(<Harness initial={makeDay()} />);

    fireEvent.click(screen.getByRole("button", { name: /Editar partida 1/ }));
    expect(screen.getByRole("combobox", { name: "Autor do gol 1: Gui (Laranja)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("combobox", { name: "Autor do gol 1: Gui (Laranja)" }));
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Téo/ }));
    expect(screen.getByRole("combobox", { name: "Autor do gol 1: Téo (Preto)" })).toBeTruthy();
    expect(screen.queryByText(/\((Laranja|Preto|Verde)\)/)).toBeNull();
  });

  it("editar o placar recalcula a tabela do dia", async () => {
    apiMock.updateLiveGame.mockResolvedValueOnce(DAY_AFTER_EDIT);
    render(<Harness initial={makeDay()} />);

    expect(rowCells(/^Laranja/)).toEqual(["2", "1", "0", "1", "1", "3"]);

    fireEvent.click(screen.getByRole("button", { name: /Editar partida 1/ }));
    expect(screen.getByText("Editar Partida #1")).toBeTruthy();

    chooseAuthor(2, /Téo/);
    expect(screen.getByText("Placar: Laranja 1 × 2 Preto")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salvar partida" }));

    await waitFor(() => expect(apiMock.updateLiveGame).toHaveBeenCalledTimes(1));
    expect(apiMock.updateLiveGame).toHaveBeenCalledWith("match-1", "game-1", {
      homeTeamId: "team-orange",
      awayTeamId: "team-black",
      status: "Finished",
      goals: [
        { goalId: "g1", playerProfileId: "p-orange-1", ownGoal: false },
        { goalId: "g2", playerProfileId: "p-black-1", ownGoal: false },
        { goalId: "g3", playerProfileId: "p-black-1", ownGoal: false },
      ],
      penaltyWinnerTeamId: null,
      penaltySaves: [],
      expectedVersion: 4,
    });

    expect(await screen.findByText("Laranja 1 × 2 Preto")).toBeTruthy();
    expect(rowCells(/^Preto/)).toEqual(["1", "1", "0", "0", "1", "2"]);
    expect(rowCells(/^Laranja/)).toEqual(["2", "0", "0", "2", "-1", "2"]);
    expect(screen.getByText("Gols: Gui, Téo, Téo")).toBeTruthy();
  });

  it("dia concluído: guarda a edição na correção com motivo", async () => {
    const onCorrect = vi.fn<(sheet: RoundSheetV2) => Promise<boolean>>(async () => true);
    const round = { revision: 3 } as RoundResult;
    render(
      <DayCheckTab
        day={COMPLETED_DAY}
        round={round}
        busy={false}
        mutate={async () => true}
        onCorrect={onCorrect}
      />,
    );

    expect(screen.getByText("Dia concluído")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Editar partida 1/ }));
    chooseAuthor(2, /Téo/);
    fireEvent.click(screen.getByRole("button", { name: "Guardar na correção" }));

    expect(screen.getByText("Alterada")).toBeTruthy();
    expect(screen.getByText(/1 partida\(s\) com alteração pendente/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Motivo da correção (obrigatório)"), {
      target: { value: "gol da partida #1 lançado para o autor errado" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar correção (nova revisão)" }));

    await waitFor(() => expect(onCorrect).toHaveBeenCalledTimes(1));
    const sheet = onCorrect.mock.calls[0][0];
    expect(sheet.reason).toBe("gol da partida #1 lançado para o autor errado");
    expect(sheet.games[0]).toMatchObject({ id: "game-1", homeTeamId: "team-orange", awayTeamId: "team-black", homeScore: 1, awayScore: 2 });
    expect(sheet.goals).toEqual([
      { game: 1, playerProfileId: "p-orange-1", ownGoal: false, id: "g1" },
      { game: 1, playerProfileId: "p-black-1", ownGoal: false, id: "g2" },
      { game: 1, playerProfileId: "p-black-1", ownGoal: false, id: "g3" },
    ]);
  });

  it("dia concluído sem súmula disponível: avisa, desabilita salvar e não chama onCorrect", async () => {
    const onCorrect = vi.fn<(sheet: RoundSheetV2) => Promise<boolean>>(async () => true);
    render(
      <DayCheckTab
        day={COMPLETED_DAY}
        round={null}
        busy={false}
        mutate={async () => true}
        onCorrect={onCorrect}
      />,
    );

    expect(screen.getByText("Súmula da rodada indisponível. Recarregue a página antes de salvar a correção.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Editar partida 1/ }));
    chooseAuthor(2, /Téo/);
    fireEvent.click(screen.getByRole("button", { name: "Guardar na correção" }));
    fireEvent.change(screen.getByLabelText("Motivo da correção (obrigatório)"), {
      target: { value: "correção sem súmula carregada" },
    });

    const save = screen.getByRole("button", { name: "Salvar correção (nova revisão)" });
    expect(save).toHaveProperty("disabled", true);
    const form = save.closest("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);
    await waitFor(() => expect(onCorrect).not.toHaveBeenCalled());
  });
});
