"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Button, ButtonPair, Skeleton, StatusBadge, type StatusTone } from "@/components/ui";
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

/** Altura fixa do selo: o mesmo valor do skeleton, para o card não crescer 2 px ao resolver. */
const BADGE_CLASS = "h-6 border border-line-subtle";

/**
 * Ajuda essencial em no máximo duas linhas a 375 px. Os textos são curtos de propósito: o corpo do
 * card tem orçamento fixo de 40 px nos estados com ação, então nada cresce quando o estado resolve.
 */
const HELP: Record<PushState, string> = {
  unsupported: "Este navegador não recebe notificações push. Os avisos continuam no sininho do app.",
  "ios-needs-install": "No iPhone, instale o app na Tela de Início (iOS 16.4+).",
  "server-disabled": "Desligado no servidor",
  denied: "Bloqueadas. Abra as configurações do app ou do navegador e permita.",
  "needs-update": "Navegador antigo para avisos. Atualize (no iPhone, iOS 16.4+).",
  off: "Ative para receber o aviso quando a lista abrir ou o sorteio sair.",
  on: "Você recebe avisos de lista, Pix e sorteio neste aparelho.",
};

type CardState = "loading" | "off" | "on" | "unavailable";

/** Ícone e tom do selo para cada estado. */
function statusVisual(state: PushState): { icon: IconName; iconClass: string; tone: StatusTone } {
  if (state === "on") return { icon: "notifications_active", iconClass: "text-success", tone: "success" };
  if (state === "denied" || state === "ios-needs-install" || state === "needs-update") {
    return { icon: "notifications_off", iconClass: "text-warning", tone: "warning" };
  }
  if (state === "unsupported") {
    return { icon: "notifications_off", iconClass: "text-fg-muted", tone: "info" };
  }
  return { icon: "notifications_off", iconClass: "text-warning", tone: "info" };
}

/**
 * Card "Avisos no celular" (protótipo D): loading, off, on e unavailable.
 * - `serverMode` `undefined` = a API ainda não respondeu se o push está ligado; o card fica em skeleton
 *   desde o primeiro frame (altura fixa) em vez de piscar "Desativado".
 * - `"Disabled"` (ou 503 `push_not_configured` mapeado pela tela) = `unavailable`: "Desligado no servidor",
 *   sem ação.
 * - O selo fica numa linha abaixo do título para o título caber inteiro em 375 px.
 */
export function PushCard({ serverMode, onChange }: { serverMode: string | null | undefined; onChange?: () => void }) {
  // Usuário da sessão no momento do toque: a ativação fica vinculada a ele (troca de conta no meio = descarta).
  const { user } = useSession(false);
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgIsError, setMsgIsError] = useState(false);
  // Falha ao ler o service worker/inscrição: o estado real é desconhecido (nunca mostrar "Desativado" como certo).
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
        serverMode: serverMode ?? null,
        subscribed: !!sub,
        // "Ativar" com inscrição local restante só se a remoção no servidor foi confirmada; resultado
        // incerto ou falho mantém "Desativar" para tentar de novo.
        serverRevoked,
        hasLocks: canCoordinatePush(),
      }),
    );
  }, [serverMode]);

  useEffect(() => {
    // Sem a resposta do servidor o card fica no skeleton: o modo "Disabled" não pode chegar depois de um "off".
    if (serverMode === undefined) return;
    // Servidor sem push: o estado é Indisponível sem depender da inscrição deste aparelho.
    if (serverMode === "Disabled") {
      setState(null);
      return;
    }
    refresh().catch(() => setState("unsupported"));
  }, [refresh, serverMode]);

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

  const cardState: CardState =
    serverMode === undefined || (serverMode !== "Disabled" && state === null)
      ? "loading"
      : serverMode === "Disabled" || state === "server-disabled"
        ? "unavailable"
        : state === "on"
          ? "on"
          : "off";

  if (cardState === "loading") {
    return (
      <CardShell
        state="loading"
        badge={<Skeleton className="h-6 w-28" rounded="rounded-badge" />}
        action={<Skeleton className="h-11 w-full" rounded="rounded-control" />}
      >
        <div role="status" aria-label="Carregando os avisos no celular" className="flex flex-col gap-2">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-3/4" />
        </div>
      </CardShell>
    );
  }

  if (cardState === "unavailable") {
    return (
      <CardShell
        state="unavailable"
        icon="notifications_off"
        iconClass="text-warning"
        badge={<StatusBadge tone="warning" className={BADGE_CLASS}>Indisponível</StatusBadge>}
      >
        <p className="text-body-strong text-fg">Desligado no servidor</p>
        <p className="mt-1 text-pretty text-body text-fg-muted">O administrador ainda não liberou os avisos. Você será avisado quando estiver disponível.</p>
      </CardShell>
    );
  }

  if (readFailed) {
    return (
      <CardShell
        state="off"
        verification="unverified"
        icon="notifications_off"
        iconClass="text-warning"
        badge={<StatusBadge tone="warning" className={BADGE_CLASS}>Não verificado</StatusBadge>}
        action={
          <ButtonPair>
            <Button variant="secondary-compact" disabled={busy} onClick={() => refresh().catch(() => undefined)}>
              Verificar de novo
            </Button>
            <Button variant="secondary-compact" disabled={busy} onClick={disable}>
              {busy ? "Desativando…" : "Desativar"}
            </Button>
          </ButtonPair>
        }
        feedback={
          msg ? (
            <p role={msgIsError ? "alert" : "status"} className={msgIsError ? "text-body text-danger" : "text-body text-fg-secondary"}>
              {msg}
            </p>
          ) : null
        }
      >
        <p role="alert" className="text-pretty text-body text-danger">
          Não foi possível verificar este aparelho.
        </p>
      </CardShell>
    );
  }

  const visual = statusVisual(state!);
  return (
    <CardShell
      state={cardState}
      icon={visual.icon}
      iconClass={visual.iconClass}
      badge={
        <StatusBadge tone={visual.tone} className={BADGE_CLASS}>
          {state === "on" ? "Ativado" : "Desativado"}
        </StatusBadge>
      }
      action={
        state === "off" ? (
          <Button fullWidth icon="notifications_active" disabled={busy} onClick={enable}>
            {busy ? "Ativando…" : "Ativar notificações"}
          </Button>
        ) : state === "on" ? (
          <Button variant="secondary" fullWidth disabled={busy} onClick={disable}>
            {busy ? "Desativando…" : "Desativar neste aparelho"}
          </Button>
        ) : state === "denied" || state === "ios-needs-install" ? (
          <Button variant="secondary" fullWidth disabled={busy} onClick={() => refresh().catch(() => undefined)}>
            Verificar de novo
          </Button>
        ) : undefined
      }
      feedback={
        msg ? (
          <p role={msgIsError ? "alert" : "status"} className={msgIsError ? "rounded-control bg-danger-bg p-3 text-body text-danger" : "text-body text-fg-secondary"}>
            {msg}
          </p>
        ) : null
      }
    >
      <p className="text-pretty text-body text-fg-muted">{HELP[state!]}</p>
    </CardShell>
  );
}

/**
 * O card compacto reserva título (24 px), selo (24 px) e um único orçamento de conteúdo de 92 px
 * (corpo de até duas linhas de 20 px + 8 px + ação de 44 px). Quando não há ação, o corpo usa a
 * sobra; os estados com ação cabem no mesmo orçamento. Textos longos foram enxugados para manter
 * os passos essenciais e nunca crescer na resolução (sem salto do bloco seguinte).
 */
function CardShell({
  state,
  icon = "notifications",
  iconClass = "text-fg-muted",
  badge,
  action,
  verification,
  feedback,
  children,
}: {
  state: CardState;
  icon?: IconName;
  iconClass?: string;
  badge: ReactNode;
  action?: ReactNode;
  verification?: "unverified";
  feedback?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label="Avisos no celular"
      aria-busy={state === "loading" || undefined}
      data-state={state}
      data-verification={verification}
      className="flex flex-col gap-2 rounded-card border border-line-subtle bg-card p-3"
    >
      <div className="flex flex-col gap-1">
        <div data-push-title className="flex min-h-6 items-center gap-2">
          <Icon name={icon} className={iconClass} />
          <h2 className="min-w-0 break-words text-subtitle text-fg">Avisos no celular</h2>
        </div>
        {/* Selo em linha própria: em 375 px o título nunca é cortado por ele. */}
        <div data-push-badge className="flex min-h-6 items-center">
          {badge}
        </div>
      </div>
      {/*
        Corpo e ação dividem o mesmo orçamento vertical de 92 px. O corpo de ação usa até 40 px
        (duas linhas); quando o estado não tem ação, ocupa a sobra. A altura não muda na resolução.
      */}
      <div data-push-content className="grid min-h-[92px] grid-rows-[1fr_auto] gap-2">
        <div data-push-body className="min-w-0">
          {children}
        </div>
        <div data-push-action className={action ? "min-h-11" : undefined}>
          {action}
        </div>
      </div>
      {feedback ? <div data-push-feedback>{feedback}</div> : null}
    </section>
  );
}
