/**
 * Componentes base do design system (references/stitch-export-2026-12/design_system_futebol_atemporal.md §4).
 * Telas novas usam só estes componentes + tokens; nada de cor literal.
 */
export { Button, buttonClass, type ButtonVariant } from "./Button";
export { Chip, ChipGroup } from "./Chip";
export { StatusBadge, type StatusTone } from "./StatusBadge";
export { Card, Overline, ScreenTitle, StatCard } from "./Card";
export { RankRow, ordinal } from "./RankRow";
export { StickyTable, type Column } from "./StickyTable";
export { ConfirmDialog } from "./Dialog";
export { ToastProvider, useToast, type ToastTone } from "./Toast";
export { EmptyState, Skeleton, SkeletonCard } from "./States";
export { TeamDot } from "./TeamDot";
export { Sheet } from "@/components/Sheet";
