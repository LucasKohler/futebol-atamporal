import type { ElementType, ReactNode } from "react";

type CardTone = "default" | "subtle" | "raised" | "hero" | "leader";

const TONE: Record<CardTone, string> = {
  default: "border border-line-subtle bg-card shadow-elevation-1",
  subtle: "border border-line-subtle bg-subtle",
  raised: "border border-line-subtle bg-raised",
  // Hero e card em destaque: borda gold-700 (--brand-deep) e brilho dourado suave (elevation-2).
  hero: "border border-[color:var(--brand-deep)] bg-card fa-brand-surface shadow-elevation-2",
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

/**
 * Número de estatística: rótulo overline em cima, valor em Barlow 26 embaixo. Só o destaque (`brand`) é dourado.
 * Dentro de `StatGrid` a célula não tem borda própria: as divisórias são da grade.
 */
export function StatCard({ value, label, brand = false, className }: { value: ReactNode; label: string; brand?: boolean; className?: string }) {
  return (
    <div className={["flex min-w-0 flex-col justify-between gap-1 bg-card p-3 max-[359px]:p-1.5", className ?? ""].join(" ")}>
      <span className="text-overline uppercase text-fg-muted max-[359px]:tracking-normal">{label}</span>
      <span className={`font-display text-display-stat tabular-nums max-[359px]:text-title ${brand ? "text-fg-brand" : "text-fg"}`}>{value}</span>
    </div>
  );
}

/** Estatísticas em um card só, com divisórias finas entre as células (em vez de um card por número). */
export function StatGrid({ columns = 3, children, className, ...rest }: { columns?: 2 | 3; children: ReactNode; className?: string } & Record<string, unknown>) {
  return (
    <div
      className={["grid gap-px overflow-hidden rounded-card border border-line-subtle bg-line-subtle", columns === 3 ? "grid-cols-3" : "grid-cols-2", className ?? ""].join(" ")}
      {...rest}
    >
      {children}
    </div>
  );
}

/** Sobretítulo de seção/estado (10 px ExtraBold, maiúsculas). */
export function Overline({ children, className, brand = false }: { children: ReactNode; className?: string; brand?: boolean }) {
  return <p className={["text-overline uppercase", brand ? "text-fg-brand" : "text-fg-muted", className ?? ""].join(" ")}>{children}</p>;
}

/**
 * Título de tela em Barlow itálico maiúsculo. `overline` opcional acima ("PAINEL DO ADMIN").
 * `highlight` é o complemento do título e usa a cor do texto primário por padrão; `highlightBrand`
 * pinta o complemento de dourado só onde o Stitch destaca ("CENTRAL DO **ADMIN**", "FUTEBOL **ATEMPORAL**").
 */
export function ScreenTitle({
  title,
  highlight,
  highlightBrand = false,
  overline,
  as: Tag = "h1",
}: {
  title: string;
  highlight?: string;
  highlightBrand?: boolean;
  overline?: string;
  as?: ElementType;
}) {
  return (
    <div className="flex flex-col gap-1">
      {overline ? <Overline brand>{overline}</Overline> : null}
      <Tag className="font-display text-display-screen uppercase italic text-fg">
        {title}
        {highlight ? (
          <>
            {" "}
            {highlightBrand ? <span className="text-fg-brand">{highlight}</span> : highlight}
          </>
        ) : null}
      </Tag>
    </div>
  );
}
