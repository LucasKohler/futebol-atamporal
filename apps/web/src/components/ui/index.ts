/**
 * Componentes base do design system (references/stitch-export-2026-12/design_system_futebol_atemporal.md §4).
 * Telas novas usam só estes componentes + tokens; nada de cor literal.
 */
export { Button, ButtonPair, buttonClass, type ButtonVariant } from "./Button";
export { Chip, ChipGroup } from "./Chip";
export { RoleBadge } from "./RoleBadge";
export { Select } from "./Select";
export { CustomSelect, type CustomSelectOption, type CustomSelectProps } from "./CustomSelect";
export { PlayerSelect, type PlayerOption, type PlayerSelectProps } from "./PlayerSelect";
export { StatusBadge, type StatusTone } from "./StatusBadge";
export { TimeField } from "./TimeField";
export { ToggleBadge } from "./ToggleBadge";
export { Card, Overline, ScreenTitle, StatCard } from "./Card";
export { RankList, RankRow, ordinal } from "./RankRow";
export { StickyTable, type Column } from "./StickyTable";
export { ConfirmDialog } from "./Dialog";
export { ToastProvider, useToast, type ToastTone } from "./Toast";
export { EmptyState } from "./States";
export { Skeleton, SkeletonCard, SkeletonRows, SkeletonScreen } from "./Skeleton";
export { TeamDot } from "./TeamDot";
export { Sheet } from "@/components/Sheet";
