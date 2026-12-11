"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";

export type ToastTone = "success" | "error" | "info";
type ToastMsg = { id: number; text: string; tone: ToastTone; action?: { label: string; onClick: () => void } };

const ICON: Record<ToastTone, IconName> = { success: "check_circle", error: "error", info: "info" };
const TONE: Record<ToastTone, string> = {
  success: "border-success/40 text-success",
  error: "border-danger/40 text-danger",
  info: "border-line-subtle text-fg",
};

type Ctx = { show: (text: string, tone?: ToastTone, action?: ToastMsg["action"]) => void };
const ToastContext = createContext<Ctx | null>(null);

/** Um toast por tela: o novo substitui o anterior (ui-motion). Entra 8 px em 200 ms e sai 4 px em 160 ms. */
export function ToastProvider({ children, durationMs = 4000 }: { children: ReactNode; durationMs?: number }) {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const [leaving, setLeaving] = useState(false);
  const seq = useRef(0);

  const show = useCallback<Ctx["show"]>((text, tone = "info", action) => {
    seq.current += 1;
    setLeaving(false);
    setMsg({ id: seq.current, text, tone, action });
  }, []);

  useEffect(() => {
    if (!msg) return;
    const out = window.setTimeout(() => setLeaving(true), durationMs);
    const gone = window.setTimeout(() => setMsg((m) => (m?.id === msg.id ? null : m)), durationMs + 160);
    return () => {
      window.clearTimeout(out);
      window.clearTimeout(gone);
    };
  }, [msg, durationMs]);

  // Valor estável: a página dentro da moldura não re-renderiza quando só o toast da moldura muda.
  // Sem isso, publicar slots (que dependem do render da página) e re-renderizar a moldura entrariam em laço.
  const ctx = useMemo<Ctx>(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={ctx}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+72px)] z-[60] flex justify-center px-4">
        {msg ? (
          <div
            key={msg.id}
            data-tone={msg.tone}
            className={[
              "pointer-events-auto flex max-w-sm items-center gap-2 rounded-card border bg-raised px-4 py-3 text-body-strong shadow-elevation-3",
              TONE[msg.tone],
              leaving ? "fa-toast-out" : "fa-toast-in",
            ].join(" ")}
          >
            <Icon name={ICON[msg.tone]} />
            <span className="text-fg">{msg.text}</span>
            {msg.action ? (
              <button type="button" className="ml-2 min-h-touch text-button text-fg-brand underline" onClick={msg.action.onClick}>
                {msg.action.label}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}

/** Mostra um toast. Fora do provider não faz nada (telas antigas continuam funcionando). */
export function useToast(): Ctx {
  return useContext(ToastContext) ?? { show: () => undefined };
}
