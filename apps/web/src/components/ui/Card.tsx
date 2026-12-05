import type { ElementType, ReactNode } from "react";

type CardTone = "default" | "subtle" | "raised" | "hero" | "leader";

const TONE: Record<CardTone, string> = {
  default: "border border-line-subtle bg-card shadow-elevation-1",
  subtle: "border border-line-subtle bg-subtle",
  raised: "border border-line-subtle bg-raised",
  // Hero e card principal: o único elemento com brilho da tela (elevation-2).
  hero: "border border-action/40 bg-card shadow-elevation-2",
  // Líder do ranking: faixa dourada à esquerda + degradê dourado suave.
  leader: "border border-line-subtle border-l-4 border-l-action bg-gradient-to-r from-selected to-card",
};

/** Card do design system: raio 16, padding 16, borda fina. */
export function Card({
  as: Tag = "section",
  tone = "default",
  className,
  children,
  ...rest
}: {
  as?: ElementType;
  tone?: CardTone;
  className?: string;
  children: ReactNode;
} & Record<string, unknown>) {
  return (
    <Tag data-tone={tone} className={["rounded-card p-4", TONE[tone], className ?? ""].join(" ")} {...rest}>
      {children}
    </Tag>
  );
}

/** Número de estatística: Barlow 26 dourado + rótulo overline. */
export function StatCard({ value, label, className }: { value: ReactNode; label: string; className?: string }) {
  return (
    <div className={["flex min-w-0 flex-col gap-1 rounded-control bg-subtle p-3", className ?? ""].join(" ")}>
      <span className="font-display text-display-stat text-fg-brand">{value}</span>
      <span className="text-overline uppercase text-fg-muted">{label}</span>
    </div>
  );
}

/** Sobretítulo de seção/estado (10 px ExtraBold, maiúsculas). */
export function Overline({ children, className, brand = false }: { children: ReactNode; className?: string; brand?: boolean }) {
  return <p className={["text-overline uppercase", brand ? "text-fg-brand" : "text-fg-muted", className ?? ""].join(" ")}>{children}</p>;
}

/**
 * Título de tela em Barlow itálico maiúsculo; `highlight` sai dourado ("CENTRAL DO **ADMIN**").
 * `overline` opcional acima ("PAINEL DO ADMIN").
 */
export function ScreenTitle({ title, highlight, overline, as: Tag = "h1" }: { title: string; highlight?: string; overline?: string; as?: ElementType }) {
  return (
    <div className="flex flex-col gap-1">
      {overline ? <Overline brand>{overline}</Overline> : null}
      <Tag className="font-display text-display-screen uppercase italic text-fg">
        {title}
        {highlight ? (
          <>
            {" "}
            <span className="text-fg-brand">{highlight}</span>
          </>
        ) : null}
      </Tag>
    </div>
  );
}
