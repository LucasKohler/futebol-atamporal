/** "Terça, 08/12 · 12:00" no fuso do grupo. */
export function openingText(iso: string | null, timeZone: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const weekday = d.toLocaleDateString("pt-BR", { weekday: "long", timeZone }).split("-")[0];
  const day = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone });
  const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone });
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${day} · ${time}`;
}
