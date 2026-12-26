"use client";

import { FormEvent, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PasswordField } from "@/components/PasswordField";
import { Icon } from "@/components/icons/Icon";
import { Button, Card, ScreenTitle } from "@/components/ui";
import { inputClass } from "@/components/admin/ui";
import { api, ApiError } from "@/lib/api";
import { loginErrorMessage } from "@/lib/password";
import { formatBr, tryNormalize } from "@/lib/phone";
import { useSession } from "@/lib/useSession";

const EMPTY_MESSAGE = "Preencha celular e senha para entrar.";
const SESSION_NOTE = "Sessão ativa por 28 dias · Confirme presença, veja os times e pague a diária.";

/** Máscara brasileira existente em lib/phone: até 11 dígitos, formatados como (11) 99999-9999. */
function maskPhone(value: string) {
  return formatBr(value.replace(/\D/g, "").slice(0, 11));
}

/**
 * Tela de login (referência 01_login_refinada). Sem sessão não há partida, então o subtítulo
 * é genérico ("Lista, sorteio e súmula da sua pelada"); o grupo só é carregado depois do login.
 */
export default function LoginPage() {
  const router = useRouter();
  const { applyUser } = useSession(false);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState({ phone: false, password: false });
  const [forgotOpen, setForgotOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const phoneRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  function clearFeedback() {
    setError(null);
    setInvalid({ phone: false, password: false });
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;

    const missingPhone = phone.trim() === "";
    const missingPassword = password === "";
    if (missingPhone || missingPassword) {
      setInvalid({ phone: missingPhone, password: missingPassword });
      setError(EMPTY_MESSAGE);
      (missingPhone ? phoneRef : passwordRef).current?.focus();
      return;
    }

    clearFeedback();
    const normalized = tryNormalize(phone);
    if (!normalized.ok) {
      setInvalid({ phone: true, password: false });
      setError(normalized.error);
      phoneRef.current?.focus();
      return;
    }

    setLoading(true);
    try {
      const user = await api.login(normalized.phone, password);
      await applyUser(user);
      router.replace("/");
    } catch (err) {
      // 401 com code: invalid_credentials (genérico, não revela se o celular existe), locked_out, invalid_phone.
      const fallback = err instanceof Error ? err.message : "Não foi possível entrar. Tente de novo.";
      setError(loginErrorMessage(err instanceof ApiError ? err.code : null, fallback));
      phoneRef.current?.focus();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col justify-between bg-page px-page-mobile py-8">
      <main className="flex flex-1 flex-col justify-center gap-6">
        <header className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-action bg-raised shadow-glow-brand-ring">
            <Icon name="sports_soccer" size={36} className="text-fg-brand" />
          </div>
          <div className="flex flex-col gap-1">
            <ScreenTitle title="FUTEBOL" highlight="ATEMPORAL" highlightBrand />
            <p className="text-caption text-fg-muted">Lista, sorteio e súmula da sua pelada</p>
          </div>
        </header>

        <Card tone="hero" className="flex flex-col gap-5 p-5">
          <h2 className="text-center font-display text-display-card uppercase italic text-fg">Entrar</h2>

          <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate aria-describedby={error ? "login-erro" : undefined}>
            <div className="flex flex-col gap-2">
              <label htmlFor="phone" className="text-label text-fg-secondary">
                Celular
              </label>
              <input
                ref={phoneRef}
                id="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                placeholder="(11) 99999-9999"
                aria-invalid={invalid.phone || undefined}
                aria-describedby={error ? "login-erro" : undefined}
                value={phone}
                onChange={(e) => {
                  setPhone(maskPhone(e.target.value));
                  clearFeedback();
                }}
                className={`${inputClass} w-full ${invalid.phone ? "fa-shake" : ""}`}
              />
            </div>

            <PasswordField
              ref={passwordRef}
              id="password"
              label="Senha"
              autoComplete="current-password"
              placeholder="Sua senha"
              value={password}
              onChange={(value) => {
                setPassword(value);
                clearFeedback();
              }}
              invalid={invalid.password}
              describedBy={error ? "login-erro" : undefined}
              action={
                <button
                  type="button"
                  aria-expanded={forgotOpen}
                  aria-controls="login-esqueceu"
                  onClick={() => setForgotOpen((open) => !open)}
                  className="-my-3 inline-flex min-h-touch items-center text-label text-fg-secondary underline-offset-4 hover:text-fg hover:underline"
                >
                  Esqueceu a senha?
                </button>
              }
            />

            {error ? (
              <p id="login-erro" role="alert" className="text-caption text-danger">
                {error}
              </p>
            ) : null}

            <Button type="submit" fullWidth trailingIcon="arrow_forward" loading={loading} className="mt-2">
              Entrar
            </Button>
          </form>

          {forgotOpen ? (
            <div id="login-esqueceu" className="rounded-control border border-line-subtle bg-subtle p-3 text-body text-fg-secondary">
              <p>Jogadores pedem a redefinição da senha ao admin do grupo.</p>
              <p className="mt-1">
                É admin?{" "}
                <Link href="/configuracao-inicial?aba=recuperar" className="font-semibold text-fg-brand hover:underline">
                  Recuperar acesso do admin
                </Link>
              </p>
            </div>
          ) : null}

          <div className="flex items-center justify-center gap-2 border-t border-line-subtle/60 pt-3">
            <span className="text-body text-fg-muted">Não tem conta?</span>
            <Link href="/cadastro" className="-my-3 inline-flex min-h-touch items-center text-body-strong text-fg-brand hover:underline">
              Cadastre-se
            </Link>
          </div>
        </Card>
      </main>

      <footer className="pt-6 text-center">
        <p className="text-caption text-fg-muted text-pretty">{SESSION_NOTE}</p>
      </footer>
    </div>
  );
}
