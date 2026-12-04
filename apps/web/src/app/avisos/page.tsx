"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { PushToggle } from "@/components/notifications/PushToggle";
import { Button, EmptyState, Overline, ScreenTitle, SkeletonCard } from "@/components/ui";
import { api, type AppNotification, type MyNotifications } from "@/lib/api";
import { CATEGORY_SYMBOL, groupByPeriod, NOTIFICATIONS_CHANGED_EVENT, plainTitle, relativeTime } from "@/lib/notifications";
import { useSession } from "@/lib/useSession";

/** app-navigation: Central de avisos (tela 20). */
export default function AvisosPage() {
  const router = useRouter();
  const { group } = useSession();
  const [data, setData] = useState<MyNotifications | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    if (!group) return;
    try {
      setData(await api.myNotifications(group.id, { limit: 30 }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao carregar avisos.");
    }
  }, [group]);

  useEffect(() => {
    load();
  }, [load]);

  const changed = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));

  async function readAll() {
    if (!group) return;
    try {
      await api.readAllNotifications(group.id);
      const stamp = new Date().toISOString();
      setData((d) => (d ? { ...d, unreadCount: 0, items: d.items.map((x) => ({ ...x, readAt: x.readAt ?? stamp })) } : d));
      changed();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao marcar como lidos.");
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

  const unread = data?.unreadCount ?? 0;
  const now = Date.now();
  return (
    <AppShell>
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={() => router.back()} aria-label="Voltar" className={`grid h-11 w-11 place-items-center rounded-full text-fg hover:bg-raised ${focusRing}`}>
            <Icon name="arrow_back" />
          </button>
          <div className="flex-1">
            <ScreenTitle title="AVISOS" />
          </div>
          <Button variant="ghost" onClick={readAll} disabled={unread === 0}>
            Marcar lidas
          </Button>
        </div>

        <PushToggle serverMode={data?.push.mode ?? null} />

        {error ? (
          <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
            {error}
          </p>
        ) : null}

        {!data ? (
          <SkeletonCard lines={4} label="Carregando avisos" />
        ) : data.items.length === 0 ? (
          <EmptyState icon="notifications" title="Nenhum aviso ainda">
            Você verá aqui a lista aberta, promoções da fila, sorteios e o fim da pelada.
          </EmptyState>
        ) : (
          <>
            <Overline brand>{unread > 0 ? `${unread} ${unread === 1 ? "não lido" : "não lidos"}` : "Tudo lido"}</Overline>
            {groupByPeriod(data.items, now).map((g) => (
              <section key={g.label} aria-label={g.label} className="flex flex-col gap-2">
                <h2 className="text-label uppercase text-fg-muted">{g.label}</h2>
                <ul className="flex flex-col gap-2">
                  {g.items.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => open(n)}
                        data-unread={!n.readAt || undefined}
                        className={`press flex w-full items-start gap-3 rounded-card border p-4 text-left transition-colors duration-instant ease-standard ${
                          n.readAt ? "border-line-subtle bg-card" : "border-action/50 bg-selected"
                        } ${focusRing}`}
                      >
                        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${n.readAt ? "bg-raised text-fg-muted" : "bg-action text-fg-on-brand"}`}>
                          <Icon name={CATEGORY_SYMBOL[n.category] ?? "notifications"} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start justify-between gap-2">
                            <span className={`break-words text-body-strong ${n.readAt ? "text-fg-secondary" : "text-fg"}`}>{plainTitle(n.title)}</span>
                            <span className="shrink-0 text-caption text-fg-muted">{relativeTime(n.createdAt, now)}</span>
                          </span>
                          <span className="mt-0.5 block whitespace-pre-line break-words text-body text-fg-muted">{n.body}</span>
                          {!n.readAt ? <span className="sr-only">(não lido)</span> : null}
                        </span>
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
    </AppShell>
  );
}
