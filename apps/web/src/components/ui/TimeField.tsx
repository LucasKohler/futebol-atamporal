"use client";

import { useId, type InputHTMLAttributes, type Ref } from "react";
import { inputClass } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  /** Rótulo visível acima do campo. */
  label?: string;
  ref?: Ref<HTMLInputElement>;
};

/**
 * Campo de horário (`<input type="time">`) com a aparência do tema e o ícone de relógio.
 * O indicador nativo do Chromium fica transparente sobre o ícone: o clique continua abrindo
 * o seletor do sistema. Valor ausente aparece como campo vazio.
 */
export function TimeField({ label, id, className, ref, ...rest }: Props) {
  const generatedId = useId();
  const controlId = id ?? generatedId;

  const control = (
    <span className="relative block">
      <input
        ref={ref}
        id={controlId}
        type="time"
        className={[
          inputClass,
          "w-full appearance-none pr-10 tabular-nums [&::-webkit-calendar-picker-indicator]:opacity-0",
          className ?? "",
        ].join(" ")}
        {...rest}
      />
      <Icon name="schedule" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg-muted" />
    </span>
  );

  if (!label) return control;

  return (
    <div className="text-label text-fg-secondary">
      <label htmlFor={controlId}>{label}</label>
      <span className="mt-1 block">{control}</span>
    </div>
  );
}
