import type { DrawTeam } from "@/lib/api";
import { teamStyle } from "@/lib/teams";

/** Ponto da cor do time + nome escrito (a cor nunca é a única pista). Vermelho ganha contorno claro. */
export function TeamDot({ team, size = 10, showLabel = true, className }: { team: Pick<DrawTeam, "color" | "name">; size?: number; showLabel?: boolean; className?: string }) {
  const s = teamStyle(team);
  return (
    <span className={["inline-flex items-center gap-1.5", className ?? ""].join(" ")}>
      <span aria-hidden="true" data-team-dot className={["inline-block shrink-0 rounded-full", s.swatch].join(" ")} style={{ width: size, height: size }} />
      {showLabel ? <span className={s.text}>{s.label}</span> : <span className="sr-only">{s.label}</span>}
    </span>
  );
}
