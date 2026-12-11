import type { ReactNode } from "react";

/**
 * ui-motion / app-performance: blocos de carregamento do design system.
 * A cor (#27272C = --ink-800) e a varredura shimmer de 1400 ms (--duration-shimmer) vêm da
 * classe `.fa-skeleton` em globals.css; com `prefers-reduced-motion: reduce` ela fica estática.
 */
export function Skeleton({ className = "h-4 w-full", rounded = "rounded-control" }: { className?: string; rounded?: string }) {
  return <div aria-hidden="true" className={["fa-skeleton bg-raised", rounded, className].join(" ")} />;
}

/** Contêiner de carregamento: anuncia `aria-busy` uma vez e nomeia o bloco para leitores de tela. */
export function SkeletonScreen({
  label = "Carregando",
  className = "",
  children,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className={className}>
      {children}
    </div>
  );
}

/** Card de carregamento com título e N linhas; o contêiner carrega o `aria-busy`. */
export function SkeletonCard({ lines = 3, label = "Carregando" }: { lines?: number; label?: string }) {
  return (
    <SkeletonScreen label={label} className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4">
      <Skeleton className="h-6 w-1/2" />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={i === lines - 1 ? "h-4 w-2/3" : "h-4 w-full"} />
      ))}
    </SkeletonScreen>
  );
}

/**
 * app-performance: lista de carregamento no formato final (elenco, fila, avisos):
 * cabeçalho e linhas com avatar, duas linhas de texto e selo à direita.
 */
export function SkeletonRows({
  rows = 4,
  label = "Carregando",
  className = "",
}: {
  rows?: number;
  label?: string;
  className?: string;
}) {
  return (
    <SkeletonScreen
      label={label}
      className={["flex flex-col gap-2 rounded-card border border-line-subtle bg-card p-4", className].join(" ")}
    >
      <Skeleton className="mb-1 h-6 w-40" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-t border-line-subtle py-3 first:border-t-0 first:pt-0 last:pb-0">
          <Skeleton className="h-10 w-10 shrink-0" rounded="rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-6 w-16 shrink-0" rounded="rounded-badge" />
        </div>
      ))}
    </SkeletonScreen>
  );
}
