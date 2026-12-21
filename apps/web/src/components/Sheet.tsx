"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { focusRing, secondaryButton } from "@/components/admin/ui";
import { shouldCloseOnDrag } from "@/lib/layoutRules";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

const sheetStack: symbol[] = [];

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
  );
}

/**
 * Folha inferior (07d): `shadow-elevation-sheet` sobre `bg-scrim`.
 * - Portal em `document.body`, `role="dialog"`, `aria-modal="true"`, `aria-labelledby`.
 * - Sobe do rodapé (`animate-sheet-in` / `animate-scrim-in`) e fecha só por ação do usuário:
 *   botão Fechar (>= 44px), Esc, toque no véu ou arrasto para baixo pela alça (`shouldCloseOnDrag`).
 * - Nunca fecha sozinha (decisão 27/11: a confirmação do Pix fica aberta até a pessoa agir).
 * - Focus trap (`Tab`/`Shift+Tab`), trava de scroll no `body` e `onCloseRef` para não roubar foco em re-renders.
 */
export function Sheet({
  open = true,
  title,
  subtitle,
  headerExtra,
  footer,
  onClose,
  children,
}: {
  open?: boolean;
  title: string;
  subtitle?: string;
  /** Conteúdo opcional ao lado do título (ex.: contador n/max do CustomSelect). */
  headerExtra?: ReactNode;
  /** Rodapé fixo fora da área rolável (ex.: botão Confirmar do multi-select). */
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<number | null>(null);
  const [dragY, setDragY] = useState(0);
  const [mounted, setMounted] = useState(false);
  // Chamadores passam funções novas a cada render: o efeito usa a última sem reexecutar (não rouba o foco).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setMounted(true);
  }, []);

  // Trava o scroll do body enquanto a folha estiver aberta.
  useEffect(() => {
    if (!open || !mounted) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, mounted]);

  // Foco inicial ao abrir + Escape + focus trap; só a folha do topo responde.
  useEffect(() => {
    if (!open || !mounted) return;
    const token = Symbol("sheet");
    sheetStack.push(token);
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      panel.focus();
    }

    const onKey = (event: KeyboardEvent) => {
      if (sheetStack[sheetStack.length - 1] !== token) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const currentPanel = panelRef.current;
      if (!currentPanel) return;
      const items = getFocusable(currentPanel);
      if (items.length === 0) {
        event.preventDefault();
        currentPanel.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = active !== null && currentPanel.contains(active);
      const onTabbable = active !== null && items.includes(active as HTMLElement);
      if (event.shiftKey) {
        if (!inside || !onTabbable || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || !onTabbable || active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const index = sheetStack.lastIndexOf(token);
      if (index !== -1) sheetStack.splice(index, 1);
      if (previousFocus && previousFocus.isConnected) previousFocus.focus();
    };
  }, [open, mounted]);

  if (!open || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div aria-hidden="true" className="absolute inset-0 animate-scrim-in bg-scrim" onClick={() => onCloseRef.current()} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`relative flex max-h-[92dvh] w-full max-w-lg animate-sheet-in flex-col rounded-t-card border border-line-subtle bg-card shadow-elevation-sheet sm:rounded-card ${focusRing}`}
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
      >
        {/* Alça: arrastar para baixo fecha. */}
        <div
          className="flex shrink-0 touch-none justify-center pb-1 pt-2"
          onPointerDown={(e) => {
            dragStart.current = e.clientY;
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (dragStart.current !== null) setDragY(Math.max(0, e.clientY - dragStart.current));
          }}
          onPointerUp={(e) => {
            const delta = dragStart.current === null ? 0 : e.clientY - dragStart.current;
            dragStart.current = null;
            setDragY(0);
            if (shouldCloseOnDrag(delta)) onCloseRef.current();
          }}
          onPointerCancel={() => {
            dragStart.current = null;
            setDragY(0);
          }}
        >
          <span aria-hidden="true" className="h-1 w-10 rounded-full bg-line-control" />
        </div>
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line-subtle px-md pb-sm">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h2 id={titleId} className="min-w-0 text-subtitle text-fg">
                {title}
              </h2>
              {headerExtra}
            </div>
            {subtitle ? <p className="mt-0.5 text-label text-fg-secondary">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => onCloseRef.current()}
            className={`${secondaryButton} min-h-touch min-w-touch shrink-0`}
          >
            Fechar
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-md pt-md pb-[max(16px,env(safe-area-inset-bottom))]">{children}</div>
        {footer ? (
          <div className="shrink-0 border-t border-line-subtle bg-card px-md pb-[max(16px,env(safe-area-inset-bottom))] pt-md">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
