/** Data em bloco de calendário. Decorativa: a data por extenso fica escrita ao lado. */
export function DateBlock({ iso, timeZone, tone = "brand" }: { iso: string; timeZone?: string; tone?: "brand" | "live" }) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const part = (options: Intl.DateTimeFormatOptions) => date.toLocaleDateString("pt-BR", { ...options, timeZone }).replace(".", "");
  return (
    <span aria-hidden="true" className="flex w-14 shrink-0 flex-col overflow-hidden rounded-control border border-line-subtle bg-subtle text-center">
      <span className={`py-1 text-overline uppercase ${tone === "live" ? "bg-success-bg text-success" : "bg-selected text-fg-brand"}`}>{part({ weekday: "short" })}</span>
      <span className="pt-1 font-display text-display-stat tabular-nums text-fg">{part({ day: "2-digit" })}</span>
      <span className="pb-1.5 text-overline uppercase text-fg-muted">{part({ month: "short" })}</span>
    </span>
  );
}
