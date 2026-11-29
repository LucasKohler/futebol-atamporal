"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { focusRing, secondaryButton } from "@/components/admin/ui";

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
  );
}

/**
 * Folha modal responsiva acessível (bottom sheet no mobile, diálogo centralizado no desktop).
 * - Portal em `document.body`, `role="dialog"`, `aria-modal="true"`, `aria-labelledby`.
 * - Focus trap (`Tab`/`Shift+Tab`), fechamento por `Escape`, clique no scrim e botão `Fechar` (>= 44px).
 * - Trava o scroll do `body` enquanto aberta e respeita `92dvh` + `safe-area-inset-bottom`.
 * - Mantém `onClose` em ref para não roubar o foco durante re-renders do conteúdo.
 */
export function Sheet({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setMounted(true);
  }, []);

  // Trava o scroll do body enquanto a folha estiver aberta.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Foco inicial ao abrir + Escape + focus trap (sem depender de onClose para não roubar foco).
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      panel.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const currentPanel = panelRef.current;
      if (!currentPanel) return;
      const focusables = getFocusable(currentPanel);
      if (focusables.length === 0) {
        event.preventDefault();
        currentPanel.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !currentPanel.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !currentPanel.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCloseRef.current();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-line-subtle bg-card shadow-sheet sm:max-w-lg sm:rounded-2xl ${focusRing}`}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line-subtle px-md py-sm">
          <div className="min-w-0">
            <h2 id={titleId} className="text-subtitle text-fg">
              {title}
            </h2>
            {subtitle ? <p className="mt-0.5 text-label-md text-fg-secondary">{subtitle}</p> : null}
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
        <div className="overflow-y-auto px-md pt-md pb-[max(16px,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
