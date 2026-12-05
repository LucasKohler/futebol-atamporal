"use client";

import { useId, type ReactNode, type Ref, type SelectHTMLAttributes } from "react";
import { inputClass } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";

type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> & {
  /** Rótulo visível acima do campo (o `<select>` nativo continua por baixo). */
  label?: string;
  children: ReactNode;
  ref?: Ref<HTMLSelectElement>;
};

/**
 * `<select>` nativo com a aparência do tema: sem a seta do navegador (`appearance: none`),
 * seta `expand_more` sobreposta (sem capturar o clique), fundo `surface-subtle`, borda de
 * controle e raio 12. Valor ausente aparece como campo vazio — nada de "undefined"/"null".
 */
export function Select({ label, id, className, children, ref, ...rest }: Props) {
  const generatedId = useId();
  const controlId = id ?? generatedId;

  const control = (
    <span className="relative block">
      <select
        ref={ref}
        id={controlId}
        className={[inputClass, "w-full appearance-none pr-10", className ?? ""].join(" ")}
        {...rest}
      >
        {children}
      </select>
      <Icon name="expand_more" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg-muted" />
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
