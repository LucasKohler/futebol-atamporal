"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ShellSlots } from "@/components/ShellSlots";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { PushCard } from "@/components/pwa/PushCard";
import { Button, EmptyState, SkeletonCard } from "@/components/ui";
import { api, type AppNotification, type MyNotifications } from "@/lib/api";
import { CATEGORY_SYMBOL, groupByPeriod, NOTIFICATIONS_CHANGED_EVENT, plainTitle, relativeTime } from "@/lib/notifications";
import { useSession } from "@/lib/useSession";

/** app-navigation: Central de avisos (tela 20). Subpágina: o cabeçalho do app e a barra inferior dão lugar ao voltar, ao título e à ação "Marcar lidas". */
export default function AvisosPage() {
  const router = useRouter();
  const { group } = useSession();
  const [data, setData] = useState<MyNotifications | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    if (!group) return;
    try {
      setData(await api.myNotifications(group.id, { limit: 30 }));
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Erro ao carregar avisos.");
    }
  }, [group]);

  useEffect(() => {
    load();
  }, [load]);

  /** Só repete a leitura dos avisos; marcar como lido continua sendo uma ação à parte. */
  async function retryLoad() {
    setRetrying(true);
    try {
      await load();
    } finally {
      setRetrying(false);
    }
  }

  const changed = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));

  async function readAll() {
    if (!group) return;
    setActionError(null);
    try {
      await api.readAllNotifications(group.id);
      const stamp = new Date().toISOString();
      setData((d) => (d ? { ...d, unreadCount: 0, items: d.items.map((x) => ({ ...x, readAt: x.readAt ?? stamp })) } : d));
      changed();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Erro ao marcar como lidos.");
    }
  }

  function open(n: AppNotification) {
    if (!n.readAt) {
      setData((d) => (d ? { ...d, unreadCount: Math.max(0, d.unreadCount - 1), items: d.items.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)) } : d));
      api.readNotification(n.id).then(changed, () => undefined);
    }
    router.push(n.actionUrl);
  }

  async function more() {
    if (!group || !data?.nextCursor) return;
    setLoadingMore(true);
    try {
      const d = await api.myNotifications(group.id, { before: data.nextCursor, limit: 30 });
      setData((prev) => (prev ? { ...prev, items: [...prev.items, ...d.items.filter((n) => !prev.items.some((p) => p.id === n.id))], nextCursor: d.nextCursor } : d));
    } finally {
      setLoadingMore(false);
    }
  }

  // `undefined` enquanto os avisos carregam: o card fica em skeleton e só resolve com o modo do servidor.
  const pushMode = data ? data.push.mode : loadError ? null : undefined;
  const unread = data?.unreadCount ?? 0;
  const unreadLabel = unread > 0 ? `${unread} ${unread === 1 ? "NÃO LIDO" : "NÃO LIDOS"}` : "Tudo lido";
  const now = Date.now();
  const groups = data ? groupByPeriod(data.items, now) : [];
  const hasRecent = groups.some((g) => g.label === "Últimas 24 horas");
  return (
    <>
      <ShellSlots
        title="AVISOS"
        backHref="/"
        right={
          <button
            type="button"
            onClick={readAll}
            disabled={unread === 0}
            className={`min-h-touch whitespace-nowrap rounded-full px-3 text-label text-fg-brand transition-colors duration-instant ease-standard hover:bg-raised disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
          >
            Marcar lidas
          </button>
        }
      />
      <div className="flex flex-col gap-4">
        <PushCard serverMode={pushMode} />

        {loadError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-danger/40 bg-danger-bg p-3 text-danger"
          >
            <p className="flex items-center gap-2 text-body">
              <Icon name="warning" />
              {loadError}
            </p>
            <Button variant="secondary" loading={retrying} onClick={retryLoad}>
              Tentar de novo
            </Button>
          </div>
        ) : null}
        {actionError ? (
          <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
            {actionError}
          </p>
        ) : null}

        {!data ? (
          loadError ? null : <SkeletonCard lines={4} label="Carregando avisos" />
        ) : data.items.length === 0 ? (
          <EmptyState icon="notifications" title="Nenhum aviso ainda">
            Você verá aqui a lista aberta, promoções da fila, sorteios e o fim da pelada.
          </EmptyState>
        ) : (
          <>
            {/* Fora de "Últimas 24 horas" (todos os avisos antigos), o contador ganha uma linha própria. */}
            {!hasRecent ? (
              <div className="flex items-center justify-end">
                <UnreadCounter label={unreadLabel} unread={unread} />
              </div>
            ) : null}
            {groups.map((g) => (
              <section key={g.label} aria-label={g.label} className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-caption text-fg-muted">{g.label}</h2>
                  {g.label === "Últimas 24 horas" ? <UnreadCounter label={unreadLabel} unread={unread} /> : null}
                </div>
                <ul className="flex flex-col gap-3">
                  {g.items.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => open(n)}
                        data-unread={!n.readAt || undefined}
                        className={`press flex w-full gap-3 rounded-card border bg-card p-4 text-left hover:bg-raised transition-colors duration-instant ease-standard ${
                          n.readAt ? "items-start border-line-subtle" : "items-center border-action/50"
                        } ${focusRing}`}
                      >
                        <span
                          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border ${
                            n.readAt ? "border-line-subtle bg-raised text-fg-muted" : "border-action/40 bg-selected text-fg-brand"
                          }`}
                        >
                          <Icon name={CATEGORY_SYMBOL[n.category] ?? "notifications"} size={20} />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className={`break-words text-body-strong ${n.readAt ? "text-fg-secondary" : "text-fg"}`}>{plainTitle(n.title)}</span>
                            <span className="shrink-0 text-caption text-fg-muted">{relativeTime(n.createdAt, now)}</span>
                          </span>
                          <span className={`block whitespace-pre-line break-words text-pretty text-body ${n.readAt ? "text-fg-muted" : "text-fg-secondary"}`}>
                            {n.body}
                          </span>
                        </span>
                        {n.readAt ? null : (
                          <span role="img" aria-label="Não lida" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-action" />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {data.nextCursor ? (
              <Button variant="secondary" onClick={more} loading={loadingMore} className="self-center">
                Ver mais antigos
              </Button>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}

/** Contador de não lidos na linha da seção (dourado quando há avisos por ler). */
function UnreadCounter({ label, unread }: { label: string; unread: number }) {
  return (
    <span aria-live="polite" className={`whitespace-nowrap text-overline uppercase ${unread > 0 ? "text-fg-brand" : "text-fg-muted"}`}>
      {label}
    </span>
  );
}
