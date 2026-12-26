import type { ElementType, ReactNode } from "react";

/**
 * Título padrão de seção (refino 12/2026): barra dourada inclinada, nome em Barlow itálico e, à direita,
 * a contagem ou uma ação curta. O texto fica como veio (as maiúsculas são só visuais).
 */
export function SectionTitle({
  children,
  aside,
  id,
  as: Tag = "h2",
  className,
}: {
  children: ReactNode;
  /** Contagem, período ou ação curta alinhada à direita. */
  aside?: ReactNode;
  id?: string;
  as?: ElementType;
  className?: string;
}) {
  return (
    <div className={["flex min-h-6 items-center justify-between gap-3", className ?? ""].join(" ")}>
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden="true" className="h-4 w-1 shrink-0 -skew-x-12 rounded-[1px] bg-action" />
        <Tag id={id} className="min-w-0 font-display text-display-section uppercase italic text-fg">
          {children}
        </Tag>
      </div>
      {aside ? <div className="shrink-0 text-caption tabular-nums text-fg-muted">{aside}</div> : null}
    </div>
  );
}
