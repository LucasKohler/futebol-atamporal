"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { Button, buttonClass, Card, EmptyState, Overline, SkeletonCard, StatusBadge, useToast } from "@/components/ui";
import { api, ApiError, type MatchDetail, type RegistrationPlayer } from "@/lib/api";
import { moveItem, reorderMoves } from "@/lib/queueReorder";
import { useSession } from "@/lib/useSession";

const REASON = "Ajuste da ordem da fila pelo admin";

/** match-registration-ui (tela nova "Reordenar fila"): setas para ajustar a prioridade e um único "Salvar". */
export default function ReordenarFilaPage() {
  const { group } = useSession();
  const groupId = group?.id;
  const toast = useToast();
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [order, setOrder] = useState<RegistrationPlayer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!groupId) return false;
    try {
      const d = await api.upcomingMatch(groupId);
      setDetail(d);
      setOrder(d?.waitlist ?? []);
      setError(null);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar a fila.");
      return false;
    } finally {
      setLoaded(true);
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  function step(index: number, delta: -1 | 1) {
    setOrder((o) => moveItem(o, index, delta));
    setMoved(order[index]?.playerProfileId ?? null);
  }

  const original = detail?.waitlist.map((w) => w.playerProfileId) ?? [];
  const dirty = order.map((w) => w.playerProfileId).join() !== original.join();

  async function save() {
    if (!detail) return;
    setSaving(true);
    setError(null);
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
      const reloaded = await load();
      if (!reloaded) {
        const partialMsg = partial ? `A ordem foi salva só em parte: ${applied} de ${total} movimentos foram aplicados. ` : "";
        setError(`${partialMsg}${cause}Não foi possível recarregar; atualize a página para ver o estado real do servidor.`);
      } else if (partial) {
        setError(
          `${cause}A ordem foi salva só em parte: ${applied} de ${total} movimentos foram aplicados. Mostrando a ordem atual do servidor; ajuste de novo.`,
        );
      } else {
        setError(conflict ? "A fila mudou enquanto você editava. Recarregamos a ordem atual; ajuste de novo." : reason);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell moduleId="lista" title="Reordenar fila" description="Use as setas para ajustar a prioridade de entrada. Se abrir vaga, o 1º da fila é promovido.">
      <div className="flex flex-col gap-4">
        {error ? (
          <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
            {error}
          </p>
        ) : null}
        {!loaded ? (
          <SkeletonCard lines={4} label="Carregando a fila" />
        ) : !detail ? (
          <EmptyState icon="event" title="Nenhuma partida aberta">
            Abra a lista da próxima pelada para gerenciar a fila.
          </EmptyState>
        ) : (
          <Card>
            <div className="flex items-start justify-between gap-2">
              <div>
                <Overline>Ordem atual da fila</Overline>
                <p className="mt-1 text-body-strong text-fg">{detail.match.title || "Pelada de quinta"}</p>
              </div>
              <StatusBadge tone="warning">{order.length} na fila</StatusBadge>
            </div>
            {order.length === 0 ? (
              <div className="mt-4">
                <EmptyState icon="swap_vert" title="Fila vazia" />
              </div>
            ) : (
              <ol className="mt-4 flex flex-col gap-2">
                {order.map((p, i) => (
                  <li
                    key={p.playerProfileId}
                    className={`flex items-center gap-3 rounded-control bg-subtle px-3 py-2 ${moved === p.playerProfileId ? "fa-row-move" : ""}`}
                  >
                    <span className="w-8 shrink-0 font-display text-display-card text-fg-brand">{i + 1}º</span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-body-strong text-fg">{p.displayName}</span>
                      <span className="text-caption text-fg-muted">{p.priorityClass === "Monthly" ? "Mensalista" : "Avulso"}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Subir ${p.displayName}`}
                      disabled={i === 0 || saving}
                      onClick={() => step(i, -1)}
                      className={`press grid h-11 w-11 place-items-center rounded-full border border-line-control text-fg disabled:opacity-40 ${focusRing}`}
                    >
                      <Icon name="arrow_upward" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Descer ${p.displayName}`}
                      disabled={i === order.length - 1 || saving}
                      onClick={() => step(i, 1)}
                      className={`press grid h-11 w-11 place-items-center rounded-full border border-line-control text-fg disabled:opacity-40 ${focusRing}`}
                    >
                      <Icon name="arrow_downward" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        )}
        {detail ? (
          <>
            <Button fullWidth icon="check" onClick={save} disabled={!dirty} loading={saving}>
              Salvar ordem da fila
            </Button>
            <Link href="/partida?inscrever=fila" className={buttonClass("secondary", true)}>
              <Icon name="person_add" />
              Adicionar convidado na fila
            </Link>
          </>
        ) : null}
      </div>
    </AdminShell>
  );
}
