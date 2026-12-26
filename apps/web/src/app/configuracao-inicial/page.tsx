"use client";

import { FormEvent, KeyboardEvent, Ref, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { Button, buttonClass, Card } from "@/components/ui";
import { focusRing, inputClass } from "@/components/admin/ui";
import { api, ApiError } from "@/lib/api";
import { adminRecoveryError, adminSetupError, passwordProblem } from "@/lib/password";
import { tryNormalize } from "@/lib/phone";
import { useSession } from "@/lib/useSession";

type Field = "setupCode" | "phone" | "password";
type Mode = "setup" | "recovery";

const TABS: { mode: Mode; label: string }[] = [
  { mode: "setup", label: "Primeiro acesso" },
  { mode: "recovery", label: "Esqueci a senha" },
];

const COPY: Record<
  Mode,
  {
    title: string;
    codeLabel: string;
    codePlaceholder: string;
    passwordLabel: string;
    submit: string;
    busy: string;
    missingCode: string;
    intro: string;
  }
> = {
  setup: {
    title: "Configuração inicial do admin",
    codeLabel: "Código de configuração",
    codePlaceholder: "Código único do servidor",
    passwordLabel: "Senha do admin",
    submit: "Criar acesso do admin",
    busy: "Configurando…",
    missingCode: "Informe o código de configuração.",
    intro:
      "Use uma única vez para criar a senha do primeiro admin. O código é fornecido por quem opera o servidor e deixa de valer após o uso.",
  },
  recovery: {
    title: "Recuperar acesso do admin",
    codeLabel: "Código de recuperação",
    codePlaceholder: "Código temporário",
    passwordLabel: "Nova senha do admin",
    submit: "Trocar senha do admin",
    busy: "Trocando…",
    missingCode: "Informe o código de recuperação.",
    intro:
      "Para o admin que esqueceu a senha. Peça ao operador do servidor um código temporário de uso único. Jogadores pedem a redefinição direto ao admin.",
  },
};

/** Campo secreto (código ou senha) com o olho dentro do campo, como na referência. */
function SecretField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  invalid,
  error,
  disabled,
  inputRef,
  code = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "one-time-code" | "new-password";
  placeholder: string;
  invalid: boolean;
  error: string | null;
  disabled: boolean;
  inputRef: Ref<HTMLInputElement>;
  code?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const errorId = `${id}-erro`;
  const nome = code ? "código" : "senha";

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-label text-fg-secondary">
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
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
          aria-describedby={error ? errorId : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} w-full py-3 pr-12 ${code ? "font-mono" : ""}`}
        />
        <button
          type="button"
          aria-label={`${visible ? "Ocultar" : "Mostrar"} ${nome}`}
          aria-pressed={visible}
          aria-controls={id}
          disabled={disabled}
          onClick={() => setVisible((v) => !v)}
          className={`absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-control text-fg-muted transition-colors duration-fast hover:text-fg disabled:opacity-50 ${focusRing}`}
        >
          <Icon name={visible ? "visibility_off" : "visibility"} />
        </button>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-1 text-caption text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Acesso do único admin, sem depender de outro admin (decisões do Lucas):
 * - Configuração inicial: código de configuração de uso único; depois de usado, nunca mais vale.
 * - Recuperação: código temporário de uso único que quem opera o servidor define quando o admin esquece a senha
 *   (vale no máximo 10 minutos). Não reativa a configuração inicial.
 * Os códigos vivem só no servidor; aqui existem apenas no campo enquanto a tela está aberta. Nada é guardado no navegador.
 */
export default function AdminSetupPage() {
  const router = useRouter();
  const { applyUser } = useSession(false);
  const [mode, setMode] = useState<Mode>("setup");
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<Field | null>(null);
  const [closed, setClosed] = useState<{ mode: Mode; message: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const refs = {
    setupCode: useRef<HTMLInputElement>(null),
    phone: useRef<HTMLInputElement>(null),
    password: useRef<HTMLInputElement>(null),
  };
  const tabRefs = {
    setup: useRef<HTMLButtonElement>(null),
    recovery: useRef<HTMLButtonElement>(null),
  };
  const copy = COPY[mode];

  // Foco no campo com problema depois que os campos voltam a ficar habilitados (durante o envio ficam desabilitados).
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (!loading && field) refs[field].current?.focus();
  }, [focusTick, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // Link direto para a recuperação: /configuracao-inicial?aba=recuperar (modo antigo ainda aceito).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("aba") === "recuperar" || params.get("modo") === "recuperacao") setMode("recovery");
  }, []);

  function fail(message: string, f: Field | null) {
    setError(message);
    setField(f);
    setFocusTick((t) => t + 1);
  }

  function switchMode(next: Mode) {
    if (next === mode) return;
    setMode(next);
    setCode("");
    setPassword("");
    setError(null);
    setField(null);
    setClosed(null);
  }

  function onTabKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next: Mode = mode === "setup" ? "recovery" : "setup";
    switchMode(next);
    tabRefs[next].current?.focus();
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setField(null);
    if (!code.trim()) return fail(copy.missingCode, "setupCode");
    const normalized = tryNormalize(phone);
    if (!normalized.ok) return fail(normalized.error, "phone");
    const problem = passwordProblem(password);
    if (problem) return fail(problem, "password");
    setLoading(true);
    try {
      const user =
        mode === "setup"
          ? await api.adminSetup(code.trim(), normalized.phone, password)
          : await api.adminRecovery(code.trim(), normalized.phone, password);
      setCode("");
      setPassword("");
      await applyUser(user);
      router.replace("/admin");
    } catch (err) {
      const apiCode = err instanceof ApiError ? err.code : null;
      const fallback = err instanceof Error ? err.message : "Não foi possível concluir. Tente de novo.";
      const r = mode === "setup" ? adminSetupError(apiCode, fallback, password) : adminRecoveryError(apiCode, fallback, password);
      if (r.final) {
        setCode("");
        setPassword("");
        setClosed({ mode, message: r.message });
      } else if ("setupPending" in r && r.setupPending) {
        // Recuperação pedida antes de existir admin: leva para a configuração inicial, sem reaproveitar o código.
        switchMode("setup");
        setError(r.message);
      } else {
        // Código errado é limpo e recebe o foco; nos demais erros o código fica só no campo para corrigir o resto.
        if (r.field === "setupCode") setCode("");
        fail(r.message, r.field);
      }
    } finally {
      setLoading(false);
    }
  }

  const codeError = field === "setupCode" ? error : null;
  const phoneError = field === "phone" ? error : null;
  const passwordError = field === "password" ? error : null;
  const formError = field === null ? error : null;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col justify-center gap-6 bg-page px-page-mobile py-8">
      <header className="flex items-center justify-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-action bg-raised text-fg-brand shadow-glow-brand-ring">
          <Icon name="admin_panel_settings" size={24} />
        </span>
        <h1 className="font-display text-display-card uppercase italic tracking-wider text-fg">
          FUTEBOL <span className="text-fg-brand">ATEMPORAL</span>
        </h1>
      </header>

      <div className="flex w-full flex-col">
        <Card tone="hero" className="flex flex-col gap-md p-5">
          <h2 className="text-balance text-center font-display text-display-card uppercase italic text-fg">{copy.title}</h2>

          <div
            role="tablist"
            aria-label="O que você precisa fazer"
            className="grid grid-cols-2 gap-1 rounded-control border border-line-subtle bg-subtle p-1"
          >
            {TABS.map((tab) => {
              const active = mode === tab.mode;
              return (
                <button
                  key={tab.mode}
                  ref={tabRefs[tab.mode]}
                  type="button"
                  role="tab"
                  id={`aba-${tab.mode}`}
                  aria-selected={active}
                  aria-controls={`painel-${tab.mode}`}
                  tabIndex={active ? 0 : -1}
                  disabled={loading}
                  onClick={() => switchMode(tab.mode)}
                  onKeyDown={onTabKeyDown}
                  className={`flex min-h-touch items-center justify-center rounded-badge border px-3 text-label transition-colors duration-fast ${
                    active ? "border-line-subtle bg-raised text-fg-brand" : "border-transparent text-fg-muted hover:text-fg"
                  } ${focusRing}`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {closed && closed.mode === mode ? (
            <div id={`painel-${mode}`} role="tabpanel" aria-labelledby={`aba-${mode}`} className="flex flex-col gap-md">
              <p role="alert" className="rounded-control bg-warning-bg px-3 py-2 text-body text-warning">
                {closed.message}
              </p>
              <Link href="/login" className={buttonClass("primary", true, "py-3")}>
                Ir para o login
              </Link>
            </div>
          ) : (
            <div id={`painel-${mode}`} role="tabpanel" aria-labelledby={`aba-${mode}`} className="flex flex-col gap-md">
              <div className="rounded-control border border-line-subtle bg-subtle p-3">
                <p className="text-pretty text-caption text-fg-secondary">{copy.intro}</p>
              </div>

              <form onSubmit={onSubmit} className="flex flex-col gap-md" noValidate aria-describedby={formError ? "config-erro" : undefined}>
                <SecretField
                  id="codigo"
                  label={copy.codeLabel}
                  placeholder={copy.codePlaceholder}
                  autoComplete="one-time-code"
                  value={code}
                  onChange={setCode}
                  invalid={field === "setupCode"}
                  error={codeError}
                  disabled={loading}
                  inputRef={refs.setupCode}
                  code
                />

                <div>
                  <label htmlFor="phone" className="mb-1 block text-label text-fg-secondary">
                    Celular do admin
                  </label>
                  <input
                    ref={refs.phone}
                    id="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    placeholder="(11) 99999-9999"
                    aria-invalid={field === "phone" || undefined}
                    aria-describedby={phoneError ? "phone-erro" : undefined}
                    disabled={loading}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={`${inputClass} w-full py-3`}
                  />
                  {phoneError ? (
                    <p id="phone-erro" role="alert" className="mt-1 text-caption text-danger">
                      {phoneError}
                    </p>
                  ) : null}
                </div>

                <SecretField
                  id="password"
                  label={copy.passwordLabel}
                  placeholder="Mínimo 8 caracteres"
                  autoComplete="new-password"
                  value={password}
                  onChange={setPassword}
                  invalid={field === "password"}
                  error={passwordError}
                  disabled={loading}
                  inputRef={refs.password}
                />

                {formError ? (
                  <p id="config-erro" role="alert" className="rounded-control bg-danger-bg px-3 py-2 text-body text-danger">
                    {formError}
                  </p>
                ) : null}

                <Button type="submit" fullWidth loading={loading} className="py-3">
                  {loading ? copy.busy : copy.submit}
                </Button>
              </form>

              <div className="flex items-center justify-center gap-2 border-t border-line-subtle/60 pt-2">
                <span className="text-body text-fg-muted">Lembrou a senha?</span>
                <Link href="/login" className={`text-body-strong text-fg-brand underline-offset-2 hover:underline ${focusRing}`}>
                  Entrar
                </Link>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
