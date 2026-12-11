"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/ui";
import { hasInstallPrompt, onInstallPromptChange, promptInstall } from "@/lib/install";
import { dismissUntil, INSTALL_DISMISS_KEY, isDismissed } from "@/lib/notifications";
import { currentPlatform, isStandaloneDisplay } from "@/lib/push";

/**
 * Altura do banner compacto: ação e fechar com o mínimo de toque de 44 px do design system
 * + 10 px de respiro em cima e embaixo + 2 px de borda.
 * O convite de espera, o prompt e o caminho do iOS usam a mesma altura, então o hero não se
 * move quando o `beforeinstallprompt` chega tarde.
 */
const BANNER_HEIGHT = "min-h-[66px]";

/**
 * `pending`: só a variante card usa no SSR/1º frame: ela não reserva espaço, então espera o
 * navegador responder para não piscar em quem já instalou.
 * `waiting`: HTML estático e navegador elegível ao `beforeinstallprompt` que ainda não chegou;
 * o espaço já nasce preenchido pelo convite com orientação (nunca por um slot vazio permanente).
 * Como o servidor não sabe a plataforma, o convite traz as duas instruções e o CSS escolhe a do
 * Safari iOS quando o script antes do paint marca o `<html>` com `fa-install-banner-ios` — o
 * script só põe a classe, nunca toca no texto, então o DOM continua do React e este estado não
 * nasce com a instrução de outra plataforma visível no iPhone. O mesmo script esconde o convite
 * do HTML para quem dispensou, está em standalone ou usa navegador sem instalação — assim o hero
 * não começa mais abaixo para subir depois da hidratação.
 */
type BannerState = "pending" | "waiting" | "hidden" | "standalone" | "prompt" | "ios-guide";

/**
 * O primeiro cálculo precisa acontecer antes do paint para o banner elegível já ocupar o espaço
 * sem empurrar o hero depois; no servidor não há layout, então usa `useEffect` e evita o aviso
 * de `useLayoutEffect` no SSR.
 */
const useBrowserLayoutEffect: typeof useEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

/** localStorage pode faltar ou lançar (modo privado, storage bloqueado): a dispensa vira só da sessão. */
function isDismissedLocally(): boolean {
  try {
    return isDismissed(window.localStorage.getItem(INSTALL_DISMISS_KEY), Date.now());
  } catch {
    return false;
  }
}

/** Grava a dispensa; sem storage, ela vale só até a aba fechar. */
function storeDismissal(until: number): void {
  try {
    window.localStorage.setItem(INSTALL_DISMISS_KEY, String(until));
  } catch {
    // storage bloqueado: o estado da sessão ainda esconde o banner
  }
}

/**
 * Chromium (Chrome, Edge, Opera) anuncia `beforeinstallprompt`; Firefox e Safari não.
 * Enquanto o evento não chega, o navegador elegível mantém o convite com orientação no lugar.
 */
function isInstallPromptBrowser(isIos: boolean): boolean {
  if (isIos || typeof window === "undefined") return false;
  if ("onbeforeinstallprompt" in window) return true;
  return /Chrome\/|Chromium\/|Edg\//.test(navigator.userAgent);
}

/**
 * Convite para instalar o app.
 * - `banner`: na Home, acima do hero, compacto como o protótipo B (título, apoio, ação e fechar).
 *   Em navegador elegível sem o evento, mostra a orientação de instalação no mesmo espaço (sem
 *   "Instalar" sem efeito e sem slot vazio). O prompt tardio troca o texto pela ação sem mudar a
 *   altura. Dispensar esconde por 14 dias (preferência local, não é dado sensível).
 * - `card`: no Perfil; instruções por plataforma, sem reservar o slot do banner.
 * Em modo standalone (app já instalado) some nas duas variantes.
 */
export function InstallAppBanner({ variant = "banner" }: { variant?: "banner" | "card" }) {
  const titleId = useId();
  const dismissedInView = useRef(false);
  // No HTML estático o banner precisa nascer com o convite visível: se o SSR devolvesse null e o
  // `beforeinstallprompt`/sessão demorassem, o hero só apareceria depois da hidratação, 82 px
  // abaixo. O script antes do paint esconde este mesmo convite para quem não deve vê-lo.
  const [state, setState] = useState<BannerState>(variant === "banner" ? "waiting" : "pending");
  const [msg, setMsg] = useState<string | null>(null);

  useBrowserLayoutEffect(() => {
    const compute = () => {
      if (isStandaloneDisplay()) {
        setState("standalone");
        return;
      }
      const dismissed = variant === "banner" && (dismissedInView.current || isDismissedLocally());
      if (dismissed) {
        setState("hidden");
        return;
      }
      if (hasInstallPrompt()) {
        setState("prompt");
        return;
      }
      const platform = currentPlatform();
      if (platform.isIosSafari) {
        setState("ios-guide");
        return;
      }
      setState(isInstallPromptBrowser(platform.isIos) ? "waiting" : "hidden");
    };
    compute();
    // A partir da hidratação, a dispensa segue o estado do componente a cada visita à Home.
    if (variant === "banner") document.documentElement.classList.remove("fa-install-banner-off");
    return onInstallPromptChange(compute);
  }, [variant]);

  // O card do Perfil não reserva espaço; só aparece depois de saber que o app não está instalado.
  if (variant === "card") {
    if (state === "pending" || state === "standalone") return null;
    return <CardVariant titleId={titleId} mode={state} msg={msg} setMsg={setMsg} />;
  }

  // Sem slot invisível: `pending`, `hidden` (inelegível ou dispensado) e `standalone` não pintam
  // nada; `waiting` pinta o convite com orientação, e `prompt`/`ios-guide` o banner completo.
  if (state === "pending" || state === "standalone" || state === "hidden") return null;

  const support = state === "ios-guide" ? "No iPhone: Compartilhar → Início" : "na tela inicial";

  const dismiss = () => {
    dismissedInView.current = true;
    storeDismissal(dismissUntil(Date.now()));
    setMsg(null);
    setState("hidden");
  };

  return (
    <section
      aria-labelledby={titleId}
      data-install-banner
      data-install-banner-state={state}
      className={`mb-4 flex ${BANNER_HEIGHT} flex-col justify-center rounded-card border border-line-subtle bg-card px-3 py-2.5 [@media(display-mode:standalone)]:hidden`}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-control border border-[color-mix(in_srgb,var(--action-primary)_40%,transparent)] bg-page font-display text-label italic text-fg-brand"
          >
            FA
          </span>
          <div className="min-w-0">
            <h2 id={titleId} className="truncate text-body-strong text-fg">
              Instale o app
            </h2>
            {/* O apoio estático não é região viva. A região de status existe vazia desde o início
                e só recebe texto quando uma ação responde: assim o anúncio é confiável. */}
            <p className="truncate text-caption text-fg-muted">
              {msg ??
                (state === "waiting" ? (
                  <>
                    <span data-install-support="chromium">Abra o menu → Instalar app</span>
                    <span data-install-support="ios">No iPhone: Compartilhar → Início</span>
                  </>
                ) : (
                  support
                ))}
            </p>
            <span role="status" className="sr-only">
              {msg ?? ""}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {state === "prompt" ? (
            <button
              type="button"
              onClick={async () => {
                setMsg("Instalando…");
                const r = await promptInstall();
                setMsg(r === "accepted" ? "Instalando…" : r === "dismissed" ? "Instalação cancelada" : "Indisponível agora");
              }}
              className="press inline-flex min-h-touch min-w-touch items-center justify-center rounded-full bg-action px-3 text-label font-semibold text-fg-on-brand transition-colors duration-fast ease-standard hover:bg-action-pressed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              Instalar
            </button>
          ) : null}
          <button
            type="button"
            onClick={dismiss}
            className="press inline-flex min-h-touch min-w-touch items-center justify-center rounded-full text-fg-muted transition-colors duration-fast ease-standard hover:bg-raised hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            aria-label="Dispensar convite de instalação por 14 dias"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
      </div>
    </section>
  );
}

/** Card do Perfil: instruções por plataforma e botão de 1 toque quando o navegador permite. */
function CardVariant({
  titleId,
  mode,
  msg,
  setMsg,
}: {
  titleId: string;
  mode: Exclude<BannerState, "pending" | "standalone">;
  msg: string | null;
  setMsg: (value: string | null) => void;
}) {
  const platform = currentPlatform();
  const instructions = platform.isIos
    ? "No iPhone, abra este endereço no Safari e toque em Compartilhar, depois em Adicionar à Tela de Início."
    : platform.isAndroid
      ? "No Android, abra este endereço no Chrome e use o menu do navegador para instalar o app na tela inicial."
      : "Abra este endereço no Chrome (Android) ou no Safari (iPhone) para instalar o app na tela inicial.";

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon name="install_mobile" className="text-fg-brand" />
          <h2 id={titleId} className="text-subtitle text-fg">
            App no celular
          </h2>
        </div>
      </div>

      {mode === "prompt" ? (
        <>
          <p className="text-body text-fg-muted">
            Instale com um toque para abrir a pelada em tela cheia e receber os avisos da lista e do sorteio.
          </p>
          <Button
            variant="secondary"
            icon="install_mobile"
            className="self-start"
            onClick={async () => {
              const r = await promptInstall();
              setMsg(
                r === "accepted"
                  ? "Instalando… o ícone aparece na tela inicial."
                  : r === "dismissed"
                    ? "Tudo bem, você pode instalar depois."
                    : "Instalação indisponível agora.",
              );
            }}
          >
            Instalar app
          </Button>
        </>
      ) : mode === "ios-guide" ? (
        <>
          <p className="text-body text-fg-muted">
            No iPhone, instale pelo Safari em 2 passos (necessário para receber avisos no celular):
          </p>
          <ol className="flex flex-col gap-2 text-body text-fg-secondary">
            <li className="flex items-start gap-2">
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-raised text-label text-fg-brand">
                1
              </span>
              <span className="flex flex-wrap items-center gap-1">
                Toque em <strong className="text-fg">Compartilhar</strong>
                <Icon name="share" />
                na barra do Safari.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-raised text-label text-fg-brand">
                2
              </span>
              <span>
                Escolha <strong className="text-fg">Adicionar à Tela de Início</strong> e confirme.
              </span>
            </li>
          </ol>
        </>
      ) : (
        <p className="text-body text-fg-muted">{instructions}</p>
      )}

      {msg ? (
        <p role="status" className="text-body text-fg-secondary">
          {msg}
        </p>
      ) : null}
    </section>
  );
}
