"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { ADMIN_MODULES, getAdminModule, sortAdminModules } from "@/lib/adminModules";
import { useSession } from "@/lib/useSession";
import { AdminLoading } from "./AdminCard";
import { Icon } from "@/components/icons/Icon";
import { focusRing } from "./ui";
import { ScreenTitle } from "@/components/ui/Card";

/**
 * Moldura de toda tela administrativa: verifica se a pessoa é admin do grupo ativo, mostra trilha
 * (Admin › módulo), título, ações e o menu de módulos gerado pelo registro.
 * É só experiência de uso: cada chamada continua autorizada pela API.
 */
export function AdminShell({
  moduleId,
  title,
  description,
  actions,
  children,
}: {
  /** Id do módulo em ADMIN_MODULES; ausente = hub. */
  moduleId?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { loading, isAdmin, user } = useSession();
  const current = moduleId ? getAdminModule(moduleId) : undefined;

  if (loading || !user) {
    return (
      <AppShell>
        <AdminLoading />
      </AppShell>
    );
  }

  if (!isAdmin) {
    return (
      <AppShell>
        <div role="alert" className="rounded-card border border-line-subtle bg-card p-4">
          <h1 className="text-title text-fg">Área restrita</h1>
          <p className="mt-1 text-body text-fg-secondary">Só administradores do grupo acessam o painel de admin.</p>
          <Link href="/" className={`mt-md inline-flex min-h-touch items-center text-button text-fg-brand underline ${focusRing}`}>
            Voltar ao início
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="flex flex-col gap-lg">
        <header className="flex flex-col gap-sm">
          <nav aria-label="Trilha">
            <ol className="flex items-center gap-1 text-label text-fg-muted">
              <li>
                {current ? (
                  <Link href="/admin" className={`inline-flex min-h-touch items-center gap-1 text-fg-brand ${focusRing}`}>
                    <Icon name="verified_user" className="h-4 w-4" />
                    Admin
                  </Link>
                ) : (
                  <span aria-current="page" className="inline-flex min-h-touch items-center gap-1 text-fg-brand">
                    <Icon name="verified_user" className="h-4 w-4" />
                    Admin
                  </span>
                )}
              </li>
              {current ? (
                <>
                  <li aria-hidden="true">›</li>
                  <li aria-current="page" className="text-fg-secondary">{current.title}</li>
                </>
              ) : null}
            </ol>
          </nav>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-0">
              {title ? <ScreenTitle title={title.toUpperCase()} /> : null}
              {description ? <p className="mt-1 max-w-2xl text-body text-fg-secondary">{description}</p> : null}
            </div>
            {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
          </div>
          <AdminModuleNav currentId={moduleId} />
        </header>
        {children}
      </div>
    </AppShell>
  );
}

/** Menu horizontal de módulos (rolável no celular), gerado do registro. */
export function AdminModuleNav({ currentId }: { currentId?: string }) {
  const modules = sortAdminModules(ADMIN_MODULES);
  return (
    <nav aria-label="Módulos do admin" className="-mx-1 overflow-x-auto px-1 pb-1">
      <ul className="flex gap-2">
        <li>
          <Link
            href="/admin"
            aria-current={!currentId ? "page" : undefined}
            className={`press inline-flex min-h-touch shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-label transition-colors duration-fast ease-standard ${
              !currentId ? "border-action bg-action text-fg-on-brand shadow-glow-active" : "border-line-control text-fg-secondary hover:text-fg"
            } ${focusRing}`}
          >
            <Icon name="verified_user" className="h-4 w-4" />
            Central
          </Link>
        </li>
        {modules.map((m) => {
          const active = m.id === currentId;
          return (
            <li key={m.id}>
              <Link
                href={m.href}
                aria-current={active ? "page" : undefined}
                className={`press inline-flex min-h-touch shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-label transition-colors duration-fast ease-standard ${
                  active ? "border-action bg-action text-fg-on-brand shadow-glow-active" : "border-line-control text-fg-secondary hover:text-fg"
                } ${focusRing}`}
              >
                <Icon name={m.icon} className="h-4 w-4" />
                {m.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
