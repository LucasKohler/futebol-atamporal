"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ShellSlots } from "@/components/ShellSlots";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { Button, buttonClass, EmptyState, SkeletonRows, StatusBadge, useToast } from "@/components/ui";
import { api, ApiError, type MatchDetail, type RegistrationPlayer } from "@/lib/api";
import { peladaName } from "@/lib/format";
import { moveItem, reorderMoves } from "@/lib/queueReorder";
import { useSession } from "@/lib/useSession";

const REASON = "Ajuste da ordem da fila pelo admin";

/** Aviso da recarga que falhou depois da gravação; exibido à parte da mensagem de gravação enquanto `reloadFailed` está ligado. */
const RELOAD_FAILED_SUFFIX = "Não foi possível recarregar; atualize a página para ver o estado real do servidor.";

/** Recarga pós-gravação e retry aguardam a revalidação: dentro do TTL o snapshot sozinho esconderia a falha e a ordem real. */
const AWAIT_REVALIDATION = { awaitRevalidation: true } as const;

/** Horário de entrada no fuso do grupo (HH:mm); `enteredAt` chega em ISO UTC e é opcional. */
function enteredAtTime(instant: string | undefined, timeZone: string): string | null {
  if (!instant) return null;
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone });
}

/** match-registration-ui (tela "Reordenar fila"): subpágina com setas para ajustar a prioridade e um único "Salvar". */
export default function ReordenarFilaPage() {
  const { group, user, loading, isAdmin } = useSession();
  const groupId = group?.id;
  const toast = useToast();
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [order, setOrder] = useState<RegistrationPlayer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  /** Falha da recarga automática pós-gravação, separada da mensagem de gravação/aplicação parcial. */
  const [reloadFailed, setReloadFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [moved, setMoved] = useState<string | null>(null);

  /**
   * Leitura inicial responde do cache imediato; recarga após erro de gravação e retry
   * passam `awaitRevalidation` para esperar a rede mesmo dentro do TTL.
   */
  const load = useCallback(async (awaitRevalidation = false) => {
    if (!groupId) return false;
    try {
      const d = awaitRevalidation ? await api.upcomingMatch(groupId, AWAIT_REVALIDATION) : await api.upcomingMatch(groupId);
      setDetail(d);
      setOrder(d?.waitlist ?? []);
      setLoadError(null);
      setReloadFailed(false);
      return true;
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Não foi possível carregar a fila.");
      return false;
    } finally {
      setLoaded(true);
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Só repete a leitura da fila aguardando a rede; "Salvar ordem" não passa por aqui. No sucesso, `load` apaga a falha de recarga. */
  async function retryLoad() {
    setRetrying(true);
    try {
      await load(true);
    } finally {
      setRetrying(false);
    }
  }

  function step(index: number, delta: -1 | 1) {
    setOrder((o) => moveItem(o, index, delta));
    setMoved(order[index]?.playerProfileId ?? null);
  }

  const original = detail?.waitlist.map((w) => w.playerProfileId) ?? [];
  const dirty = order.map((w) => w.playerProfileId).join() !== original.join();

  async function save() {
    if (!detail) return;
    setSaving(true);
    setActionError(null);
    setReloadFailed(false);
    let applied = 0;
    let total = 0;
    try {
      const moves = reorderMoves(original, order.map((w) => w.playerProfileId));
      total = moves.length;
      let version = detail.version ?? 0;
      let latest = detail;
      for (const m of moves) {
        latest = await api.moveWaitlist(detail.match.id, { ...m, expectedVersion: version, reason: REASON });
        version = latest.version ?? version + 1;
        applied += 1;
      }
      setDetail(latest);
      setOrder(latest.waitlist);
      toast.show("Ordem da fila salva.", "success");
    } catch (e) {
      // A API só aceita um movimento por POST e não é atômica. Se falhar depois do 1º, parte da ordem já foi gravada.
      const conflict = (e instanceof ApiError && e.status === 409) || (e instanceof Error && /recarregue/.test(e.message));
      const reason = e instanceof Error ? e.message : "Não foi possível salvar.";
      const partial = applied > 0;
      const cause = conflict ? "A fila mudou enquanto você editava. " : `${reason} `;
      const reloaded = await load(true);
      if (!reloaded) {
        const partialMsg = partial ? `A ordem foi salva só em parte: ${applied} de ${total} movimentos foram aplicados. ` : "";
        setActionError(`${partialMsg}${cause}`.trim());
        setReloadFailed(true);
      } else if (partial) {
        setActionError(
          `${cause}A ordem foi salva só em parte: ${applied} de ${total} movimentos foram aplicados. Mostrando a ordem atual do servidor; ajuste de novo.`,
        );
      } else {
        setActionError(conflict ? "A fila mudou enquanto você editava. Recarregamos a ordem atual; ajuste de novo." : reason);
      }
    } finally {
      setSaving(false);
    }
  }

  const shell = (children: React.ReactNode, right?: React.ReactNode) => (
    <>
      <ShellSlots title="Reordenar fila" backHref="/partida" right={right} />
      {children}
    </>
  );

  // AdminShell replica esta checagem: sem sessão ainda carregando, só o esqueleto; sem admin, área restrita.
  if (loading || !user) {
    return shell(<SkeletonRows rows={4} label="Carregando a fila" />);
  }
  if (!isAdmin) {
    return shell(
      <div role="alert" className="rounded-card border border-line-subtle bg-card p-4">
        <h1 className="text-title text-fg">Área restrita</h1>
        <p className="mt-1 text-body text-fg-secondary">Só administradores do grupo acessam o painel de admin.</p>
        <Link href="/" className={`mt-md inline-flex min-h-touch items-center text-button text-fg-brand underline ${focusRing}`}>
          Voltar ao início
        </Link>
      </div>,
    );
  }

  const timeZone = detail?.groupTimeZoneId ?? group?.timeZoneId ?? "UTC";
  /** Mensagem de gravação com o aviso de recarga ao lado, só enquanto a recarga pós-gravação estiver vencida. */
  const actionErrorText = actionError || reloadFailed
    ? `${actionError ?? ""}${actionError && reloadFailed ? " " : ""}${reloadFailed ? RELOAD_FAILED_SUFFIX : ""}`
    : null;

  return shell(
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col gap-4 pb-2">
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
      {actionErrorText ? (
        <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
          {actionErrorText}
        </p>
      ) : null}
      {!loaded ? (
        <SkeletonRows rows={4} label="Carregando a fila" />
      ) : !detail ? (
        loadError ? null : (
          <EmptyState icon="event" title="Nenhuma partida aberta">
            Abra a lista da próxima pelada para gerenciar a fila.
          </EmptyState>
        )
      ) : (
        <>
          <div className="flex items-start gap-2 rounded-control border border-line-subtle bg-subtle p-3">
            <Icon name="swap_vert" className="text-fg-brand" />
            <p className="text-pretty text-body text-fg-secondary">
              Use as setas para ajustar a prioridade de entrada. Se abrir vaga, o 1º da fila é promovido.
            </p>
          </div>

          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-subtitle text-fg">Ordem atual da fila</h2>
              <span className="break-words text-right text-caption text-fg-muted">{peladaName(detail.match)}</span>
            </div>
            {order.length === 0 ? (
              <EmptyState icon="swap_vert" title="Fila vazia" />
            ) : (
              <ol className="divide-y divide-line-subtle/60 overflow-hidden rounded-card border border-line-subtle bg-card">
                {order.map((p, i) => {
                  const entered = enteredAtTime(p.enteredAt, timeZone);
                  return (
                    <li
                      key={p.playerProfileId}
                      className={`flex min-h-16 items-center justify-between gap-2 px-4 py-3 ${moved === p.playerProfileId ? "fa-row-move" : ""}`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`w-6 shrink-0 font-display text-display-card italic tabular-nums ${i === 0 ? "text-fg-brand" : "text-fg-muted"}`}
                        >
                          {i + 1}º
                        </span>
                        <div className="min-w-0">
                          <p className="break-words text-body-strong text-fg">{p.displayName}</p>
                          <p className="text-caption text-fg-muted">
                            {p.priorityClass === "Monthly" ? "Mensalista" : "Avulso"}
                            {entered ? ` · entrou às ${entered}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Subir ${p.displayName}`}
                          disabled={i === 0 || saving}
                          onClick={() => step(i, -1)}
                          className={`press grid h-11 w-11 place-items-center rounded-full border border-line-subtle bg-subtle text-fg transition-colors duration-instant ease-standard hover:bg-raised disabled:opacity-40 ${focusRing}`}
                        >
                          <Icon name="arrow_upward" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Descer ${p.displayName}`}
                          disabled={i === order.length - 1 || saving}
                          onClick={() => step(i, 1)}
                          className={`press grid h-11 w-11 place-items-center rounded-full border border-line-subtle bg-subtle text-fg transition-colors duration-instant ease-standard hover:bg-raised disabled:opacity-40 ${focusRing}`}
                        >
                          <Icon name="arrow_downward" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          <div className="sticky bottom-0 z-20 -mx-page-mobile mt-auto flex flex-col gap-2 bg-page px-page-mobile pb-1 pt-3">
            <Button fullWidth icon="check" onClick={save} disabled={!dirty} loading={saving}>
              Salvar ordem da fila
            </Button>
            <Link href="/partida?inscrever=fila" className={buttonClass("secondary", true)}>
              <Icon name="person_add" />
              Adicionar convidado na fila
            </Link>
          </div>
        </>
      )}
    </div>,
    detail ? (
      <StatusBadge tone="info" className="border border-line-subtle">
        {order.length} na fila
      </StatusBadge>
    ) : null,
  );
}
