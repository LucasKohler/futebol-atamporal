"use client";

import { useEffect, useId, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/ui";
import { hasInstallPrompt, onInstallPromptChange, promptInstall } from "@/lib/install";
import { dismissUntil, INSTALL_DISMISS_KEY, installBannerMode, isDismissed, type InstallMode } from "@/lib/notifications";
import { currentPlatform, isStandaloneDisplay } from "@/lib/push";

/**
 * Convite para instalar o app.
 * - `banner`: no topo das telas; dispensar esconde por 14 dias (preferência local, não é dado sensível).
 * - `card`: no Perfil; instruções por plataforma e botão de 1 toque quando o navegador permite.
 * Em modo standalone (app já instalado) some nas duas variantes.
 */
export function InstallAppBanner({ variant = "banner" }: { variant?: "banner" | "card" }) {
  const titleId = useId();
  const [mode, setMode] = useState<InstallMode | null>(null);
  const [standalone, setStandalone] = useState<boolean | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const compute = () => {
      const installed = isStandaloneDisplay();
      setStandalone(installed);
      if (installed) {
        setMode("hidden");
        return;
      }
      const dismissed = variant === "banner" && isDismissed(localStorage.getItem(INSTALL_DISMISS_KEY), Date.now());
      setMode(installBannerMode({ standalone: installed, hasPrompt: hasInstallPrompt(), platform: currentPlatform(), dismissed }));
    };
    compute();
    return onInstallPromptChange(compute);
  }, [variant]);

  if (standalone === null || standalone) return null;
  // O convite do topo só existe quando há algo a oferecer (1 toque ou guia do iPhone).
  if (variant === "banner" && (!mode || mode === "hidden")) return null;

  const platform = currentPlatform();
  const instructions = platform.isIos
    ? "No iPhone, abra este endereço no Safari e toque em Compartilhar, depois em Adicionar à Tela de Início."
    : platform.isAndroid
      ? "No Android, abra este endereço no Chrome e use o menu do navegador para instalar o app na tela inicial."
      : "Abra este endereço no Chrome (Android) ou no Safari (iPhone) para instalar o app na tela inicial.";

  const dismiss = () => {
    localStorage.setItem(INSTALL_DISMISS_KEY, String(dismissUntil(Date.now())));
    setMode("hidden");
  };

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon name="install_mobile" className="text-fg-brand" />
          <h2 id={titleId} className="text-subtitle text-fg">
            {variant === "card" ? "App no celular" : "Instale o Futebol Atemporal"}
          </h2>
        </div>
        {variant === "banner" ? (
          <button
            type="button"
            onClick={dismiss}
            className="press inline-flex min-h-touch min-w-touch items-center justify-center rounded-full text-fg-secondary transition-colors duration-fast ease-standard hover:bg-raised hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            aria-label="Dispensar convite de instalação por 14 dias"
          >
            <Icon name="close" />
          </button>
        ) : null}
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

      {variant === "banner" ? (
        <Button variant="ghost" className="self-start" onClick={dismiss}>
          Agora não
        </Button>
      ) : null}

      {msg ? (
        <p role="status" className="text-body text-fg-secondary">
          {msg}
        </p>
      ) : null}
    </section>
  );
}
