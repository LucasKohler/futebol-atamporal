"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Button, StatusBadge, type StatusTone } from "@/components/ui";
import { pushState, revocationMessage, type PushState } from "@/lib/notifications";
import { useSession } from "@/lib/useSession";
import {
  canCoordinatePush,
  currentPermission,
  currentPlatform,
  disablePush,
  enablePush,
  getSubscription,
  isServerRevoked,
  isStandaloneDisplay,
  pushCapabilities,
} from "@/lib/push";

const HELP: Record<PushState, string> = {
  unsupported: "Este navegador não recebe notificações push. Os avisos continuam aparecendo no sininho do app.",
  "ios-needs-install":
    "No iPhone, os avisos no celular só funcionam com o app instalado na Tela de Início (iOS 16.4 ou mais novo). Instale e abra pelo ícone para ativar.",
  "server-disabled": "O envio de push está desligado no servidor agora. Os avisos continuam no sininho do app.",
  denied:
    "As notificações estão bloqueadas neste navegador. Para liberar, abra as configurações do app ou do navegador (cadeado ao lado do endereço), toque em Notificações e escolha Permitir; depois volte aqui.",
  "needs-update":
    "Este navegador é antigo demais para ativar os avisos no celular com segurança. Atualize o navegador (no iPhone, iOS 16.4 ou mais novo) para ativar. Os avisos continuam no sininho do app.",
  off: "Ative as notificações para receber o aviso assim que a lista abrir ou os times forem sorteados.",
  on: "Avisos ativados neste aparelho.",
};

/** Ícone e tom do selo para cada estado do push (o texto do selo é sempre Ativado/Desativado). */
function statusVisual(state: PushState): { icon: IconName; iconClass: string; tone: StatusTone } {
  if (state === "on") return { icon: "notifications_active", iconClass: "text-success", tone: "success" };
  if (state === "denied" || state === "ios-needs-install" || state === "needs-update") {
    return { icon: "notifications_off", iconClass: "text-warning", tone: "warning" };
  }
  if (state === "unsupported" || state === "server-disabled") {
    return { icon: "notifications_off", iconClass: "text-fg-muted", tone: "info" };
  }
  return { icon: "notifications_off", iconClass: "text-warning", tone: "info" };
}

/** Liga/desliga o push deste aparelho. A permissão só é pedida no toque em "Ativar notificações". */
export function PushToggle({ serverMode, onChange }: { serverMode: string | null; onChange?: () => void }) {
  // Usuário da sessão no momento do toque: a ativação fica vinculada a ele (troca de conta no meio = descarta).
  const { user } = useSession(false);
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgIsError, setMsgIsError] = useState(false);
  // Falha ao ler o service worker/inscrição: o estado real é desconhecido (nunca mostrar "Desativado").
  const [readFailed, setReadFailed] = useState(false);

  const refresh = useCallback(async () => {
    let sub: PushSubscription | null;
    try {
      sub = await getSubscription();
    } catch {
      setReadFailed(true);
      setState((s) => s ?? "on");
      return;
    }
    setReadFailed(false);
    const serverRevoked = !!sub && (await isServerRevoked(sub.endpoint));
    setState(
      pushState({
        ...pushCapabilities(),
        platform: currentPlatform(),
        standalone: isStandaloneDisplay(),
        permission: currentPermission(),
        serverMode,
        subscribed: !!sub,
        // "Ativar" com inscrição local restante só se a remoção no servidor foi confirmada; resultado
        // incerto ou falho mantém "Desativar" para tentar de novo.
        serverRevoked,
        hasLocks: canCoordinatePush(),
      }),
    );
  }, [serverMode]);

  useEffect(() => {
    refresh().catch(() => setState("unsupported"));
  }, [refresh]);

  async function enable() {
    setBusy(true);
    setMsg(null);
    setMsgIsError(false);
    const r = await enablePush(user?.id); // primeira chamada do toque: pede a permissão antes de qualquer espera
    if (!r.ok) {
      setMsg(
        r.reason === "denied"
          ? "Permissão negada. Veja abaixo como reativar."
          : r.reason === "dismissed"
            ? "Você fechou o pedido de permissão. Toque em Ativar de novo quando quiser."
            : r.reason === "storage"
              ? "Não foi possível ativar: o armazenamento do navegador está indisponível. Libere espaço ou saia do modo privado e tente de novo."
              : r.reason === "cancelled"
                ? "Os avisos foram desligados enquanto você ativava. Toque em Ativar de novo se quiser recebê-los."
                : r.reason === "needs-update"
                  ? "Não é possível ativar neste navegador. Atualize-o para receber os avisos no celular."
                  : (r.message ?? "Não foi possível ativar neste aparelho."),
      );
    } else setMsg("Pronto! Este aparelho vai receber os avisos.");
    await refresh();
    setBusy(false);
    onChange?.();
  }

  async function disable() {
    setBusy(true);
    setMsg(null);
    setMsgIsError(false);
    const r = await disablePush(user?.id); // conta do toque: o DELETE só vale para ela
    // Só anuncia sucesso com a revogação confirmada; a falha mantém o estado real ("Ativado").
    setMsgIsError(r.status === "failed");
    setMsg(revocationMessage(r, "toggle"));
    await refresh().catch(() => undefined);
    setBusy(false);
    onChange?.();
  }

  if (!state) return null;

  if (readFailed) {
    return (
      <section aria-label="Avisos no celular" className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4">
        <PushHeader icon="notifications_off" iconClass="text-warning" badge={<StatusBadge tone="warning" className="border border-line-subtle">Não verificado</StatusBadge>} />
        <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
          Não foi possível verificar os avisos deste aparelho. Eles podem continuar ativos.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => refresh().catch(() => undefined)}>
            Verificar de novo
          </Button>
          <Button variant="secondary" disabled={busy} onClick={disable}>
            {busy ? "Desativando…" : "Desativar neste aparelho"}
          </Button>
        </div>
        {msg ? (
          <p role={msgIsError ? "alert" : "status"} className={msgIsError ? "text-body text-danger" : "text-body text-fg-secondary"}>
            {msg}
          </p>
        ) : null}
      </section>
    );
  }

  const visual = statusVisual(state);
  return (
    <section aria-label="Avisos no celular" className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4">
      <PushHeader
        icon={visual.icon}
        iconClass={visual.iconClass}
        badge={
          <StatusBadge tone={visual.tone} className="border border-line-subtle">
            {state === "on" ? "Ativado" : "Desativado"}
          </StatusBadge>
        }
      />
      <p className="text-pretty text-body text-fg-muted">{HELP[state]}</p>

      {state === "off" ? (
        <Button fullWidth icon="notifications_active" disabled={busy} onClick={enable}>
          {busy ? "Ativando…" : "Ativar notificações"}
        </Button>
      ) : null}
      {state === "on" ? (
        <Button variant="secondary" fullWidth icon="check_circle" disabled={busy} onClick={disable}>
          {busy ? "Desativando…" : "Desativar neste aparelho"}
        </Button>
      ) : null}
      {state === "denied" || state === "ios-needs-install" ? (
        <Button variant="secondary" className="self-start" disabled={busy} onClick={() => refresh().catch(() => undefined)}>
          Verificar de novo
        </Button>
      ) : null}

      {msg ? (
        <p
          role={msgIsError ? "alert" : "status"}
          className={msgIsError ? "rounded-control bg-danger-bg p-3 text-body text-danger" : "text-body text-fg-secondary"}
        >
          {msg}
        </p>
      ) : null}
    </section>
  );
}

/** Cabeçalho do card: ícone do estado, "Avisos no celular" e o selo à direita (tela 20). */
function PushHeader({ icon, iconClass, badge }: { icon: IconName; iconClass: string; badge: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Icon name={icon} className={iconClass} />
        <h2 className="truncate text-subtitle text-fg">Avisos no celular</h2>
      </div>
      <span className="shrink-0">{badge}</span>
    </div>
  );
}
