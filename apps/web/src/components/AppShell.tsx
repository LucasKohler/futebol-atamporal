"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { Icon } from "@/components/icons/Icon";
import { InstallAppBanner } from "@/components/pwa/InstallAppBanner";
import { focusRing } from "@/components/admin/ui";
import { OfflineBanner } from "@/components/OfflineBanner";
import { ToastProvider } from "@/components/ui/Toast";
import { bottomNavIndex, initials, NAV_ITEMS } from "@/lib/shell";
import { api } from "@/lib/api";
import { takeNotificationParam } from "@/lib/notifications";
import { useSession } from "@/lib/useSession";
import { useScrollEdges } from "./useScrollEdges";

/**
 * app-navigation: cabeçalho (avatar com anel dourado, logotipo, sino) e barra inferior de 4 itens com a cápsula
 * dourada que desliza entre as abas. A mesma moldura serve jogador e admin.
 */
export function AppShell({
  children,
}: {
  children: React.ReactNode;
  /** @deprecated o logotipo é fixo ("FUTEBOL ATEMPORAL"). */
  brand?: string;
  /** @deprecated nav unificada — mantido só por compat */
  isAdmin?: boolean;
}) {
  const pathname = usePathname();
  const { user, group } = useSession(false);
  const edges = useScrollEdges();
  const active = bottomNavIndex(pathname);

  // Aberto pelo toque num push: ?n={id} marca o aviso como lido e sai da URL (contrato D7).
  useEffect(() => {
    if (!user) return;
    const { id, cleanUrl } = takeNotificationParam(window.location.href);
    if (!id) return;
    window.history.replaceState(null, "", cleanUrl);
    api.readNotification(id).catch(() => undefined);
  }, [user, pathname]);

  return (
    <ToastProvider>
      <div className="min-h-dvh bg-page text-fg">
        <OfflineBanner />
        <header
          className={`sticky top-0 z-30 border-b border-line-subtle bg-page/85 pt-[env(safe-area-inset-top)] backdrop-blur-[20px] transition-shadow duration-base ease-standard ${edges.scrolled ? "shadow-elevation-bar-top" : ""}`}
        >
          <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-page-mobile py-3">
            {user ? (
              <Link
                href="/perfil"
                aria-label={`Perfil de ${user.displayName}`}
                className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-fg-brand bg-card font-display text-label italic text-fg-brand ${focusRing}`}
              >
                {initials(user.displayName)}
              </Link>
            ) : (
              <span className="h-10 w-10" aria-hidden="true" />
            )}
            <Link href="/" className={`font-display text-display-brand uppercase italic text-fg ${focusRing}`}>
              Futebol <span className="text-fg-brand">Atemporal</span>
            </Link>
            {user && group ? <NotificationBell groupId={group.id} /> : <span className="h-10 w-10" aria-hidden="true" />}
          </div>
        </header>

        {/* A navegação inferior é fixa: a folga evita que ela cubra o último botão da página. */}
        <main className="mx-auto max-w-lg px-page-mobile pb-32 pt-md">
          {user && pathname !== "/perfil" ? <InstallAppBanner /> : null}
          {children}
        </main>

        <nav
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
