import type { ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { focusRing } from "./ui";

/** Cartão-base das seções do admin: título opcional, ações à direita e conteúdo. */
export function AdminCard({
  title,
  titleId,
  description,
  actions,
  children,
  tone = "default",
  className = "",
}: {
  title?: ReactNode;
  titleId?: string;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  tone?: "default" | "muted" | "accent";
  className?: string;
}) {
  const toneClass =
    tone === "muted"
      ? "border-line-subtle bg-subtle"
      : tone === "accent"
        ? "border-line-subtle border-l-4 border-l-action bg-card"
        : "border-line-subtle bg-card";
  return (
    <section aria-labelledby={title && titleId ? titleId : undefined} className={`rounded-card border p-4 ${toneClass} ${className}`}>
      {title || actions ? (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title ? (
              <h2 id={titleId} className="text-title text-fg">
                {title}
              </h2>
            ) : null}
            {description ? <p className="mt-1 text-body text-fg-secondary">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children ? <div className={title || actions ? "mt-4" : ""}>{children}</div> : null}
    </section>
  );
}

export type BadgeTone = "success" | "warning" | "danger" | "neutral" | "info";

/** Tons do StatusBadge = pares de tokens do DS (texto/fundo tingido). */
const BADGE: Record<BadgeTone, string> = {
  success: "bg-success-bg text-success",
  warning: "bg-warning-bg text-warning",
  danger: "bg-danger-bg text-danger",
  neutral: "bg-subtle text-fg-secondary",
  info: "bg-info-bg text-info",
};

/** Selo de estado: sempre com texto (a cor não é a única pista). */
export function StatusBadge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className={`inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-badge px-2 py-0.5 text-label ${BADGE[tone]}`}>
      {children}
    </span>
  );
}

export type Kpi = { label: string; value: ReactNode; hint?: ReactNode; tone?: BadgeTone };

/** Faixa de indicadores rápidos (2 colunas no celular, até 4 no desktop). */
export function AdminKpiStrip({ items, label }: { items: Kpi[]; label: string }) {
  return (
    <dl aria-label={label} className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {items.map((k) => (
        <div
          key={k.label}
          className={`rounded-control border p-3 ${
            k.tone === "danger"
              ? "border-danger/40 bg-danger-bg"
              : k.tone === "warning"
                ? "border-warning/40 bg-warning-bg"
                : "border-line-subtle bg-subtle"
          }`}
        >
          <dt className="text-caption text-fg-muted">{k.label}</dt>
          <dd className="font-display text-display-stat text-fg">{k.value}</dd>
          {k.hint ? <dd className="text-caption text-fg-secondary">{k.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

export function AdminLoading({ label = "Carregando…" }: { label?: string }) {
  return (
    <p role="status" className="flex items-center gap-2 rounded-card bg-subtle p-4 text-body text-fg-muted">
      <span aria-hidden="true" className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-line-control border-t-transparent" />
      {label}
    </p>
  );
}

export function AdminEmpty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-line-subtle bg-subtle p-4 text-body text-fg-muted">
      <p>{children}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function AdminError({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-danger/40 bg-danger-bg p-3 text-danger">
      <p className="flex items-center gap-2 text-body">
        <Icon name="warning" />
        {children}
      </p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className={`min-h-touch px-2 text-label underline ${focusRing}`}>
          Tentar de novo
        </button>
      ) : null}
    </div>
  );
}

/** Aviso de sucesso visível + anúncio para leitor de tela. */
export function AdminNotice({ children }: { children: ReactNode }) {
  return (
    <p role="status" aria-live="polite" className="flex items-center gap-2 rounded-control border border-success/40 bg-success-bg p-3 text-body text-success">
      {children ? <Icon name="check_circle" /> : null}
      {children}
    </p>
  );
}
