import { initials } from "@/lib/shell";

const SIZE = {
  sm: "h-9 w-9 text-label",
  md: "h-12 w-12 text-subtitle",
  lg: "h-16 w-16 text-display-stat",
} as const;

/**
 * Iniciais da pessoa num círculo (decorativo: o nome sempre aparece escrito ao lado).
 * `brand` é só para quem está vendo a tela ou para o destaque da lista.
 */
export function Avatar({ name, size = "sm", brand = false, className }: { name: string; size?: keyof typeof SIZE; brand?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={[
        "grid shrink-0 select-none place-items-center rounded-full font-display font-bold italic",
        SIZE[size],
        brand ? "bg-action text-fg-on-brand" : "border border-line-subtle bg-raised text-fg-secondary",
        className ?? "",
      ].join(" ")}
    >
      {initials(name)}
    </span>
  );
}
