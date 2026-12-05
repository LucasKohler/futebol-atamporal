"use client";

import { forwardRef, useState, type ReactNode } from "react";
import { focusRing, inputClass } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { passwordChecks } from "@/lib/password";

/** Rótulos curtos da referência (a regra em si continua em lib/password.ts). */
const RULE_LABEL: Record<string, string> = {
  length: "8+ caracteres",
  upper: "1 maiúscula",
  lower: "1 minúscula",
  digit: "1 número",
};

/**
 * Campo de senha com mostrar/ocultar (botão com ícone e aria-pressed), ação opcional ao lado do rótulo
 * (ex.: "Esqueceu a senha?") e, opcionalmente, a checklist de requisitos ligada ao campo por aria-describedby.
 */
export const PasswordField = forwardRef<
  HTMLInputElement,
  {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    autoComplete: "current-password" | "new-password" | "one-time-code";
    showRules?: boolean;
    invalid?: boolean;
    disabled?: boolean;
    /** Ação à direita do rótulo (um link/botão de ajuda, por exemplo). */
    action?: ReactNode;
    /** Ids externos de mensagem/ajuda associados ao campo, além da checklist. */
    describedBy?: string;
    placeholder?: string;
  }
>(function PasswordField(
  { id, label, value, onChange, autoComplete, showRules, invalid, disabled, action, describedBy, placeholder },
  ref,
) {
  const [visible, setVisible] = useState(false);
  const rulesId = `${id}-regras`;
  const describedByIds = [describedBy, showRules ? rulesId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-label text-fg-secondary">
          {label}
        </label>
        {action}
      </div>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          disabled={disabled}
          placeholder={placeholder}
          aria-invalid={invalid || undefined}
          aria-describedby={describedByIds}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} w-full pr-12 ${invalid ? "fa-shake" : ""}`}
        />
        <button
          type="button"
          aria-pressed={visible}
          aria-controls={id}
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          disabled={disabled}
          onClick={() => setVisible((v) => !v)}
          className={`absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-control text-fg-muted transition-colors duration-instant ease-standard hover:text-fg disabled:opacity-50 ${focusRing}`}
        >
          <Icon name={visible ? "visibility_off" : "visibility"} />
        </button>
      </div>
      {showRules ? (
        <ul id={rulesId} className="grid grid-cols-2 gap-1 pt-1 text-caption" aria-label="Requisitos da senha">
          {passwordChecks(value).map((c) => (
            <li key={c.id} className={`flex items-center gap-1 ${c.ok ? "text-success" : "text-fg-muted"}`}>
              <Icon name={c.ok ? "check_circle" : "radio_button_unchecked"} size={14} className={c.ok ? "text-success" : "text-fg-brand"} />
              {RULE_LABEL[c.id] ?? c.label}
              <span className="sr-only">{c.ok ? " (atendido)" : " (pendente)"}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
});
