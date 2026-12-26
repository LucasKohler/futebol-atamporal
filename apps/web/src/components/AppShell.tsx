"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { Icon } from "@/components/icons/Icon";
import { focusRing } from "@/components/admin/ui";
import { OfflineBanner } from "@/components/OfflineBanner";
import { ToastProvider } from "@/components/ui/Toast";
import { bottomNavIndex, initials, NAV_ITEMS } from "@/lib/shell";
import { api } from "@/lib/api";
import { takeNotificationParam } from "@/lib/notifications";
import { useSession } from "@/lib/useSession";
import { useScrollEdges } from "./useScrollEdges";

type AppShellProps = {
  children: React.ReactNode;
  /**
   * `subpage` troca a moldura do app pelo cabeçalho de subpágina (voltar, título e slot à direita)
   * e esconde a barra inferior. Central de avisos, Aberturas e Reordenar fila usam esse modo.
   */
  variant?: "app" | "subpage";
  /** Título da subpágina em fonte display (obrigatório no modo `subpage`). */
  title?: string;
  /** Slot à direita do título da subpágina (selo, ação). */
  right?: React.ReactNode;
  /** Rota pai usada pelo voltar quando não há histórico do app (link direto ou push). */
  backHref?: string;
  /** @deprecated o logotipo é fixo ("FUTEBOL ATEMPORAL"). */
  brand?: string;
  /** @deprecated nav unificada — mantido só por compat */
  isAdmin?: boolean;
};

/**
 * Marca que a pessoa já navegou dentro do app. Fica em memória e também na aba (sessionStorage).
 * Num carregamento novo da página, a marca da aba só vale se for recarga/voltar do navegador ou se a
 * página anterior era do próprio app; quem chega por link externo, push ou favorito começa sem marca,
 * e o voltar da subpágina cai na rota pai em vez de sair do app.
 */
const INTERNAL_NAV_KEY = "fa:internal-nav";
let internalNavigation: boolean | null = null;

function markFromPageLoad(): boolean {
  let fromApp = false;
  try {
    if (window.sessionStorage.getItem(INTERNAL_NAV_KEY) === "1") {
      const entry = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
      // Recarga e voltar do navegador mantêm o histórico do app; navegação nova só vale vindo do próprio app.
      fromApp =
        entry?.type === "reload" ||
        entry?.type === "back_forward" ||
        (Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin);
    }
  } catch {
    // sessionStorage indisponível ou referrer inválido: trata como chegada de fora do app.
    fromApp = false;
  }
  if (!fromApp) {
    // Carga que não veio do app: apaga a marca antiga da aba para uma recarga posterior não ressuscitá-la.
    try {
      window.sessionStorage.removeItem(INTERNAL_NAV_KEY);
    } catch {
      // sessionStorage indisponível (modo privado): nada a limpar.
    }
  }
  return fromApp;
}

function hasInternalNavigation(): boolean {
  if (internalNavigation === null) internalNavigation = markFromPageLoad();
  return internalNavigation;
}

/** Só para testes: simula um carregamento novo da página. */
export function resetInternalNavigation() {
  internalNavigation = null;
}

/**
 * app-navigation: a mesma moldura serve jogador e admin. No modo padrão, cabeçalho (avatar com
 * anel dourado, logotipo logo depois e sino à direita) e barra inferior de 4 itens com a cápsula
 * dourada. No modo `subpage`, só o cabeçalho de voltar/título/ação — sem barra inferior.
 */
export function AppShell({
  children,
  variant = "app",
  title,
  right,
  backHref = "/",
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, group } = useSession(false);
  const edges = useScrollEdges();
  const active = bottomNavIndex(pathname);
  const isSubpage = variant === "subpage";

  // Decide a origem uma vez por carga: chegada de fora do app apaga a marca antiga da aba
  // (dentro de markFromPageLoad), então uma recarga depois não ressuscita o histórico antigo.
  useEffect(() => {
    hasInternalNavigation();
  }, []);

  // Aberto pelo toque num push: ?n={id} marca o aviso como lido e sai da URL (contrato D7).
  // Fica no topo para valer nos dois modos, sem duplicar a lógica.
  useEffect(() => {
    if (!user) return;
    const { id, cleanUrl } = takeNotificationParam(window.location.href);
    if (!id) return;
    window.history.replaceState(null, "", cleanUrl);
    api.readNotification(id).catch(() => undefined);
  }, [user, pathname]);

  // Navegação interna do app: uma moldura padrão montada marca a sessão. A subpágina não marca,
  // então quem chega nela direto (link externo, push, favorito) ainda não tem para onde voltar dentro do app.
  useEffect(() => {
    if (isSubpage) return;
    internalNavigation = true;
    try {
      window.sessionStorage.setItem(INTERNAL_NAV_KEY, "1");
    } catch {
      // sessionStorage indisponível (modo privado): vale só a marca em memória.
    }
  }, [isSubpage, pathname]);

  /**
   * Voltar da subpágina: só usa `router.back()` quando houve navegação interna no app antes dela.
   * Num link direto ou push a entrada anterior do histórico é de fora do app, então cai na rota pai.
   */
  function goBack() {
    if (hasInternalNavigation() && window.history.length > 1) router.back();
    else router.replace(backHref);
  }

  return (
    <ToastProvider>
      <div className="min-h-dvh bg-page text-fg">
        <OfflineBanner />
        {/*
          A moldura padrão fica montada mesmo na subpágina: `hidden` tira a moldura do layout, do
          foco e da árvore acessível sem desmontar o sino, então a contagem sobrevive à ida e volta
          de Avisos/Aberturas/Fila. O `key` por sessão/grupo troca a identidade quando a sessão muda.
        */}
        <header
          hidden={isSubpage}
          className={`sticky top-0 z-30 border-b border-line-subtle bg-page/85 pt-[env(safe-area-inset-top)] backdrop-blur-[20px] transition-shadow duration-base ease-standard ${edges.scrolled ? "shadow-elevation-bar-top" : ""}`}
        >
          <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-page-mobile py-3">
            {/* Marca à esquerda: avatar e logotipo juntos; o sino ocupa a ponta direita. */}
            <div className="flex min-w-0 items-center gap-3" data-shell-brand>
              {user ? (
                <Link
                  href="/perfil"
                  aria-label={`Perfil de ${user.displayName}`}
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-fg-brand bg-card font-display text-label italic text-fg-brand ${focusRing}`}
                >
                  {initials(user.displayName)}
                </Link>
              ) : (
                <span className="h-10 w-10 shrink-0" aria-hidden="true" />
              )}
              <Link
                href="/"
                className={`truncate font-display text-display-brand uppercase italic text-fg max-[359px]:text-subtitle ${focusRing}`}
              >
                Futebol <span className="text-fg-brand">Atemporal</span>
              </Link>
            </div>
            {user && group ? (
              <NotificationBell key={`${user.id}:${group.id}`} groupId={group.id} />
            ) : (
              <span className="h-10 w-10" aria-hidden="true" />
            )}
          </div>
        </header>

        {isSubpage ? (
          <header
            className={`sticky top-0 z-30 border-b border-line-subtle bg-page/85 pt-[env(safe-area-inset-top)] backdrop-blur-[20px] transition-shadow duration-base ease-standard ${edges.scrolled ? "shadow-elevation-bar-top" : ""}`}
          >
            <div className="mx-auto flex max-w-lg items-center justify-between gap-2 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  onClick={goBack}
                  aria-label="Voltar"
                  className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line-subtle bg-card text-fg transition-colors duration-instant ease-standard hover:bg-raised ${focusRing}`}
                >
                  <Icon name="arrow_back" size={20} />
                </button>
                <h1 className="truncate font-display text-display-card uppercase italic text-fg">
                  {title}
                </h1>
              </div>
              {right ? <div className="flex shrink-0 items-center">{right}</div> : null}
            </div>
          </header>
        ) : null}

        <main className={`mx-auto max-w-lg px-page-mobile pt-md ${isSubpage ? "pb-6" : "pb-32"}`}>
          {children}
        </main>

        <nav
          hidden={isSubpage}
          className={`fixed inset-x-0 bottom-0 z-30 border-t border-line-subtle bg-page/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-[24px] ${edges.contentBelow ? "shadow-elevation-bar" : ""}`}
          aria-label="Principal"
        >
          <ul className="relative mx-auto grid max-w-lg grid-cols-4 px-2 py-2">
            {/* Cápsula dourada: desliza até o item ativo (fade com menos movimento). */}
            <span
              aria-hidden="true"
              data-nav-capsule
              className="fa-nav-capsule pointer-events-none absolute left-2 top-2 flex h-8 w-[calc((100%-1rem)/4)] justify-center"
              style={{ transform: `translateX(${active * 100}%)` }}
            >
              <span className="h-8 w-14 rounded-full bg-action shadow-glow-active" />
            </span>
            {NAV_ITEMS.map((link, i) => {
              const on = i === active;
              return (
                <li key={link.href} className="relative">
                  <Link
                    href={link.href}
                    aria-current={on ? "page" : undefined}
                    className={`flex min-h-touch flex-col items-center gap-1 rounded-control px-1 text-overline uppercase transition-colors duration-base ease-standard ${focusRing} ${on ? "text-fg-brand" : "text-fg-muted hover:text-fg"}`}
                  >
                    <span className={`grid h-8 place-items-center ${on ? "text-fg-on-brand" : ""}`}>
                      <Icon name={link.icon} filled={on} size={22} />
                    </span>
                    <span>{link.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </ToastProvider>
  );
}
