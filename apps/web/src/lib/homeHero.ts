import type { MatchDetail, SeasonStats } from "./api";
import type { HomePlan } from "./homeStage";

/**
 * player-home: Hero do jogador (tela 03). Saudação por horário (ou "DIA DE JOGO," no dia da partida) e três
 * estatísticas do mês no fuso do grupo — linha: gols, presenças, posição na artilharia; goleiro: defesas de pênalti,
 * presenças, prêmios de melhor goleiro.
 */
export type HeroStat = { value: string; label: string };

function localParts(now: Date, timeZone: string) {
  try {
    const f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
    const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
  } catch {
    return localParts(now, "UTC");
  }
}

/** Dia da partida no fuso do grupo. */
export function isMatchDay(detail: MatchDetail | null, now: Date, timeZone: string): boolean {
  if (!detail) return false;
  if (["Completed", "Cancelled"].includes(detail.match.status)) return false;
  return localParts(new Date(detail.match.startsAt), timeZone).day === localParts(now, timeZone).day;
}

export function greeting(now: Date, timeZone: string, matchDay: boolean): string {
  if (matchDay) return "DIA DE JOGO,";
  const h = localParts(now, timeZone).hour;
  if (h >= 5 && h < 12) return "BOM DIA,";
  if (h >= 12 && h < 18) return "BOA TARDE,";
  return "BOA NOITE,";
}

export function heroStats(season: SeasonStats | null, playerProfileId: string | null | undefined, isGoalkeeper: boolean): HeroStat[] {
  const row = season?.players.find((p) => p.playerProfileId === playerProfileId);
  const rounds = season?.rounds.length ?? 0;
  const presences: HeroStat = { value: `${row?.roundsPlayed ?? 0}/${rounds}`, label: "PRESENÇAS" };
  if (isGoalkeeper) {
    const best = row?.bestGoalkeeper ?? 0;
    return [
      { value: String(row?.penaltySaves ?? 0), label: "DEFESAS" },
      presences,
      { value: best > 0 ? `${best}×` : "—", label: "MELHOR GOL." },
    ];
  }
  const scorer = season?.monthScorers.find((s) => s.playerProfileId === playerProfileId);
  return [
    { value: String(scorer?.goals ?? 0), label: "GOLS NO MÊS" },
    presences,
    { value: scorer ? `#${scorer.position}` : "—", label: "ARTILHARIA" },
  ];
}

/** Chave da etapa da Home: o Hero e o card de etapa animam de novo só quando ela muda (ui-motion). */
export function stageKey(plan: HomePlan): string {
  if (plan.overdueFee) return "overdue";
  if (plan.stage.kind === "play") return "play";
  if (plan.stage.kind === "confirm") return "confirm";
  if (plan.pendingFee) return "closed";
  return plan.stage.kind;
}
