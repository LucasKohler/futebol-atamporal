"use client";

import { ReactNode, useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { focusRing } from "./ui";

/**
 * Menu "⋯" da ListRow (DS): ações secundárias e destrutivas da linha ficam aqui, fora da vista.
 * Disclosure simples (botão + lista), operável por teclado; Esc fecha e devolve o foco ao botão.
 * Tocar em uma ação fecha o menu; a confirmação destrutiva continua em ConfirmDialog.
 */
export function RowMenu({ label, children, disabled, closeOnSelect = false }: {
  label: string;
  children: ReactNode;
  disabled?: boolean;
  /** Fecha o menu ao tocar em uma ação (útil quando a confirmação é um diálogo externo). */
  closeOnSelect?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
          buttonRef.current?.focus();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
        className={`press inline-flex min-h-touch min-w-touch items-center justify-center rounded-full border border-line-subtle bg-card text-fg-secondary hover:bg-raised disabled:opacity-50 ${focusRing}`}
      >
        <Icon name="more_horiz" />
      </button>
      {open ? (
        <div
          id={id}
          onClick={(e) => {
            if (closeOnSelect && (e.target as HTMLElement).closest("button")) setOpen(false);
          }}
          className="fa-menu-in absolute right-0 z-20 mt-1 flex min-w-[14rem] origin-top-right flex-col gap-1 rounded-card border border-line-subtle bg-card p-1 shadow-elevation-3 [&>*]:w-full [&_button]:w-full [&_button]:justify-start"
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
