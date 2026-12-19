import { describe, expect, it } from "vitest";
import type { SeasonStats } from "./api";
import {
  RANKING_TABS,
  colorShares,
  historyTable,
  historyTotals,
  leaderPhrase,
  parseRankingsQuery,
  prizeRanking,
  rankWithTies,
  rankingsQuery,
} from "./rankings";

/** rankings-ui — openspec/changes/redesign-stitch-dark-gold/specs/rankings-ui/spec.md */

const s = (id: string, name: string, goals: number, position: number, isLeader: boolean) => ({
  playerProfileId: id,
  displayName: name,
  goals,
  position,
  isLeader,
});

const player = (id: string, name: string, o: Partial<SeasonStats["players"][number]> = {}) => ({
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
  ...o,
});

describe("rankWithTies (1º, 1º, 3º)", () => {
  it("empatados dividem a posição e a seguinte pula", () => {
    const ranked = rankWithTies(
      [
        { n: "Administrador", v: 3 },
        { n: "Fábio", v: 3 },
        { n: "Henrique", v: 2 },
        { n: "Edu", v: 2 },
        { n: "Lucas 7", v: 1 },
      ],
      (x) => x.v,
    );
    expect(ranked.map((r) => [r.item.n, r.position])).toEqual([
      ["Administrador", 1],
      ["Fábio", 1],
      ["Henrique", 3],
      ["Edu", 3],
      ["Lucas 7", 5],
    ]);
  });

  it("ordena do maior para o menor e ignora zeros", () => {
    const ranked = rankWithTies([{ v: 0 }, { v: 2 }, { v: 5 }], (x) => x.v);
    expect(ranked.map((r) => r.item.v)).toEqual([5, 2]);
  });
});

describe("leaderPhrase", () => {
  it("liderança dividida", () => {
    expect(leaderPhrase([s("a", "Administrador", 3, 1, true), s("f", "Fábio", 3, 1, true), s("h", "Henrique", 2, 3, false)])).toBe(
      "Administrador e Fábio dividem a liderança · 3 gols",
    );
  });

  it("três empatados", () => {
    expect(leaderPhrase([s("a", "Administrador", 4, 1, true), s("f", "Fábio", 4, 1, true), s("g", "Gui", 4, 1, true)])).toBe(
      "Administrador, Fábio e Gui dividem a liderança · 4 gols",
    );
  });

  it("líder isolado", () => {
    expect(leaderPhrase([s("a", "Administrador", 4, 1, true), s("f", "Fábio", 3, 2, false)])).toBe("Administrador lidera isolado · 4 gols");
  });

  it("singular e vazio", () => {
    expect(leaderPhrase([s("a", "Edu", 1, 1, true)])).toBe("Edu lidera isolado · 1 gol");
    expect(leaderPhrase([])).toBe("Sem gols no período.");
  });
});

describe("prizeRanking (Craques / Melhor Goleiro do mês)", () => {
  const players = [
    player("f", "Fábio", { bestPlayer: 2 }),
    player("g", "Gui", { bestPlayer: 2 }),
    player("m", "Muralha", { bestGoalkeeper: 2 }),
    player("k", "Marcão", { bestGoalkeeper: 1 }),
    player("z", "Zé"),
  ];

  it("empate em prêmios divide o 1º lugar", () => {
    expect(prizeRanking(players, "bestPlayer").map((r) => [r.name, r.count, r.position])).toEqual([
      ["Fábio", 2, 1],
      ["Gui", 2, 1],
    ]);
  });

  it("melhor goleiro ordena por contagem", () => {
    expect(prizeRanking(players, "bestGoalkeeper").map((r) => [r.name, r.position])).toEqual([
      ["Muralha", 1],
      ["Marcão", 2],
    ]);
  });
});

describe("colorShares (Cores em <mês>)", () => {
  it("percentual de aproveitamento e vitórias por cor, na ordem Vermelho, Verde, Laranja, Preto", () => {
    const colors = [
      { color: "Verde", roundsWon: 0, wins: 10, draws: 2, losses: 10, goalsFor: 0, goalsAgainst: 0 },
      { color: "Laranja", roundsWon: 2, wins: 14, draws: 1, losses: 8, goalsFor: 0, goalsAgainst: 0 },
      { color: "Preto", roundsWon: 1, wins: 12, draws: 0, losses: 10, goalsFor: 0, goalsAgainst: 0 },
      { color: "Vermelho", roundsWon: 3, wins: 8, draws: 1, losses: 1, goalsFor: 0, goalsAgainst: 0 },
    ] as SeasonStats["colors"];
    expect(colorShares(colors)).toEqual([
      { color: "Vermelho", percent: 80, wins: 8, label: "80% · 8 vitórias" },
      { color: "Verde", percent: 45, wins: 10, label: "45% · 10 vitórias" },
      { color: "Laranja", percent: 61, wins: 14, label: "61% · 14 vitórias" },
      { color: "Preto", percent: 55, wins: 12, label: "55% · 12 vitórias" },
    ]);
  });

  it("Vermelho e Laranja não se fundem mais no frontend", () => {
    const colors = [
      { color: "Vermelho", roundsWon: 0, wins: 1, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 },
      { color: "Laranja", roundsWon: 0, wins: 3, draws: 0, losses: 1, goalsFor: 0, goalsAgainst: 0 },
    ] as SeasonStats["colors"];
    expect(colorShares(colors)).toEqual([
      { color: "Vermelho", percent: 100, wins: 1, label: "100% · 1 vitória" },
      { color: "Laranja", percent: 75, wins: 3, label: "75% · 3 vitórias" },
    ]);
  });

  it("cor sem jogos fica com 0% e lista vazia devolve vazio", () => {
    const colors = [{ color: "Vermelho", roundsWon: 0, wins: 1, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 }] as SeasonStats["colors"];
    expect(colorShares(colors)[0]).toMatchObject({ color: "Vermelho", percent: 100, label: "100% · 1 vitória" });
    expect(colorShares([])).toEqual([]);
  });
});

describe("Histórico geral", () => {
  const season = {
    rounds: [{}, {}, {}],
    players: [
      player("a", "Administrador", { roundsPlayed: 42, roundsWon: 26, goals: 38 }),
      player("f", "Fábio", { roundsPlayed: 39, roundsWon: 24, goals: 34 }),
      player("l", "Lucas 7", { roundsPlayed: 35, roundsWon: 20, goals: 25 }),
      player("x", "Sumido", { roundsPlayed: 0 }),
    ],
  } as unknown as SeasonStats;

  it("totais de rodadas, gols e atletas (só quem jogou)", () => {
    expect(historyTotals(season)).toEqual({ rounds: 3, goals: 97, athletes: 3 });
  });

  it("tabela ordenada por vitórias com Jogos, Vit. e Gols", () => {
    expect(historyTable(season).map((r) => [r.name, r.games, r.wins, r.goals])).toEqual([
      ["Administrador", 42, 26, 38],
      ["Fábio", 39, 24, 34],
      ["Lucas 7", 35, 20, 25],
    ]);
  });
});

describe("estado na URL", () => {
  it("abas na ordem da tela", () => {
    expect(RANKING_TABS.map((t) => [t.id, t.label])).toEqual([
      ["artilharia", "Artilharia"],
      ["cores", "Cores e rodadas"],
      ["premios", "Prêmios"],
      ["historico", "Histórico"],
    ]);
  });

  it("lê aba e mês", () => {
    expect(parseRankingsQuery("?aba=premios&mes=2026-11")).toEqual({ tab: "premios", year: 2026, month: 11 });
  });

  it("lê só o ano", () => {
    expect(parseRankingsQuery("aba=artilharia&ano=2025")).toEqual({ tab: "artilharia", year: 2025, month: null });
  });

  it("valores inválidos caem no padrão (artilharia, período atual)", () => {
    expect(parseRankingsQuery("?aba=xyz&mes=2026-13")).toEqual({ tab: "artilharia", year: null, month: null });
    expect(parseRankingsQuery("")).toEqual({ tab: "artilharia", year: null, month: null });
  });

  it("monta a query de volta", () => {
    expect(rankingsQuery({ tab: "premios", year: 2026, month: 11 })).toBe("?aba=premios&mes=2026-11");
    expect(rankingsQuery({ tab: "cores", year: 2025, month: null })).toBe("?aba=cores&ano=2025");
    expect(rankingsQuery({ tab: "historico", year: null, month: null })).toBe("?aba=historico");
  });
});
