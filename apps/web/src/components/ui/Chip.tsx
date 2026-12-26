"use client";

import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { focusRing } from "@/components/admin/ui";
import { overflowMask, useOverflowHint } from "@/components/useOverflowHint";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  active?: boolean;
  /** Contagem opcional, ex.: "Mensalistas (5)". */
  count?: number;
  children: ReactNode;
};

/**
 * Chip/filtro: pílula com contorno discreto; o ativo fica tingido de dourado (fundo escuro, texto e borda dourados).
 * O dourado cheio é só do botão principal da tela.
 */
export function Chip({ active = false, count, className, children, ...rest }: Props) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={[
        "press inline-flex min-h-touch shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-4 py-2 text-label transition-[background-color,color,border-color] duration-fast ease-standard",
        active
          ? "border-action/60 bg-selected text-fg-brand"
          : "border-line-subtle bg-card text-fg-secondary hover:border-line-control hover:text-fg",
        focusRing,
        className ?? "",
      ].join(" ")}
      {...rest}
    >
      <span>{children}</span>
      {count !== undefined ? <span aria-hidden="true">({count})</span> : null}
      {count !== undefined ? <span className="sr-only">, {count}</span> : null}
    </button>
  );
}

/**
 * Grupo de chips sempre em UMA linha: se não couber, rola na horizontal, o degradê na borda mostra que há mais
 * e o chip ativo entra na vista.
 */
export function ChipGroup({ label, role = "group", children }: { label: string; role?: "group" | "tablist"; children: ReactNode }) {
  const { ref, hint, update } = useOverflowHint<HTMLDivElement>();
  const lastActive = useRef<Element | null>(null);
  // Só na horizontal e só quando o ativo muda: `scrollIntoView` também rolaria a página.
  useEffect(() => {
    const rail = ref.current;
    const chip = rail?.querySelector<HTMLElement>('[aria-pressed="true"], [aria-selected="true"]') ?? null;
    if (!rail || chip === lastActive.current) return;
    lastActive.current = chip;
    if (chip) rail.scrollLeft = chip.offsetLeft - (rail.clientWidth - chip.offsetWidth) / 2;
    update();
  });
  const mask = overflowMask(hint);
  return (
    // O recuo vertical dá espaço ao anel de foco, que o trilho rolável cortaria.
    <div
      ref={ref}
      role={role}
      aria-label={label}
      className="fa-rail relative -my-1 flex gap-2 py-1"
      style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
    >
      {children}
    </div>
  );
}
