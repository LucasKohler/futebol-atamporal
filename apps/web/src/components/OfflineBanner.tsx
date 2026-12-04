"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons/Icon";

/** ui-motion (estados do sistema): faixa fixa no topo enquanto o aparelho está sem conexão. */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(typeof navigator !== "undefined" && navigator.onLine === false);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (!offline) return null;
  return (
    <div role="status" className="fa-offline-in fixed inset-x-0 top-0 z-[70] flex items-center justify-center gap-2 bg-raised px-4 py-2 pt-[calc(env(safe-area-inset-top)+8px)] text-body-strong text-fg shadow-elevation-bar-top">
      <Icon name="wifi_off" />
      Sem conexão. Mostrando os últimos dados.
    </div>
  );
}
