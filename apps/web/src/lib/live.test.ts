import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  api,
  clearApiCache,
  type CreateManualDrawRequest,
  type DrawColorAssignmentInput,
  type LiveDay,
  type LiveGame,
  type LivePlayer,
  type RoundResult,
  type TeamColors,
  type UpdateDrawColorsRequest,
  type UpdateDrawRosterRequest,
} from "./api";
import {
  applySaveDelta,
  inProgressSavesBody,
  buildCorrectionSheet,
  closeDayIssue,
  currentGame,
  defaultMatchup,
  draftFromGame,
  draftIssues,
  finishIssue,
  gameResultText,
  goalkeepersForGame,
  isVersionConflict,
  lastGoalForSide,
  newGoalId,
  penaltyWinnerFor,
  resolveAwardIds,
  savesText,
  savesToInput,
  scoreFromGoals,
  sortedStandings,
  waitingTeamId,
} from "./live";

// Dados fictícios: R = Vermelho, B = Preto, G = Verde.
const player = (id: string, teamId: string, gk = false, present = true) => ({
  playerProfileId: id,
  displayName: id.toUpperCase(),
  teamId,
  present,
  playedGoalkeeper: gk,
  goals: 0,
  ownGoals: 0,
  gamesWon: 0,
  gamesWonOnPenalties: 0,
  penaltySaves: 0,
  teamGoalsConceded: null,
  soleGoalkeeperForTeam: false,
});

const game = (over: Partial<LiveGame> = {}): LiveGame => ({
  id: "g1",
  order: 1,
  status: "Finished",
  homeTeamId: "R",
  awayTeamId: "B",
  homeScore: 1,
  awayScore: 1,
  decidedByPenalties: true,
  goals: [
    { id: "x1", playerProfileId: "r2", displayName: "R2", ownGoal: false, teamCreditedId: "R" },
    { id: "x2", playerProfileId: "b2", displayName: "B2", ownGoal: false, teamCreditedId: "B" },
  ],
  penaltyWinnerTeamId: "R",
  winnerTeamId: "R",
  penaltySaves: [{ goalkeeperProfileId: "r1", displayName: "R1", count: 1 }],
  ...over,
});

const day = (over: Partial<LiveDay> = {}): LiveDay => ({
  matchId: "m",
  localDate: "2026-11-28",
  matchStatus: "InProgress",
  version: 3,
  teams: [
    { id: "R", name: "Time 1", color: "Vermelho" },
    { id: "B", name: "Time 2", color: "Preto" },
    { id: "G", name: "Time 3", color: "Verde" },
  ],
  games: [game()],
  standings: [
    { teamId: "R", played: 1, wins: 1, winsRegular: 0, winsPenalties: 1, losses: 0, goalsFor: 1, goalsAgainst: 1, isDayLeader: true },
    { teamId: "B", played: 1, wins: 0, winsRegular: 0, winsPenalties: 0, losses: 1, goalsFor: 1, goalsAgainst: 1, isDayLeader: false },
    { teamId: "G", played: 0, wins: 0, winsRegular: 0, winsPenalties: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, isDayLeader: false },
  ],
  players: [player("r1", "R", true), player("r2", "R"), player("b1", "B", true), player("b2", "B"), player("g1", "G", true), player("g2", "G", false, false)],
  suggestedNext: { homeTeamId: "R", awayTeamId: "G" },
  ...over,
});

const colorOf = (id: string) => ({ R: "Vermelho", B: "Preto", G: "Verde" })[id] ?? "?";

describe("partida ao vivo", () => {
  it("próximo confronto vem do servidor (quem ganha fica) e a 3ª cor espera", () => {
    expect(defaultMatchup(day())).toEqual({ homeTeamId: "R", awayTeamId: "G" });
    expect(defaultMatchup(day({ suggestedNext: null }))).toEqual({ homeTeamId: "R", awayTeamId: "B" });
    expect(waitingTeamId(day(), "R", "G")).toBe("B");
  });

  it("jogo em andamento e o − remove o último gol daquele lado", () => {
    expect(currentGame(day())).toBeNull();
    const live = game({ status: "InProgress" });
    expect(currentGame(day({ games: [live] }))?.id).toBe("g1");
    expect(lastGoalForSide(live, "B")?.id).toBe("x2");
    expect(lastGoalForSide(live, "G")).toBeNull();
  });

  it("empate exige vencedor nos pênaltis entre as duas cores; sem empate ele não vai", () => {
    expect(finishIssue(1, 1, { homeTeamId: "R", awayTeamId: "B" }, null)).toMatch(/pênaltis/);
    expect(finishIssue(1, 1, { homeTeamId: "R", awayTeamId: "B" }, "G")).toMatch(/duas cores/);
    expect(finishIssue(1, 1, { homeTeamId: "R", awayTeamId: "B" }, "B")).toBeNull();
    expect(finishIssue(2, 1, { homeTeamId: "R", awayTeamId: "B" }, null)).toBeNull();
    expect(penaltyWinnerFor(2, 1, "R")).toBeNull();
    expect(penaltyWinnerFor(0, 0, "R")).toBe("R");
  });

  it("🧤 só goleiros presentes das duas cores; contagem 1..10", () => {
    expect(goalkeepersForGame(day(), { homeTeamId: "R", awayTeamId: "B" }).map((p) => p.playerProfileId)).toEqual(["r1", "b1"]);
    expect(savesToInput({ r1: 2, b1: 0, g1: 15 })).toEqual([
      { goalkeeperProfileId: "r1", count: 2 },
      { goalkeeperProfileId: "g1", count: 10 },
    ]);
  });
});

describe("checagem e correção do dia", () => {
  const teamOf = (id: string) => ({ r1: "R", r2: "R", b1: "B", b2: "B", g1: "G" })[id];

  it("placar derivado dos gols, gol contra para a adversária", () => {
    expect(
      scoreFromGoals(
        [
          { goalId: "1", playerProfileId: "r2", ownGoal: false },
          { goalId: "2", playerProfileId: "b2", ownGoal: true },
          { goalId: "3", playerProfileId: "b2", ownGoal: false },
        ],
        "R",
        "B",
        teamOf,
      ),
    ).toEqual({ home: 2, away: 1 });
  });

  it("rascunho: autor de fora, empate sem pênaltis e defesa de não goleiro são apontados", () => {
    const d = day();
    const draft = draftFromGame(game());
    expect(draftIssues(draft, d)).toEqual([]);
    expect(draftIssues({ ...draft, penaltyWinnerTeamId: null }, d)).toContain("Empate: escolha quem ganhou nos pênaltis.");
    expect(draftIssues({ ...draft, goals: [...draft.goals, { goalId: "z", playerProfileId: "g1", ownGoal: false }] }, d)).toContain(
      "Todo gol precisa de autor de uma das duas cores.",
    );
    expect(draftIssues({ ...draft, saves: { r2: 1 } }, d)).toContain("Defesa de pênalti só para quem atuou no gol nessas cores.");
  });

  it("correção do dia fechado gera súmula v2 completa com placar dos gols e motivo", () => {
    const g2 = game({ id: "g2", order: 2, homeTeamId: "R", awayTeamId: "G", homeScore: 0, awayScore: 0, goals: [], penaltyWinnerTeamId: "G", penaltySaves: [] });
    const d = day({ matchStatus: "Completed", games: [game(), g2] });
    const edited = { ...draftFromGame(game()), goals: [...draftFromGame(game()).goals, { goalId: "n", playerProfileId: "r2", ownGoal: false }] };
    const sheet = buildCorrectionSheet(d, { g1: edited, g2: "deleted" }, { bestPlayerProfileId: "r2", bestGoalkeeperProfileId: "r1", notes: null }, "  gol esquecido  ");
    expect(sheet.games).toEqual([
      { id: "g1", homeTeamId: "R", awayTeamId: "B", homeScore: 2, awayScore: 1, penaltyWinnerTeamId: null, penaltySaves: [{ goalkeeperProfileId: "r1", count: 1 }] },
    ]);
    expect(sheet.goals.map((g) => [g.game, g.id])).toEqual([
      [1, "x1"],
      [1, "x2"],
      [1, "n"],
    ]);
    expect(sheet.reason).toBe("gol esquecido");
    expect(sheet.bestPlayerProfileId).toBe("r2");
    expect(sheet.presence).toHaveLength(6);
  });

  it("classificação pela regra A e bloqueios para concluir o dia", () => {
    const d = day({
      standings: [
        { teamId: "B", played: 2, wins: 1, winsRegular: 0, winsPenalties: 1, losses: 1, goalsFor: 3, goalsAgainst: 3, isDayLeader: false },
        { teamId: "R", played: 2, wins: 1, winsRegular: 1, winsPenalties: 0, losses: 1, goalsFor: 2, goalsAgainst: 2, isDayLeader: true },
      ],
    });
    expect(sortedStandings(d).map((s) => s.teamId)).toEqual(["R", "B"]);
    expect(closeDayIssue(day())).toBeNull();
    expect(closeDayIssue(day({ games: [] }))).toMatch(/ao menos uma/);
    expect(closeDayIssue(day({ games: [game({ status: "InProgress", order: 4 })] }))).toMatch(/ao menos uma/);
    expect(closeDayIssue(day({ games: [game(), game({ id: "g9", status: "InProgress", order: 2 })] }))).toBe("Finalize a Partida #2 antes de concluir o dia.");
    expect(closeDayIssue(day({ matchStatus: "Completed" }))).toMatch(/já foi concluído/);
  });

  it("textos de resultado, conflito de versão e id de gol", () => {
    expect(gameResultText(game(), colorOf)).toBe("Vermelho 1 x 1 Preto · pênaltis: Vermelho");
    expect(savesText(game())).toBe("🧤 R1 (1)");
    expect(isVersionConflict(new ApiError("x", 409, "live_version_conflict", 4))).toBe(true);
    expect(isVersionConflict(new ApiError("x", 409, "game_in_progress", null))).toBe(false);
    expect(newGoalId()).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("múltiplos vencedores da rodada", () => {
  it("resolveAwardIds usa a lista, deduplica e cai no campo legado quando necessário", () => {
    expect(resolveAwardIds(["p1", "p2"], null)).toEqual(["p1", "p2"]);
    expect(resolveAwardIds(["p1", "p2", "p1"], "p3")).toEqual(["p1", "p2"]);
    expect(resolveAwardIds(["p1", "", "p1"], "p3")).toEqual(["p1"]);
    expect(resolveAwardIds(null, "p1")).toEqual(["p1"]);
    expect(resolveAwardIds(undefined, "p1")).toEqual(["p1"]);
    expect(resolveAwardIds([], "p1")).toEqual(["p1"]);
    expect(resolveAwardIds([""], "p1")).toEqual(["p1"]);
    expect(resolveAwardIds(null, null)).toEqual([]);
    expect(resolveAwardIds([], undefined)).toEqual([]);
  });

  it("correção preserva múltiplos vencedores nos arrays e nos campos escalares", () => {
    const d = day({ matchStatus: "Completed" });
    const round = {
      bestPlayerProfileId: "r2",
      bestPlayerProfileIds: ["b2", "r2"],
      bestGoalkeeperProfileId: "r1",
      bestGoalkeeperProfileIds: ["b1", "r1"],
      notes: "nota",
    } satisfies Partial<RoundResult>;
    const sheet = buildCorrectionSheet(d, {}, round, "ajuste");
    expect(sheet.bestPlayerProfileIds).toEqual(["b2", "r2"]);
    expect(sheet.bestGoalkeeperProfileIds).toEqual(["b1", "r1"]);
    expect(sheet.bestPlayerProfileId).toBe("b2");
    expect(sheet.bestGoalkeeperProfileId).toBe("b1");
    expect(sheet.notes).toBe("nota");
  });

  it("correção faz fallback para o campo legado quando só ele foi informado", () => {
    const d = day({ matchStatus: "Completed" });
    const legacy = { bestPlayerProfileId: "r2", bestGoalkeeperProfileId: "r1", notes: null };
    const sheet = buildCorrectionSheet(d, {}, legacy, "ajuste");
    expect(sheet.bestPlayerProfileIds).toEqual(["r2"]);
    expect(sheet.bestGoalkeeperProfileIds).toEqual(["r1"]);
    expect(sheet.bestPlayerProfileId).toBe("r2");
    expect(sheet.bestGoalkeeperProfileId).toBe("r1");

    const withNullArrays = buildCorrectionSheet(
      d,
      {},
      { bestPlayerProfileId: "r2", bestPlayerProfileIds: null, bestGoalkeeperProfileId: null, bestGoalkeeperProfileIds: null, notes: null },
      "ajuste",
    );
    expect(withNullArrays.bestPlayerProfileIds).toEqual(["r2"]);
    expect(withNullArrays.bestGoalkeeperProfileIds).toEqual([]);
    expect(withNullArrays.bestPlayerProfileId).toBe("r2");
    expect(withNullArrays.bestGoalkeeperProfileId).toBeNull();
  });

  it("correção sem súmula disponível lança erro em vez de gerar listas vazias", () => {
    const d = day({ matchStatus: "Completed" });
    expect(() => buildCorrectionSheet(d, {}, null, "ajuste")).toThrow("Súmula da rodada indisponível para correção.");
  });
});

describe("LivePlayer.photoUrl e contrato HTTP admin", () => {
  const jsonResponse = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

  it("LivePlayer aceita photoUrl como string e como null", () => {
    const withPhoto: LivePlayer = {
      playerProfileId: "r1",
      displayName: "R1",
      teamId: "R",
      present: true,
      playedGoalkeeper: true,
      goals: 0,
      ownGoals: 0,
      gamesWon: 0,
      gamesWonOnPenalties: 0,
      penaltySaves: 0,
      teamGoalsConceded: null,
      soleGoalkeeperForTeam: true,
      photoUrl: "https://cdn.example/r1.png",
    };
    const withNullPhoto: LivePlayer = {
      playerProfileId: "r2",
      displayName: "R2",
      teamId: "R",
      present: true,
      playedGoalkeeper: false,
      goals: 0,
      ownGoals: 0,
      gamesWon: 0,
      gamesWonOnPenalties: 0,
      penaltySaves: 0,
      teamGoalsConceded: null,
      soleGoalkeeperForTeam: false,
      photoUrl: null,
    };
    expect(withPhoto.photoUrl).toBe("https://cdn.example/r1.png");
    expect(withNullPhoto.photoUrl).toBeNull();
  });

  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    clearApiCache();
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(jsonResponse({})));
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    clearApiCache();
  });

  it("createManualDraw faz POST /api/matches/{id}/draw/manual com os times manuais", async () => {
    const body = {
      teams: [
        {
          name: "Time A",
          color: "Vermelho",
          members: [
            { playerProfileId: "p1", role: "Goalkeeper" },
            { playerProfileId: "p2", role: "Line" },
          ],
        },
        {
          name: "Time B",
          color: "Verde",
          members: [
            { playerProfileId: "p3", role: "Goalkeeper" },
            { playerProfileId: "p4", role: "Line" },
          ],
        },
        {
          name: "Time C",
          color: "Preto",
          members: [
            { playerProfileId: "p5", role: "Goalkeeper" },
            { playerProfileId: "p6", role: "Line" },
          ],
        },
      ],
    } satisfies CreateManualDrawRequest;
    fetchSpy.mockResolvedValueOnce(jsonResponse({ id: "d1" }));
    const draw = await api.createManualDraw("m1", body);
    expect(draw).toMatchObject({ id: "d1" });
    const [input, init] = fetchSpy.mock.calls[0];
    expect(new URL(String(input), "http://localhost").pathname).toBe("/api/matches/m1/draw/manual");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual(body);
  });

  it("updateDrawRoster faz PUT /api/matches/{id}/draws/{drawId}/roster", async () => {
    const body = {
      teams: [
        {
          teamId: "t1",
          name: "Time A",
          members: [{ playerProfileId: "p3", role: "Goalkeeper" }, { playerProfileId: "p4", role: "Line" }],
        },
        {
          teamId: "t2",
          name: "Time B",
          members: [{ playerProfileId: "p5", role: "Goalkeeper" }, { playerProfileId: "p6", role: "Line" }],
        },
        {
          teamId: "t3",
          name: "Time C",
          members: [{ playerProfileId: "p7", role: "Goalkeeper" }, { playerProfileId: "p8", role: "Line" }],
        },
      ],
    } satisfies UpdateDrawRosterRequest;
    fetchSpy.mockResolvedValueOnce(jsonResponse({ id: "d1" }));
    await api.updateDrawRoster("m1", "d1", body);
    const [input, init] = fetchSpy.mock.calls[0];
    expect(new URL(String(input), "http://localhost").pathname).toBe("/api/matches/m1/draws/d1/roster");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual(body);
  });

  it("updateDrawRoster omite color do payload JSON mesmo com propriedade extra", async () => {
    const body = {
      teams: [
        {
          teamId: "t1",
          name: "Time A",
          color: "Verde",
          members: [{ playerProfileId: "p3", role: "Goalkeeper" }, { playerProfileId: "p4", role: "Line" }],
        },
        {
          teamId: "t2",
          name: "Time B",
          color: "Preto",
          members: [{ playerProfileId: "p5", role: "Goalkeeper" }, { playerProfileId: "p6", role: "Line" }],
        },
        {
          teamId: "t3",
          name: "Time C",
          color: "Laranja",
          members: [{ playerProfileId: "p7", role: "Goalkeeper" }, { playerProfileId: "p8", role: "Line" }],
        },
      ],
    } as unknown as UpdateDrawRosterRequest;
    fetchSpy.mockResolvedValueOnce(jsonResponse({ id: "d1" }));
    await api.updateDrawRoster("m1", "d1", body);
    const [input, init] = fetchSpy.mock.calls[0];
    expect(new URL(String(input), "http://localhost").pathname).toBe("/api/matches/m1/draws/d1/roster");
    expect(init?.method).toBe("PUT");
    const payload = JSON.parse(String(init?.body)) as { teams: Record<string, unknown>[] };
    expect(payload.teams).toEqual([
      { teamId: "t1", name: "Time A", members: [{ playerProfileId: "p3", role: "Goalkeeper" }, { playerProfileId: "p4", role: "Line" }] },
      { teamId: "t2", name: "Time B", members: [{ playerProfileId: "p5", role: "Goalkeeper" }, { playerProfileId: "p6", role: "Line" }] },
      { teamId: "t3", name: "Time C", members: [{ playerProfileId: "p7", role: "Goalkeeper" }, { playerProfileId: "p8", role: "Line" }] },
    ]);
    for (const team of payload.teams) expect(team).not.toHaveProperty("color");
  });

  it("updateDrawColors faz PUT /api/matches/{id}/draws/{drawId}/colors", async () => {
    const assignment = { teamId: "t1", teamName: "Time A", sortOrder: 1, color: "Laranja" } satisfies DrawColorAssignmentInput;
    const body = { teams: [assignment] } satisfies UpdateDrawColorsRequest;
    fetchSpy.mockResolvedValueOnce(jsonResponse({ id: "d1" }));
    await api.updateDrawColors("m1", "d1", body);
    const [input, init] = fetchSpy.mock.calls[0];
    expect(new URL(String(input), "http://localhost").pathname).toBe("/api/matches/m1/draws/d1/colors");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual(body);
  });

  it("getTeamColors faz GET /api/groups/{id}/team-colors e devolve o catálogo", async () => {
    const colors: TeamColors = {
      availableColors: ["Vermelho", "Verde", "Laranja", "Preto"],
      activeColors: ["Vermelho", "Verde", "Preto"],
    };
    fetchSpy.mockResolvedValueOnce(jsonResponse(colors));
    await expect(api.getTeamColors("g1")).resolves.toEqual(colors);
    const [input, init] = fetchSpy.mock.calls[0];
    expect(new URL(String(input), "http://localhost").pathname).toBe("/api/groups/g1/team-colors");
    expect(init?.method ?? "GET").toBe("GET");
  });

  it("updateTeamColors faz PUT /api/groups/{id}/team-colors com { activeColors }", async () => {
    const colors: TeamColors = {
      availableColors: ["Vermelho", "Verde", "Laranja", "Preto"],
      activeColors: ["Vermelho", "Verde", "Preto"],
    };
    fetchSpy.mockResolvedValueOnce(jsonResponse(colors));
    await expect(api.updateTeamColors("g1", colors.activeColors)).resolves.toEqual(colors);
    const [input, init] = fetchSpy.mock.calls[0];
    expect(new URL(String(input), "http://localhost").pathname).toBe("/api/groups/g1/team-colors");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({ activeColors: colors.activeColors });
  });

  it("closeLiveDay envia múltiplos vencedores e mantém os campos legados", async () => {
    const body = {
      expectedLiveVersion: 3,
      bestPlayerProfileId: "r2",
      bestPlayerProfileIds: ["r2", "b2"],
      bestGoalkeeperProfileId: "r1",
      bestGoalkeeperProfileIds: ["r1", "b1"],
      notes: null,
    };
    fetchSpy.mockResolvedValueOnce(jsonResponse({ matchId: "m1" }));
    await api.closeLiveDay("m1", body);
    const [input, init] = fetchSpy.mock.calls[0];
    expect(new URL(String(input), "http://localhost").pathname).toBe("/api/matches/m1/result/round");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual(body);
  });
});

describe("🧤 ao vivo grava na hora (regressão QA: defesa sumia ao recarregar antes de finalizar)", () => {
  it("+1/−1 parte do valor salvo no servidor, com limite 0..10, e zera remove o goleiro da lista", () => {
    const live = game({ status: "InProgress", penaltySaves: [{ goalkeeperProfileId: "r1", displayName: "R1", count: 1 }] });
    expect(applySaveDelta(live, "r1", 1)).toEqual([{ goalkeeperProfileId: "r1", count: 2 }]);
    expect(applySaveDelta(live, "b1", 1)).toEqual([
      { goalkeeperProfileId: "r1", count: 1 },
      { goalkeeperProfileId: "b1", count: 1 },
    ]);
    expect(applySaveDelta(live, "r1", -1)).toEqual([]);
    expect(applySaveDelta(game({ penaltySaves: [{ goalkeeperProfileId: "r1", displayName: "R1", count: 10 }] }), "r1", 1)).toEqual([
      { goalkeeperProfileId: "r1", count: 10 },
    ]);
  });

  it("depois de conflito, recalcula sobre a súmula nova (não perde a defesa do outro aparelho)", () => {
    const other = game({ status: "InProgress", penaltySaves: [{ goalkeeperProfileId: "r1", displayName: "R1", count: 2 }] });
    expect(applySaveDelta(other, "r1", 1)).toEqual([{ goalkeeperProfileId: "r1", count: 3 }]);
  });

  it("corpo do PUT mantém jogo em andamento, gols pelos ids e sem vencedor nos pênaltis", () => {
    const live = game({ status: "InProgress", penaltyWinnerTeamId: null });
    expect(inProgressSavesBody(live, [{ goalkeeperProfileId: "r1", count: 1 }], 7)).toEqual({
      homeTeamId: "R",
      awayTeamId: "B",
      status: "InProgress",
      goals: [
        { goalId: "x1", playerProfileId: "r2", ownGoal: false },
        { goalId: "x2", playerProfileId: "b2", ownGoal: false },
      ],
      penaltyWinnerTeamId: null,
      penaltySaves: [{ goalkeeperProfileId: "r1", count: 1 }],
      expectedVersion: 7,
    });
  });
});

describe("rodízio de 4 goleiros", () => {
  const keeper = (id: string) => ({ ...player(id, "00000000-0000-0000-0000-000000000000", true), rotatingGoalkeeper: true });
  const rotation = day({
    players: [player("r2", "R"), player("b2", "B"), keeper("k1"), keeper("k2"), keeper("k3")],
    games: [
      game({
        homeGoalkeeperId: "k1",
        awayGoalkeeperId: "k2",
        // k2 defende o Preto e marca; o gol contra de k1 (Vermelho) também conta para o Preto.
        goals: [
          { id: "x1", playerProfileId: "k2", displayName: "K2", ownGoal: false, teamCreditedId: "B" },
          { id: "x2", playerProfileId: "k1", displayName: "K1", ownGoal: true, teamCreditedId: "B" },
        ],
        penaltyWinnerTeamId: null,
        penaltySaves: [{ goalkeeperProfileId: "k1", displayName: "K1", count: 1 }],
      }),
    ],
  });
  const round = { bestPlayerProfileIds: [], bestGoalkeeperProfileIds: [] };

  it("o goleiro conta para a cor que defendeu na partida", () => {
    const draft = draftFromGame(rotation.games[0]);
    expect(goalkeepersForGame(rotation, draft).map((k) => [k.playerProfileId, k.teamId])).toEqual([["k1", "R"], ["k2", "B"]]);
    expect(draftIssues(draft, rotation)).toEqual([]);
    expect(buildCorrectionSheet(rotation, {}, round, "ajuste").games[0]).toMatchObject({ homeScore: 0, awayScore: 2, homeGoalkeeperId: "k1", awayGoalkeeperId: "k2" });
  });

  it("recusa gol e defesa de goleiro que não jogou a partida", () => {
    const draft = { ...draftFromGame(rotation.games[0]), homeGoalkeeperId: "k3" };
    expect(draftIssues(draft, rotation)).toEqual(["Todo gol precisa de autor de uma das duas cores.", "Defesa de pênalti só para quem atuou no gol nessas cores."]);
  });
});
