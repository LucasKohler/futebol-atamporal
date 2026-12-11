/**
 * app-navigation: qual item da barra inferior fica ativo em cada rota. A barra é a mesma para jogador e admin.
 * Toda rota do admin (`/admin` e `/admin/*`) ativa Partida; Perfil cobre pagamentos; o resto parte do Início.
 */
export const NAV_ITEMS = [
  { href: "/", label: "Início", icon: "home" },
  { href: "/partida", label: "Partida", icon: "sports_soccer" },
  { href: "/rankings", label: "Rankings", icon: "leaderboard" },
  { href: "/perfil", label: "Perfil", icon: "person" },
] as const;

export function bottomNavIndex(pathname: string): number {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/admin" || p.startsWith("/admin/")) return 1;
  if (p === "/partida" || p.startsWith("/partida/")) return 1;
  if (p === "/rankings" || p.startsWith("/rankings/")) return 2;
  if (p === "/perfil" || p.startsWith("/perfil/") || p === "/pagamentos" || p.startsWith("/pagamentos/")) return 3;
  return 0;
}

/**
 * app-navigation: subpáginas usam o cabeçalho de voltar/título/ação no lugar da moldura do app.
 * O título e o voltar padrão ficam aqui para o layout compartilhado (`app/(app)/layout.tsx`)
 * renderizar a moldura certa já na primeira carga; a página pode refinar o título/slot pelo `ShellSlots`.
 */
export type SubpageShell = { title: string; backHref: string };

export const SUBPAGE_SHELL: Record<string, SubpageShell> = {
  "/avisos": { title: "AVISOS", backHref: "/" },
  "/admin/aberturas": { title: "Aberturas da lista", backHref: "/partida" },
  "/admin/fila": { title: "Reordenar fila", backHref: "/partida" },
};

export function subpageShell(pathname: string): SubpageShell | undefined {
  const p = pathname.replace(/\/+$/, "") || "/";
  return SUBPAGE_SHELL[p];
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
