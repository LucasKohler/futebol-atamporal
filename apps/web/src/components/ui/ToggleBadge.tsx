"use client";

import { useState, type ButtonHTMLAttributes } from "react";
import { focusRing } from "@/components/admin/ui";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  /** Estado controlado; sem ele o selo alterna sozinho a partir de `defaultPressed`. */
  pressed?: boolean;
  defaultPressed?: boolean;
  onPressedChange?: (pressed: boolean) => void;
  /** Rótulo quando ligado (mantém o gênero do substantivo: "Ativa", "Ativo"). */
  onLabel?: string;
  /** Rótulo quando desligado. */
  offLabel?: string;
};

/**
 * Selo clicável de status: botão com `aria-pressed`, aparência do `StatusBadge`
 * (verde quando ligado, neutro quando desligado) e alvo de 44 px por padding.
 * Enter/Espaço funcionam porque é um `<button>` nativo.
 */
export function ToggleBadge({
  pressed,
  defaultPressed = false,
  onPressedChange,
  onLabel = "Ativa",
  offLabel = "Inativa",
  className,
  onClick,
  ...rest
}: Props) {
  const [uncontrolled, setUncontrolled] = useState(defaultPressed);
  const active = pressed ?? uncontrolled;

  return (
    <button
      type="button"
      aria-pressed={active}
      data-state={active ? "on" : "off"}
      className={[
        "press inline-flex items-center justify-center gap-1.5 rounded-badge px-3 py-3.5 text-label transition-colors duration-instant ease-standard",
        active ? "bg-success-bg text-success" : "bg-raised text-fg-secondary",
        focusRing,
        className ?? "",
      ].join(" ")}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        if (pressed === undefined) setUncontrolled(!active);
        onPressedChange?.(!active);
      }}
      {...rest}
    >
      {active ? onLabel : offLabel}
    </button>
  );
}
