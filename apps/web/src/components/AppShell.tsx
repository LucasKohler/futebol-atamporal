"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { Icon, type IconName } from "@/components/icons/Icon";
import { InstallAppBanner } from "@/components/pwa/InstallAppBanner";
import { isNavActive } from "@/lib/adminModules";
import { api } from "@/lib/api";
import { takeNotificationParam } from "@/lib/notifications";
import { useSession } from "@/lib/useSession";
import { useScrollEdges } from "./useScrollEdges";

const links: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Início", icon: "home" },
  { href: "/partida", label: "Partida", icon: "sports_soccer" },
  { href: "/rankings", label: "Rankings", icon: "leaderboard" },
  { href: "/perfil", label: "Perfil", icon: "person" },
];

export function AppShell({
  children,
  brand = "Futebol Atemporal",
}: {
  children: React.ReactNode;
  brand?: string;
  /** @deprecated nav unificada — mantido só por compat */
  isAdmin?: boolean;
}) {
  const pathname = usePathname();
  // A barra inferior é a mesma para todos (decisão de design); o admin chega à Central pela Home e por "Gerenciar rodada".
  const { user, group } = useSession(false);
  const navLinks = links;
  const edges = useScrollEdges();

  // Aberto pelo toque num push: ?n={id} marca o aviso como lido e sai da URL (contrato D7).
  useEffect(() => {
    if (!user) return;
    const { id, cleanUrl } = takeNotificationParam(window.location.href);
    if (!id) return;
    window.history.replaceState(null, "", cleanUrl);
    api.readNotification(id).catch(() => undefined);
  }, [user, pathname]);

  return (
    <div className="min-h-dvh bg-background text-on-background">
      <header className="sticky top-0 z-30 border-b border-outline-variant bg-background">
        <div className="mx-auto flex max-w-container items-center justify-between px-page-mobile py-2 md:px-page-desktop">
          <div className="flex items-center gap-2 text-primary">
            <Icon name="sports_soccer" size={22} />
            <span className="text-headline-md font-semibold">{brand}</span>
          </div>
          {user && group ? <NotificationBell groupId={group.id} /> : null}
        </div>
      </header>

      {/* A navegação inferior é fixa em todas as larguras: a folga evita que ela cubra o último botão da página. */}
      <main className="mx-auto max-w-container px-page-mobile pb-28 pt-lg md:px-page-desktop">
        {user && pathname !== "/perfil" ? <InstallAppBanner /> : null}
        {children}
      </main>

      <nav
        // elevation-bar só quando há conteúdo rolando por baixo (regra 27/11).
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-outline-variant bg-surface-container-lowest transition-shadow duration-base ease-standard ${edges.contentBelow ? "shadow-elevation-bar" : ""}`}
        aria-label="Principal"
      >
        <ul className="mx-auto flex max-w-lg items-stretch justify-around px-2 py-2">
          {navLinks.map((link) => {
            const active = isNavActive(pathname, link.href);
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-11 min-w-[3.75rem] flex-col items-center gap-1 rounded-full px-2 py-2 text-label-sm uppercase focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch-green-container sm:min-w-[4.5rem] sm:px-3 ${
                    active ? "bg-pitch-green-container text-on-primary" : "text-on-surface-variant"
                  }`}
                >
                  <Icon name={link.icon} size={22} />
                  <span>{link.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
