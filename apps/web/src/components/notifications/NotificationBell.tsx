"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { api, apiReadKeys, peekCachedRead, type MyNotifications } from "@/lib/api";
import { BELL_POLL_MS, NOTIFICATIONS_CHANGED_EVENT } from "@/lib/notifications";
import { registerServiceWorker, syncPushOnStart } from "@/lib/push";
import { bellLabel } from "@/lib/shell";
import { useSession } from "@/lib/useSession";

/**
 * Sino do cabeçalho (app-navigation): leva à Central de avisos (/avisos) e mostra o contador de não lidos.
 * Atualiza a cada 60 s só com a aba visível, ao voltar o foco e quando a Central muda o estado de leitura.
 * Na primeira carga com sessão, renova a inscrição de push do aparelho (nunca pede permissão).
 */
export function NotificationBell({ groupId }: { groupId: string }) {
  const [unread, setUnread] = useState(() => peekCachedRead<MyNotifications>(apiReadKeys.notifications(groupId, { limit: 1 }))?.unreadCount ?? 0);
  const synced = useRef(false);
  const { user } = useSession(false);
  const sessionUserId = user?.id ?? null;

  const load = useCallback(async () => {
    const expectedUserId = sessionUserId; // capturado antes de qualquer espera
    try {
      // No cold load, a 1ª leitura limit=1 devolve o snapshot hidratado pelo bootstrap (sem GET);
      // os ciclos seguintes de polling/foco/evento sempre vão à rede.
      const d = await api.myNotifications(groupId, { limit: 1 });
      setUnread(d.unreadCount);
      if (!synced.current && expectedUserId) {
        synced.current = true;
        registerServiceWorker().then(() => syncPushOnStart(d.push.keyId, expectedUserId)).catch(() => undefined);
      }
    } catch {
      // Contador é auxiliar: falha silenciosa, tenta de novo no próximo ciclo.
    }
  }, [groupId, sessionUserId]);

  useEffect(() => {
    load();
    const tick = () => {
      if (document.visibilityState === "visible") load();
    };
    const t = window.setInterval(tick, BELL_POLL_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, load);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, load);
    };
  }, [load]);

  return (
    <Link href="/avisos" aria-label={bellLabel(unread)} className={`relative grid h-11 w-11 place-items-center rounded-full border border-line-subtle bg-card text-fg hover:bg-raised ${focusRing}`}>
      <Icon name="notifications" size={24} />
      {unread > 0 ? (
        <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-action-danger px-1 text-center text-label leading-5 text-fg-on-color">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
