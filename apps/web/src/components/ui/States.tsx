import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";

/** Estado vazio: ícone + texto, entra em fade de 200 ms. */
export function EmptyState({ icon = "info", title, children }: { icon?: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="fa-stage-in flex flex-col items-center gap-2 rounded-card border border-dashed border-line-subtle px-4 py-8 text-center">
      <Icon name={icon} size={28} className="text-fg-muted" />
      <p className="text-subtitle text-fg">{title}</p>
      {children ? <div className="text-body text-fg-muted">{children}</div> : null}
    </div>
  );
}

/** Bloco de carregamento: `#27272C` com varredura shimmer (estático com menos movimento). */
export function Skeleton({ className = "h-4 w-full", rounded = "rounded-control" }: { className?: string; rounded?: string }) {
  return <div aria-hidden="true" className={["fa-skeleton bg-raised", rounded, className].join(" ")} />;
}

/** Card de carregamento com título e N linhas; anuncia "Carregando" para leitores de tela. */
export function SkeletonCard({ lines = 3, label = "Carregando" }: { lines?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4">
      <Skeleton className="h-6 w-1/2" />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={i === lines - 1 ? "h-4 w-2/3" : "h-4 w-full"} />
      ))}
    </div>
  );
}
