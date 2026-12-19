import type { Scorer, SeasonStats } from "./api";
import { playerDisplayName } from "./playerDisplayName";
import { plural } from "./season";

/** Abas da tela de Rankings, na ordem exibida. */
export const RANKING_TABS = [
  { id: "artilharia", label: "Artilharia" },
  { id: "cores", label: "Cores e rodadas" },
  { id: "premios", label: "Prêmios" },
  { id: "historico", label: "Histórico" },
] as const;

export type RankingTabId = (typeof RANKING_TABS)[number]["id"];

/** Estado da tela na URL: `?aba=premios&mes=2026-11` ou `?aba=cores&ano=2025`. */
export type RankingsQuery = {
  tab: RankingTabId;
  year: number | null;
  month: number | null;
};

const VALID_TAB = (value: string | null): value is RankingTabId => RANKING_TABS.some((tab) => tab.id === value);

/** Lê a query (com ou sem "?"); valores inválidos caem no padrão: Artilharia, período atual (null, null). */
export function parseRankingsQuery(query: string): RankingsQuery {
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  const rawTab = params.get("aba");
  const tab = VALID_TAB(rawTab) ? rawTab : "artilharia";

  const rawMonth = params.get("mes");
  if (rawMonth) {
    const match = /^(\d{4})-(\d{1,2})$/.exec(rawMonth);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      if (month >= 1 && month <= 12) return { tab, year, month };
    }
  }

  const rawYear = params.get("ano");
  if (rawYear && /^\d{4}$/.test(rawYear)) return { tab, year: Number(rawYear), month: null };

  return { tab, year: null, month: null };
}

/** Monta a query de volta: a aba sempre vai; mês tem prioridade sobre o ano. */
export function rankingsQuery({ tab, year, month }: RankingsQuery): string {
  const params = new URLSearchParams();
  params.set("aba", tab);
  if (year !== null && month !== null) params.set("mes", `${year}-${String(month).padStart(2, "0")}`);
  else if (year !== null) params.set("ano", String(year));
  return `?${params.toString()}`;
}

export type Ranked<T> = { item: T; position: number };

/**
 * Ordena do maior para o menor, ignora zeros e aplica a regra de empate do ranking:
 * 1º, 1º, 3º — a posição seguinte pula as ocupadas.
 */
export function rankWithTies<T>(items: T[], valueOf: (item: T) => number): Ranked<T>[] {
  const sorted = items.filter((item) => valueOf(item) > 0).sort((a, b) => valueOf(b) - valueOf(a));
  let previousValue: number | null = null;
  let previousPosition = 0;
  return sorted.map((item, index) => {
    const value = valueOf(item);
    if (previousValue === null || value !== previousValue) {
      previousPosition = index + 1;
      previousValue = value;
    }
    return { item, position: previousPosition };
  });
}

function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

/** "Administrador e Fábio dividem a liderança · 3 gols" / "Edu lidera isolado · 1 gol". */
export function leaderPhrase(scorers: Pick<Scorer, "displayName" | "goals" | "isLeader">[]): string {
  const leaders = scorers.filter((scorer) => scorer.isLeader);
  if (leaders.length === 0) return "Sem gols no período.";
  const goals = leaders[0].goals;
  const names = nameList(leaders.map((scorer) => playerDisplayName(scorer.displayName)));
  if (leaders.length === 1) return `${names} lidera isolado · ${plural(goals, "gol", "gols")}`;
  return `${names} dividem a liderança · ${plural(goals, "gol", "gols")}`;
}

export type PrizeMetric = "bestPlayer" | "bestGoalkeeper";
export type PrizeRow = { playerProfileId: string; name: string; count: number; position: number };

/** Craques / Melhor Goleiro do mês: contagem por jogador, com a mesma regra de empate. */
export function prizeRanking(players: SeasonStats["players"], metric: PrizeMetric): PrizeRow[] {
  return rankWithTies(
    players.map((player) => ({
      playerProfileId: player.playerProfileId,
      name: playerDisplayName(player.displayName),
      count: player[metric] ?? 0,
    })),
    (row) => row.count,
  ).map(({ item, position }) => ({ ...item, position }));
}

export type ColorShare = { color: string; percent: number; wins: number; label: string };

const COLOR_ORDER = ["Laranja", "Vermelho", "Verde"] as const;

function normalizedColor(color: string): string {
  // Antes de 19/12/2026 o time vermelho se chamava Preto.
  return color === "Preto" ? "Vermelho" : color;
}

/** Aproveitamento (vitórias / jogos) por cor, na ordem fixa Laranja, Vermelho, Verde. */
export function colorShares(colors: SeasonStats["colors"]): ColorShare[] {
  const merged = new Map<string, SeasonStats["colors"][number]>();
  for (const color of colors) {
    const key = normalizedColor(color.color);
    const current = merged.get(key);
    if (current) {
      current.roundsWon += color.roundsWon;
      current.wins += color.wins;
      current.draws += color.draws;
      current.losses += color.losses;
      current.goalsFor += color.goalsFor;
      current.goalsAgainst += color.goalsAgainst;
    } else {
      merged.set(key, { ...color, color: key });
    }
  }

  const order = new Map<string, number>(COLOR_ORDER.map((color, index) => [color, index]));
  return [...merged.values()]
    .sort((a, b) => (order.get(a.color) ?? COLOR_ORDER.length) - (order.get(b.color) ?? COLOR_ORDER.length))
    .map((color) => {
      const games = color.wins + color.draws + color.losses;
      const percent = games > 0 ? Math.round((color.wins / games) * 100) : 0;
      return {
        color: color.color,
        percent,
        wins: color.wins,
        label: `${percent}% · ${plural(color.wins, "vitória", "vitórias")}`,
      };
    });
}

export type HistoryTotals = { rounds: number; goals: number; athletes: number };

/** Totais do histórico geral: rodadas fechadas, gols e atletas que jogaram. */
export function historyTotals(season: SeasonStats): HistoryTotals {
  return {
    rounds: season.rounds.length,
    goals: season.players.reduce((sum, player) => sum + player.goals, 0),
    athletes: season.players.filter((player) => player.roundsPlayed > 0).length,
  };
}

export type HistoryRow = { playerProfileId: string; name: string; games: number; wins: number; goals: number };

/** Tabela "GERAL · HISTÓRICO": só quem jogou, ordenada por vitórias (depois gols e nome). */
export function historyTable(season: SeasonStats): HistoryRow[] {
  return season.players
    .filter((player) => player.roundsPlayed > 0)
    .map((player) => ({
      playerProfileId: player.playerProfileId,
      name: playerDisplayName(player.displayName),
      games: player.roundsPlayed,
      wins: player.roundsWon,
      goals: player.goals,
    }))
    .sort((a, b) => b.wins - a.wins || b.goals - a.goals || a.name.localeCompare(b.name, "pt-BR"));
}
