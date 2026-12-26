import type { StatusTone } from "./StatusBadge";

/** Cor do estado quando ele aparece como texto na linha de apoio, sem selo (listas financeiras). */
export const STATUS_TEXT: Record<StatusTone, string> = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  info: "text-fg-secondary",
  brand: "text-fg-brand",
};
