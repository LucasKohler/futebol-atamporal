/** Partida mínima para o nome exibido: o título pode faltar em partidas antigas. */
export type NamedMatch = {
  title?: string | null;
  startsAt: string;
};

const WEEKDAY = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  timeZone: "America/Sao_Paulo",
});

/**
 * Nome da pelada (decisão 7): o título salvo, sem espaços sobrando, ou "Pelada de <dia>".
 * O dia é o da partida em America/Sao_Paulo (nunca o fuso do aparelho), sem o "-feira",
 * para 23:30 de sexta continuar "sexta" mesmo já sendo sábado em UTC.
 */
export function peladaName(match: NamedMatch): string {
  const title = match.title?.trim();
  if (title) return title;
  const date = new Date(match.startsAt);
  if (Number.isNaN(date.getTime())) return "Pelada";
  const weekday = WEEKDAY.format(date).toLowerCase().replace(/-feira$/, "");
  return `Pelada de ${weekday}`;
}
