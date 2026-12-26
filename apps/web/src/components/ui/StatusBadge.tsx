import type { ReactNode } from "react";

export type StatusTone = "success" | "warning" | "danger" | "info" | "brand";

const TONE: Record<StatusTone, string> = {
  success: "border-success/30 bg-success-bg text-success",
  warning: "border-warning/30 bg-warning-bg text-warning",
  danger: "border-danger/30 bg-danger-bg text-danger",
  info: "border-line-subtle bg-info-bg text-info",
  brand: "border-action/40 bg-selected text-fg-brand",
};

/**
 * Selo de status: texto + fundo escuro tingido (raio 8). A cor nunca é a única pista: o texto diz o estado.
 * `dot` mostra o ponto que "respira" (ex.: verificando Pix) e `pulse` o pulso único de ênfase.
 */
export function StatusBadge({
  tone,
  children,
  dot = false,
  pulse = false,
  className,
}: {
  tone: StatusTone;
  children: ReactNode;
  dot?: boolean;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span
      data-tone={tone}
      className={[
        "inline-flex min-h-6 items-center gap-1.5 whitespace-nowrap rounded-badge border px-2 py-0.5 text-label",
        TONE[tone],
        pulse ? "fa-pop-bump" : "",
        className ?? "",
      ].join(" ")}
    >
      {dot ? <span aria-hidden="true" className="fa-verify-dot h-1.5 w-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}
