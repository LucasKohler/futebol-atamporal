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

// O contrato antigo de importação por "./States" continua válido; a implementação vive em Skeleton.tsx.
export { Skeleton, SkeletonCard, SkeletonScreen } from "./Skeleton";
