"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PasswordField } from "@/components/PasswordField";
import { Icon } from "@/components/icons/Icon";
import { Button, Card, ScreenTitle } from "@/components/ui";
import { inputClass } from "@/components/admin/ui";
import { phoneFromHash } from "@/lib/accessLink";
import { api, ApiError } from "@/lib/api";
import { loginErrorMessage, passwordProblem, registerErrorMessage } from "@/lib/password";
import { maskPhone, tryNormalize } from "@/lib/phone";
import { useSession } from "@/lib/useSession";

const SESSION_NOTE = "Sessão ativa por 28 dias · Confirme presença, veja os times e pague a diária.";
const UNKNOWN_PHONE = "Este celular não está no grupo. Confira o número ou peça ao admin para te adicionar.";
const FIRST_ACCESS_BUSY = "Digite sua senha. Se ainda não criou uma, espere um minuto e toque em Trocar celular.";
const ACTION_LINK = "-my-3 inline-flex min-h-touch items-center text-label text-fg-secondary underline-offset-4 hover:text-fg hover:underline";

/** `phone`: só o celular. `password`: conta já ativada. `create`: conta pré-criada que nunca entrou. */
type Step = "phone" | "password" | "create";

const TITLE: Record<Step, string> = { phone: "Entrar", password: "Entrar", create: "Criar senha" };
const SUBMIT: Record<Step, string> = { phone: "Continuar", password: "Entrar", create: "Criar senha e entrar" };

/**
 * Tela de login (referência 01_login_refinada), em etapas: o celular decide se a pessoa digita a senha ou cria a
 * dela no primeiro acesso. O link do WhatsApp (`/login#cel=...`) só traz o celular preenchido.
 * Sem sessão não há partida, então o subtítulo é genérico; o grupo só é carregado depois do login.
 */
export default function LoginPage() {
  const router = useRouter();
  const { applyUser } = useSession(false);
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<"phone" | "password" | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const phoneRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // Link de acesso: preenche o celular e tira o número da barra de endereço e do histórico.
  // `hashchange` cobre o link aberto com o login já na tela.
  useEffect(() => {
    function readLink() {
      const fromLink = phoneFromHash(window.location.hash);
      if (!fromLink) return;
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      setStep("phone");
      setPassword("");
      setError(null);
      setInvalid(null);
      setPhone(maskPhone(fromLink));
    }
    readLink();
    window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, []);

  // A senha recebe o foco quando a etapa dela aparece.
  useEffect(() => {
    if (step !== "phone") passwordRef.current?.focus();
  }, [step]);

  function clearFeedback() {
    setError(null);
    setInvalid(null);
  }

  function goTo(next: Step) {
    setStep(next);
    setPassword("");
    setForgotOpen(false);
    setError(null);
    setInvalid(null);
  }

  function fail(message: string, field: "phone" | "password") {
    setError(message);
    setInvalid(field);
    (field === "phone" ? phoneRef : passwordRef).current?.focus();
  }

  async function submitPhone(normalized: string) {
    try {
      const { status } = await api.lookupPhone(normalized);
      if (status === "unknown") fail(UNKNOWN_PHONE, "phone");
      else goTo(status === "first_access" ? "create" : "password");
    } catch (err) {
      // Limite de consultas (429) ou API ainda sem esta rota (404, deploy escalonado): segue para a senha,
      // para não barrar quem já tem conta.
      if (err instanceof ApiError && (err.status === 429 || err.status === 404)) {
        goTo("password");
        setError(FIRST_ACCESS_BUSY);
        return;
      }
      fail(err instanceof ApiError ? err.message : "Não foi possível continuar. Tente de novo.", "phone");
    }
  }

  async function submitLogin(normalized: string) {
    try {
      const user = await api.login(normalized, password);
      await applyUser(user);
      router.replace("/");
    } catch (err) {
      // 401 com code: invalid_credentials (genérico, não diz qual dos dois está errado) ou locked_out.
      const fallback = err instanceof Error ? err.message : "Não foi possível entrar. Tente de novo.";
      setError(loginErrorMessage(err instanceof ApiError ? err.code : null, fallback));
      passwordRef.current?.focus();
    }
  }

  async function submitFirstAccess(normalized: string) {
    const problem = passwordProblem(password);
    if (problem) return fail(problem, "password");
    try {
      const user = await api.firstAccess(normalized, password);
      await applyUser(user);
      router.replace("/");
    } catch (err) {
      const code = err instanceof ApiError ? err.code : null;
      if (code === "unknown_phone") {
        goTo("phone");
        fail(UNKNOWN_PHONE, "phone");
      } else if (code === "already_activated") {
        goTo("password");
        setError("Esta conta já tem senha. Entre com ela.");
      } else if (err instanceof ApiError && err.status === 429) {
        setError("Muitas tentativas agora. Espere um minuto e tente de novo.");
      } else {
        setError(err instanceof Error ? registerErrorMessage(err.message, password) : "Não foi possível criar a senha. Tente de novo.");
      }
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;
    clearFeedback();

    const normalized = tryNormalize(phone);
    if (!normalized.ok) return fail(normalized.error, "phone");
    if (step !== "phone" && password === "") return fail("Informe a senha.", "password");

    setLoading(true);
    try {
      if (step === "phone") await submitPhone(normalized.phone);
      else if (step === "password") await submitLogin(normalized.phone);
      else await submitFirstAccess(normalized.phone);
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
          <h2 className="text-center font-display text-display-card uppercase italic text-fg">{TITLE[step]}</h2>

          <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate aria-describedby={error ? "login-erro" : undefined}>
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="phone" className="text-label text-fg-secondary">
                  Celular
                </label>
                {step !== "phone" ? (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      goTo("phone");
                      phoneRef.current?.focus();
                    }}
                    className={ACTION_LINK}
                  >
                    Trocar celular
                  </button>
                ) : null}
              </div>
              <input
                ref={phoneRef}
                id="phone"
                type="tel"
                inputMode="tel"
                autoComplete={step === "phone" ? "tel" : "username"}
                required
                readOnly={step !== "phone"}
                placeholder="(11) 99999-9999"
                aria-invalid={invalid === "phone" || undefined}
                aria-describedby={error && invalid !== "password" ? "login-erro" : undefined}
                value={phone}
                onChange={(e) => {
                  setPhone(maskPhone(e.target.value));
                  clearFeedback();
                }}
                className={`${inputClass} w-full read-only:text-fg-secondary ${invalid === "phone" ? "fa-shake" : ""}`}
              />
            </div>

            {step !== "phone" ? (
              <PasswordField
                key={step}
                ref={passwordRef}
                id="password"
                label={step === "create" ? "Nova senha" : "Senha"}
                autoComplete={step === "create" ? "new-password" : "current-password"}
                showRules={step === "create"}
                value={password}
                onChange={(value) => {
                  setPassword(value);
                  clearFeedback();
                }}
                invalid={invalid === "password"}
                describedBy={error ? "login-erro" : undefined}
                action={
                  step === "password" ? (
                    <button
                      type="button"
                      aria-expanded={forgotOpen}
                      aria-controls="login-esqueceu"
                      onClick={() => setForgotOpen((open) => !open)}
                      className={ACTION_LINK}
                    >
                      Esqueceu a senha?
                    </button>
                  ) : null
                }
              />
            ) : null}

            {error ? (
              <p id="login-erro" role="alert" className="text-caption text-danger">
                {error}
              </p>
            ) : null}

            <Button type="submit" fullWidth trailingIcon="arrow_forward" loading={loading} className="mt-2">
              {SUBMIT[step]}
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
        </Card>
      </main>

      <footer className="pt-6 text-center">
        <p className="text-caption text-fg-muted text-pretty">{SESSION_NOTE}</p>
      </footer>
    </div>
  );
}
