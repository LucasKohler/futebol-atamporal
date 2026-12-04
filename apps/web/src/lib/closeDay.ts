import type { LivePlayer } from "./api";

/**
 * matchday-admin-ui (Fim e melhores): quem recebe diária ao concluir o dia — presentes que não são mensalistas ativos.
 * Espelha a regra da API (MatchDayFeeLifecycle); a API continua sendo a fonte da verdade.
 */
export function feeLaunchSummary(players: Pick<LivePlayer, "playerProfileId" | "present">[], monthlyIds: ReadonlySet<string> | null, fee: number | null) {
  const present = players.filter((p) => p.present);
  if (!monthlyIds) return { casual: null as number | null, monthly: null as number | null, fee };
  const casual = present.filter((p) => !monthlyIds.has(p.playerProfileId)).length;
  return { casual, monthly: present.length - casual, fee };
}

/** "12 presentes · 3 no gol". */
export function presenceSummary(players: Pick<LivePlayer, "present" | "playedGoalkeeper">[]): string {
  const present = players.filter((p) => p.present);
  const gk = present.filter((p) => p.playedGoalkeeper).length;
  return `${present.length} ${present.length === 1 ? "presente" : "presentes"} · ${gk} no gol`;
}
