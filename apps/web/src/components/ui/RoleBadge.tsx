import type { ReactNode } from "react";

/**
 * Selo de papel do jogador ("Jogador · Linha", "Jogador · Goleiro", "Admin"): contorno dourado,
 * fundo dourado tingido e ponto dourado antes do texto.
 */
export function RoleBadge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={[
        "inline-flex w-fit items-center gap-1.5 rounded-full border border-[color:var(--brand-deep)] bg-selected px-2.5 py-1 text-label text-fg-brand",
        className ?? "",
      ].join(" ")}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-action" />
      {children}
    </span>
  );
}
