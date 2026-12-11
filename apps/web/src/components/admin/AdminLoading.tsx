import { Skeleton, SkeletonScreen } from "@/components/ui";

/**
 * app-performance / ui-motion: carregamento do admin no formato da tela final —
 * trilha, título e cards em skeleton — sem spinner centralizado nem texto de carregamento visível.
 */
export function AdminLoading({ label = "Carregando o painel" }: { label?: string }) {
  return (
    <SkeletonScreen label={label} className="flex flex-col gap-lg">
      <div className="flex flex-col gap-sm">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-7 w-2/3 max-w-64" />
        <Skeleton className="h-4 w-1/2" />
      </div>
      <div className="rounded-card border border-line-subtle bg-card p-4">
        <Skeleton className="h-6 w-48" />
        <div className="mt-4 flex flex-col gap-3">
          <Skeleton />
          <Skeleton />
          <Skeleton className="w-2/3" />
        </div>
      </div>
      <div className="rounded-card border border-line-subtle bg-card p-4">
        <Skeleton className="h-6 w-1/3" />
        <div className="mt-4 flex flex-col gap-3">
          <Skeleton />
          <Skeleton className="w-3/4" />
        </div>
      </div>
    </SkeletonScreen>
  );
}
