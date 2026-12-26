/**
 * Barra de proporção (lotação, pagos, aproveitamento, gols). Com `label` vira um `meter` acessível;
 * sem ele é só apoio visual de um número já escrito ao lado.
 */
export function Meter({
  value,
  max = 100,
  label,
  barClassName = "bg-action",
  className,
}: {
  value: number;
  max?: number;
  label?: string;
  barClassName?: string;
  className?: string;
}) {
  const percent = max > 0 && Number.isFinite(value) ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const a11y = label
    ? { role: "meter", "aria-label": label, "aria-valuemin": 0, "aria-valuemax": max, "aria-valuenow": value }
    : { "aria-hidden": true as const };
  return (
    <div {...a11y} className={["h-1.5 w-full overflow-hidden rounded-full bg-raised", className ?? ""].join(" ")}>
      <div className={`h-full rounded-full ${barClassName}`} style={{ width: `${percent}%` }} />
    </div>
  );
}
