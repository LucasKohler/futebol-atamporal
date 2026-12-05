import type { ButtonHTMLAttributes, ReactNode } from "react";
import { focusRing } from "@/components/admin/ui";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  active?: boolean;
  /** Contagem opcional, ex.: "Mensalistas (5)". */
  count?: number;
  children: ReactNode;
};

/** Chip/filtro: pílula com contorno; o ativo fica dourado com texto escuro e `glow-active`. Pode quebrar linha. */
export function Chip({ active = false, count, className, children, ...rest }: Props) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={[
        "press inline-flex min-h-touch items-center gap-1 rounded-full border px-4 py-2 text-label transition-[background-color,color,box-shadow] duration-fast ease-standard",
        active
          ? "border-action bg-action text-fg-on-brand shadow-glow-active"
          : "border-line-control bg-transparent text-fg-secondary hover:border-fg-secondary hover:text-fg",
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

/** Grupo de chips que quebra linha (nunca rola escondido). */
export function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {children}
    </div>
  );
}
