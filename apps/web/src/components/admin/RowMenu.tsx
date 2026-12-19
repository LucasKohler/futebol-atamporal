"use client";

import { ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons/Icon";
import { focusRing } from "./ui";

/** Altura estimada do popover quando ainda não há layout medido (ex.: jsdom/SSR). */
const FALLBACK_MENU_HEIGHT = 200;

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type MenuPosition = {
  right: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  placement: "below" | "above";
};

/**
 * Menu "⋯" da ListRow (DS): ações secundárias e destrutivas da linha ficam aqui, fora da vista.
 * Disclosure simples (botão + lista), operável por teclado; Esc fecha e devolve o foco ao botão.
 * O painel vai para um portal em `document.body` com posição fixa: listas com `overflow-hidden`
 * não cortam o menu, e ele inverte para cima quando o botão está perto do rodapé da viewport.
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
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusedOnOpenRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const isInside = (node: Node | null | undefined) =>
        node != null && (Boolean(rootRef.current?.contains(node)) || Boolean(menuRef.current?.contains(node)));
      if (!isInside(document.activeElement) && !isInside(e.target as Node | null)) return;
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const update = () => {
      const button = buttonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const measured = Math.max(
        menuRef.current?.scrollHeight ?? 0,
        menuRef.current?.offsetHeight ?? 0,
      );
      const menuHeight = measured > 0 ? measured : FALLBACK_MENU_HEIGHT;
      const right = Math.max(8, window.innerWidth - rect.right);
      const spaceBelow = window.innerHeight - rect.bottom - 16;
      const spaceAbove = rect.top - 16;
      const fitsBelow = menuHeight + 8 <= spaceBelow;
      const fitsAbove = menuHeight + 4 <= spaceAbove;
      // Acima quando não cabe abaixo e há mais espaço acima (ou cabe acima).
      // Se não couber inteiro em nenhum lado, escolhe o lado com mais espaço e
      // limita a altura ao espaço disponível, preservando 8px de margem na borda.
      const placeAbove = !fitsBelow && (fitsAbove || spaceAbove > spaceBelow);
      const maxHeight = placeAbove
        ? Math.max(0, rect.top - 4 - 8)
        : Math.max(0, window.innerHeight - rect.bottom - 4 - 8);
      setPosition(
        placeAbove
          ? {
              right,
              top: undefined,
              bottom: window.innerHeight - rect.top + 4,
              maxHeight,
              placement: "above",
            }
          : { right, top: rect.bottom + 4, bottom: undefined, maxHeight, placement: "below" },
      );
    };
    update();
    window.addEventListener("resize", update, true);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update, true);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      focusedOnOpenRef.current = false;
      return;
    }
    if (!position || focusedOnOpenRef.current) return;
    const first = menuRef.current?.querySelector<HTMLElement>(FOCUSABLE);
    if (!first) return;
    first.focus();
    focusedOnOpenRef.current = true;
  }, [open, position]);

  return (
    <div ref={rootRef} className="relative">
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
      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              id={id}
              onClick={(e) => {
                if (closeOnSelect && (e.target as HTMLElement).closest("button")) setOpen(false);
              }}
              style={{
                position: "fixed",
                top: position?.top,
                bottom: position?.bottom,
                right: position?.right ?? 8,
                maxHeight: position?.maxHeight,
                visibility: position ? "visible" : "hidden",
              }}
              className={`fa-menu-in fixed z-50 flex min-w-[14rem] flex-col gap-1 overflow-y-auto rounded-card border border-line-subtle bg-card p-1 shadow-elevation-3 [&>*]:w-full [&_button]:w-full [&_button]:justify-start ${
                position?.placement === "above" ? "origin-bottom-right" : "origin-top-right"
              }`}
            >
              {children}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
