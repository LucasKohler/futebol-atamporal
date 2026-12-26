"use client";

import { FormEvent, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PasswordField } from "@/components/PasswordField";
import { Icon } from "@/components/icons/Icon";
import { Button, Card } from "@/components/ui";
import { inputClass } from "@/components/admin/ui";
import { api } from "@/lib/api";
import { passwordProblem, registerErrorMessage } from "@/lib/password";
import { formatBr, tryNormalize } from "@/lib/phone";
import { useSession } from "@/lib/useSession";

type Field = "displayName" | "phone" | "password";

/** Máscara brasileira existente em lib/phone: até 11 dígitos, formatados como (11) 99999-9999. */
function maskPhone(value: string) {
  return formatBr(value.replace(/\D/g, "").slice(0, 11));
}

/**
 * Cadastro (referência 02_cadastro_refinada): nome imutável, celular com máscara e checklist de senha
 * em tempo real. O primário só habilita quando todas as regras de lib/password.ts estão cumpridas.
 */
export default function RegisterPage() {
  const router = useRouter();
  const { applyUser } = useSession(false);
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<Record<Field, boolean>>({ displayName: false, phone: false, password: false });
  const [loading, setLoading] = useState(false);
  const refs = {
    displayName: useRef<HTMLInputElement>(null),
    phone: useRef<HTMLInputElement>(null),
    password: useRef<HTMLInputElement>(null),
  };

  const passwordReason = passwordProblem(password);
  const canSubmit = passwordReason === null;

  function clearFeedback() {
    setError(null);
    setInvalid({ displayName: false, phone: false, password: false });
  }

  function fail(message: string, field: Field) {
    setError(message);
    setInvalid({ displayName: field === "displayName", phone: field === "phone", password: field === "password" });
    refs[field].current?.focus();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;
    clearFeedback();
    if (displayName.trim().length < 2) return fail("Informe o nome.", "displayName");
    const normalized = tryNormalize(phone);
    if (!normalized.ok) return fail(normalized.error, "phone");
    if (passwordReason) return fail(passwordReason, "password");

    setLoading(true);
    try {
      const user = await api.register(normalized.phone, displayName.trim(), password);
      await applyUser(user);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? registerErrorMessage(err.message, password) : "Não foi possível criar a conta. Tente de novo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col justify-between bg-page px-page-mobile py-8">
      <main className="flex flex-1 flex-col justify-center gap-6">
        <header className="flex items-center justify-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-action bg-raised shadow-glow-brand-ring">
            <Icon name="sports_soccer" size={24} className="text-fg-brand" />
          </div>
          <h1 className="font-display text-display-card uppercase italic tracking-wider text-fg">
            FUTEBOL <span className="text-fg-brand">ATEMPORAL</span>
          </h1>
        </header>

        <Card tone="hero" className="flex flex-col gap-5 p-5">
          <h2 className="text-center font-display text-display-card uppercase italic text-fg">Criar conta</h2>

          <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate aria-describedby={error ? "cadastro-erro" : undefined}>
            <div className="flex flex-col gap-1">
              <label htmlFor="displayName" className="text-label text-fg-secondary">
                Nome ou apelido
              </label>
              <input
                ref={refs.displayName}
                id="displayName"
                autoComplete="name"
                required
                minLength={2}
                placeholder="Como a galera te chama"
                aria-invalid={invalid.displayName || undefined}
                aria-describedby="displayName-ajuda"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  clearFeedback();
                }}
                className={`${inputClass} w-full ${invalid.displayName ? "fa-shake" : ""}`}
              />
              <span id="displayName-ajuda" className="text-caption text-fg-muted">
                O nome não pode ser alterado depois.
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="phone" className="text-label text-fg-secondary">
                Celular
              </label>
              <input
                ref={refs.phone}
                id="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                placeholder="(11) 99999-9999"
                aria-invalid={invalid.phone || undefined}
                value={phone}
                onChange={(e) => {
                  setPhone(maskPhone(e.target.value));
                  clearFeedback();
                }}
                className={`${inputClass} w-full ${invalid.phone ? "fa-shake" : ""}`}
              />
            </div>

            <PasswordField
              ref={refs.password}
              id="password"
              label="Senha"
              autoComplete="new-password"
              placeholder="Crie uma senha forte"
              value={password}
              onChange={(value) => {
                setPassword(value);
                clearFeedback();
              }}
              invalid={invalid.password}
              describedBy={error ? "cadastro-erro" : undefined}
              showRules
            />

            {error ? (
              <p id="cadastro-erro" role="alert" className="text-caption text-danger">
                {error}
              </p>
            ) : null}

            {passwordReason ? (
              <p id="cadastro-motivo" className="sr-only">
                {passwordReason}
              </p>
            ) : null}

            <Button
              type="submit"
              fullWidth
              trailingIcon="arrow_forward"
              loading={loading}
              disabled={!canSubmit}
              className="mt-1"
              aria-describedby={!canSubmit ? "cadastro-motivo password-regras" : undefined}
            >
              Cadastrar
            </Button>
          </form>

          <div className="flex items-center justify-center gap-2 border-t border-line-subtle pt-3">
            <span className="text-body text-fg-muted">Já tem conta?</span>
            <Link href="/login" className="-my-3 inline-flex min-h-touch items-center text-body-strong text-fg-brand hover:underline">
              Entrar
            </Link>
          </div>
        </Card>
      </main>
    </div>
  );
}
