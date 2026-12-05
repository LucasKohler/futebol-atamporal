/**
 * app-navigation: qual item da barra inferior fica ativo em cada rota. A barra é a mesma para jogador e admin.
 * Partida cobre a lista, o sorteio e a súmula; Perfil cobre pagamentos; o restante do admin parte do Início.
 */
export const NAV_ITEMS = [
  { href: "/", label: "Início", icon: "home" },
  { href: "/partida", label: "Partida", icon: "sports_soccer" },
  { href: "/rankings", label: "Rankings", icon: "leaderboard" },
  { href: "/perfil", label: "Perfil", icon: "person" },
] as const;

export function bottomNavIndex(pathname: string): number {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/partida" || p.startsWith("/partida/") || p.startsWith("/admin/sorteio") || p.startsWith("/admin/registro") || p.startsWith("/admin/aberturas") || p.startsWith("/admin/fila")) return 1;
  if (p === "/rankings" || p.startsWith("/rankings/")) return 2;
  if (p === "/perfil" || p.startsWith("/perfil/") || p === "/pagamentos" || p.startsWith("/pagamentos/")) return 3;
  return 0;
}

/** Iniciais do avatar: "Lucas 7" → "L7", "Edu" → "ED", "Ana Paula Souza" → "AS". */
export function initials(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

/** Rótulo acessível do sino. */
export function bellLabel(unread: number): string {
  if (unread <= 0) return "Avisos";
  return `Avisos, ${unread} não ${unread === 1 ? "lido" : "lidos"}`;
}
