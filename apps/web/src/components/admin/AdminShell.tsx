"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { ADMIN_MODULES, findAdminModule, getAdminModule, sortAdminModules } from "@/lib/adminModules";
import { useSession } from "@/lib/useSession";
import { AdminLoading } from "./AdminCard";
import { Icon } from "@/components/icons/Icon";
import { focusRing } from "./ui";
import { ScreenTitle } from "@/components/ui/Card";

/** Trilha de etapa do dia: "← Admin / ETAPA n DE 4 · <etapa>" com o selo de status à direita. */
export type AdminStage = {
  /** Etapa atual da rodada (1 a 4). */
  step: number;
  /** Nome da etapa, ex.: "Sorteio". */
  label: string;
  /** Total de etapas; o padrão é 4. */
  total?: number;
  /** Selo de status na mesma linha (ex.: "Confirmado"). */
  badge?: ReactNode;
};

/**
 * Moldura de toda tela administrativa: verifica se a pessoa é admin do grupo ativo e mostra, nesta ordem,
 * a trilha (Admin › módulo ou etapa do dia), o título, a descrição e os chips de módulos gerados pelo registro.
 * A Central do admin passa `hideNav` (sem trilha e sem chips); as etapas do dia passam `stage`.
 * É só experiência de uso: cada chamada continua autorizada pela API.
 */
export function AdminShell({
  moduleId,
  title,
  description,
  actions,
  hideNav = false,
  stage,
  children,
}: {
  /** Id do módulo em ADMIN_MODULES; ausente = hub. */
  moduleId?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Central do admin: esconde a trilha e os chips de módulos. */
  hideNav?: boolean;
  /** Etapa do dia: substitui a trilha comum pela linha "← Admin / ETAPA n DE 4 · <etapa>" com selo. */
  stage?: AdminStage;
  children: ReactNode;
}) {
  const { loading, isAdmin, user } = useSession();
  const pathname = usePathname();
  // O moduleId é a fonte principal; a rota cobre páginas com id legado (ex.: /admin/mensalistas → mensalidades).
  const current = (moduleId ? getAdminModule(moduleId) : undefined) ?? findAdminModule(pathname);
  const currentId = current?.id ?? moduleId;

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
          {!hideNav ? stage ? <AdminStageTrail stage={stage} /> : <AdminTrail currentTitle={current?.title} /> : null}
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              {title ? <ScreenTitle title={title.toUpperCase()} /> : null}
              {description ? <p className="mt-1 max-w-2xl text-body text-fg-muted">{description}</p> : null}
            </div>
            {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
          </div>
          {/* Etapas do dia não têm chips no Stitch; a Central também não (hideNav). */}
          {!hideNav && !stage ? <AdminModuleNav currentId={currentId} /> : null}
        </header>
        {children}
      </div>
    </AppShell>
  );
}

/** Trilha comum: "Admin › <módulo>" (o Admin volta para a Central). */
function AdminTrail({ currentTitle }: { currentTitle?: string }) {
  return (
    <nav aria-label="Trilha">
      <ol className="flex flex-wrap items-center gap-1 text-caption text-fg-muted">
        <li>
          {currentTitle ? (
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
        {currentTitle ? (
          <>
            <li aria-hidden="true">›</li>
            <li aria-current="page" className="text-fg-secondary">
              {currentTitle}
            </li>
          </>
        ) : null}
      </ol>
    </nav>
  );
}

/** Trilha de etapa do dia, com o selo de status à direita (15, 16b). */
function AdminStageTrail({ stage }: { stage: AdminStage }) {
  return (
    <nav aria-label="Trilha" className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Link href="/admin" className={`inline-flex min-h-touch items-center gap-1 text-caption text-fg-muted hover:text-fg ${focusRing}`}>
          <Icon name="arrow_back" className="h-4 w-4" />
          Admin
        </Link>
        <span aria-hidden="true" className="text-caption text-fg-muted">
          /
        </span>
        <span className="text-overline uppercase text-fg-brand">
          ETAPA {stage.step} DE {stage.total ?? 4} · {stage.label.toUpperCase()}
        </span>
      </div>
      {stage.badge ? <div className="shrink-0">{stage.badge}</div> : null}
    </nav>
  );
}

/** Chips de módulos (sem ícone, quebram linha) gerados do registro; o ativo usa o dourado do Stitch. */
export function AdminModuleNav({ currentId }: { currentId?: string }) {
  const modules = sortAdminModules(ADMIN_MODULES);
  const chipClass = (active: boolean) =>
    `press inline-flex min-h-touch items-center rounded-full border px-3 text-label transition-colors duration-fast ease-standard ${
      active
        ? "border-action/40 bg-selected text-fg-brand"
        : "border-line-subtle bg-card text-fg-secondary hover:bg-raised hover:text-fg"
    } ${focusRing}`;
  return (
    <nav aria-label="Módulos do admin">
      <ul className="flex flex-wrap gap-2">
        <li>
          <Link href="/admin" aria-current={!currentId ? "page" : undefined} className={chipClass(!currentId)}>
            Central
          </Link>
        </li>
        {modules.map((m) => {
          const active = m.id === currentId;
          return (
            <li key={m.id}>
              <Link href={m.href} aria-current={active ? "page" : undefined} className={chipClass(active)}>
                {m.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
