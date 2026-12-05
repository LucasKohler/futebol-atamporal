"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { PixCheckout } from "@/components/pix/PixCheckout";
import { usePixFocusReturn } from "@/components/pix/usePixFocusReturn";
import { Button, Card, EmptyState, ScreenTitle, Sheet, SkeletonCard, StatusBadge, type StatusTone } from "@/components/ui";
import { formatMoney } from "@/lib/adminFilters";
import { api, type MyMatchDayPayment, type MyPayments, type PixCharge, type PaymentSource, type PlayerFine } from "@/lib/api";
import { dueAtText, isLaunchedOpenFee, isSettled, matchFeeBadge, primaryPaymentKey } from "@/lib/pix";
import { createCheckoutSessions, type CheckoutMeta, type CheckoutOpen } from "@/lib/pixCheckoutSession";
import { monthName } from "@/lib/season";
import { useSession } from "@/lib/useSession";

const OBLIGATION: Record<string, { label: string; tone: StatusTone }> = {
  Pending: { label: "Pendente", tone: "warning" },
  Overdue: { label: "Atrasada", tone: "danger" },
  Paid: { label: "Paga", tone: "success" },
  Exempt: { label: "Isenta", tone: "info" },
  Cancelled: { label: "Cancelada", tone: "info" },
};

const FINE_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  Pending: { label: "Pendente", tone: "warning" },
  Overdue: { label: "Atrasada", tone: "danger" },
  Paid: { label: "Multa paga", tone: "success" },
  Exempt: { label: "Dispensada", tone: "info" },
};

const toneOf = (t: string): StatusTone => (t === "neutral" ? "info" : (t as StatusTone));

function sourceText(source: PaymentSource, paidAt: string | null) {
  const when = paidAt ? ` em ${new Date(paidAt).toLocaleDateString("pt-BR")}` : "";
  return source === "Pix" ? `Pago via Pix${when}` : source === "Manual" ? `Baixa registrada pelo admin${when}` : "";
}

function feeRank(d: MyMatchDayPayment) {
  if (d.status === "Overdue") return 0;
  if (isLaunchedOpenFee(d)) return 1;
  return 2;
}

/** Linha do vencimento ao lado do valor (07): pendente "Vence …" e atrasada "Venceu …". */
function feeDueText(d: MyMatchDayPayment, timeZone: string | undefined): string | null {
  if (!d.dueAt || (d.status !== "Pending" && d.status !== "Overdue")) return null;
  return `${d.status === "Overdue" ? "Venceu" : "Vence"} ${dueAtText(d.dueAt, timeZone).replace("até", "às")}`;
}

/** Subtítulo da folha Pix (07d): "Pelada de quinta · Diária 29/11/2026". */
function dailySubtitle(d: MyMatchDayPayment, timeZone: string | undefined): string {
  const day = new Date(d.startsAt).toLocaleDateString("pt-BR", { timeZone });
  return `${d.matchTitle || "Diária da pelada"} · Diária ${day}`;
}

/** Texto de apoio da diária conforme o ciclo (lançamento no fechamento, vencimento, devolução). */
function feeNote(d: MyMatchDayPayment, timeZone: string | undefined): string | null {
  if (d.status === "Overdue") return d.dueAt ? `Venceu ${dueAtText(d.dueAt, timeZone).replace("até", "às")}.` : "Diária vencida.";
  if (d.status === "RefundPending") return "Sua presença foi corrigida para ausente. O admin vai devolver o valor pago.";
  if (d.status === "Refunded") return "Valor devolvido pelo admin.";
  if (d.status === "Cancelled") return "Cobrança removida pelo admin.";
  if (d.status === "Pending" && d.dueAt) return `Vence ${dueAtText(d.dueAt, timeZone).replace("até", "às")}.`;
  if (d.status === "Pending" || d.status === "NotCharged") return "A diária é lançada quando o admin fecha a rodada.";
  return null;
}

/** payments-pix-ui (telas 07 e 07d): mensalidade, diárias e multas, com o Pix em folha inferior. */
export default function PagamentosPage() {
  const { group, loading } = useSession();
  const [data, setData] = useState<MyPayments | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [open, setOpen] = useState<CheckoutOpen | null>(null);
  const { remember, restore } = usePixFocusReturn();

  const load = useCallback(async () => {
    if (!group) return;
    setError(null);
    setData(await api.myPayments(group.id));
  }, [group]);

  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : "Não foi possível carregar seus pagamentos."));
  }, [load]);

  // Sessões do checkout: fechar ou abrir outro invalida respostas tardias (ver pixCheckoutSession).
  const loadRef = useRef(load);
  loadRef.current = load;
  const sessions = useRef<ReturnType<typeof createCheckoutSessions> | null>(null);
  sessions.current ??= createCheckoutSessions({
    open: (o) => setOpen(o),
    setBusy: (update) => setBusyKey(update),
    setError: (msg) => setActionError(msg),
    reload: () => loadRef.current(),
  });

  const start = useCallback(
    (key: string, create: () => Promise<PixCharge>, existing: PixCharge | null, meta?: CheckoutMeta) => {
      remember(); // gatilho atual; volta a ele ao fechar a folha
      return sessions.current!.start(key, create, existing, meta);
    },
    [remember],
  );

  // Vindo da Home ("Pagar R$ X com Pix"): abre o checkout da diária pedida uma única vez, sem poluir histórico.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!data || autoOpened.current) return;
    autoOpened.current = true;
    const matchId = new URLSearchParams(window.location.search).get("diaria");
    if (!matchId) return;
    window.history.replaceState(null, "", window.location.pathname);
    const d = data.matchDays.find((x) => x.matchId === matchId);
    const off = !data.gateway.isConfigured || data.gateway.mode === "Unconfigured";
    if (d && isLaunchedOpenFee(d) && !off) {
      void start(`d:${d.matchId}`, () => api.createMatchDayPix(d.matchId), d.activePix, {
        title: "Pagar com Pix",
        subtitle: dailySubtitle(d, group?.timeZoneId),
      });
    }
  }, [data, group?.timeZoneId, start]);

  if (loading) {
    return (
      <AppShell>
        <SkeletonCard lines={3} label="Carregando" />
      </AppShell>
    );
  }

  const pixOff = data && (!data.gateway.isConfigured || data.gateway.mode === "Unconfigured");
  const fines: PlayerFine[] = data?.fines ?? [];
  const nothing = data && data.memberships.length === 0 && data.matchDays.length === 0 && fines.length === 0;
  const matchDays = data ? [...data.matchDays].sort((a, b) => feeRank(a) - feeRank(b)) : [];
  const primaryKey = data
    ? primaryPaymentKey([
        ...data.memberships.map((m) => ({ key: `m:${m.paymentId}`, status: m.status, startsAt: `${m.year}-${String(m.month).padStart(2, "0")}-01T00:00:00Z` })),
        ...matchDays.filter(isLaunchedOpenFee).map((d) => ({ key: `d:${d.matchId}`, status: d.status, startsAt: d.startsAt })),
        ...fines.map((f) => ({ key: `f:${f.fineId}`, status: f.status, startsAt: f.matchStartsAt })),
      ])
    : null;

  function closeCheckout() {
    if (!open) return;
    const key = open.key;
    sessions.current?.close(); // "Gerar novo código" ainda pendente não reabre a folha
    setOpen(null);
    restore(key);
    load().catch(() => undefined);
  }

  function payButton(key: string, label: string, hasActive: boolean, onClick: () => void) {
    return (
      <Button
        variant={key === primaryKey ? "primary" : "secondary"}
        fullWidth
        icon="qr_code_2"
        className="mt-4"
        loading={busyKey === key}
        data-pix-trigger={key}
        onClick={onClick}
      >
        {busyKey === key ? "Gerando Pix…" : hasActive ? "Continuar pagamento Pix" : label}
      </Button>
    );
  }

  return (
    <AppShell>
      <div className="flex flex-col gap-5">
        <div>
          <ScreenTitle overline="PAGAMENTOS & PIX" title="MEUS PAGAMENTOS" />
          <p className="mt-2 text-pretty text-body text-fg-muted">Mensalidade e diárias da pelada. Pague com Pix e a confirmação aparece sozinha.</p>
        </div>

        {error ? (
          <div role="alert" className="flex flex-col gap-2 rounded-card bg-danger-bg p-4 text-body text-danger">
            {error}
            <Button variant="secondary" onClick={() => load().catch(() => undefined)} className="self-start">
              Tentar de novo
            </Button>
          </div>
        ) : null}
        {actionError ? (
          <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
            {actionError}
          </p>
        ) : null}
        {pixOff ? (
          <p role="status" className="rounded-control bg-warning-bg p-3 text-body text-warning">
            O pagamento por Pix está indisponível no momento. Fale com o admin para pagar de outra forma.
          </p>
        ) : null}
        {data?.gateway.isSimulated ? (
          <p className="flex items-start gap-2 rounded-control border border-warning/40 bg-warning-bg p-3 text-caption text-warning">
            <Icon name="science" size={18} />
            Ambiente de teste: os Pix gerados aqui são simulados.
          </p>
        ) : null}

        {!data ? (
          error ? null : <SkeletonCard lines={3} label="Carregando seus pagamentos" />
        ) : nothing ? (
          <EmptyState icon="payments" title="Nada a pagar agora">
            Mensalidades, diárias e multas aparecem aqui quando forem lançadas.
          </EmptyState>
        ) : (
          <>
            {data.memberships.length > 0 ? (
              <section aria-labelledby="mensalidades-titulo" className="flex flex-col gap-3">
                <h2 id="mensalidades-titulo" className="text-subtitle text-fg">
                  Mensalidade
                </h2>
                <ul className="flex flex-col gap-3">
                  {data.memberships.map((m) => {
                    const key = `m:${m.paymentId}`;
                    const ob = OBLIGATION[m.status] ?? { label: m.status, tone: "info" as StatusTone };
                    const settled = isSettled(m.status);
                    const hasActive = !!m.activePix && m.activePix.status === "Pending";
                    return (
                      <Card
                        as="li"
                        key={key}
                        tone={m.status === "Overdue" ? "hero" : "default"}
                        data-pix-item={key}
                        tabIndex={-1}
                        className={focusRing}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-body-strong text-fg">
                              {monthName(m.month)} de {m.year}
                            </p>
                            <p className="font-display text-display-stat text-fg">{formatMoney(m.amount)}</p>
                            {settled ? <p className="text-caption text-fg-muted">{sourceText(m.paymentSource, m.paidAt)}</p> : null}
                          </div>
                          <StatusBadge tone={ob.tone} className="shrink-0">
                            {m.status === "Paid" ? "Mensalidade paga" : ob.label}
                          </StatusBadge>
                        </div>
                        {!settled && !pixOff
                          ? payButton(key, `Pagar ${formatMoney(m.amount)} com Pix`, hasActive, () =>
                              void start(key, () => api.createMembershipPix(m.paymentId), m.activePix, {
                                title: "Pagar com Pix",
                                subtitle: `${monthName(m.month)} de ${m.year}`,
                              }),
                            )
                          : null}
                      </Card>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            {matchDays.length > 0 ? (
              <section aria-labelledby="diarias-titulo" className="flex flex-col gap-3">
                <h2 id="diarias-titulo" className="text-subtitle text-fg">
                  Diárias
                </h2>
                <ul className="flex flex-col gap-3">
                  {matchDays.map((d) => {
                    const key = `d:${d.matchId}`;
                    const ob = matchFeeBadge(d.status, d.dueAt);
                    // Diária só existe depois que o admin fecha a rodada/dia (dueAt). Sem dueAt, sem Pix.
                    const payable = isLaunchedOpenFee(d);
                    const notLaunched = d.status === "NotCharged" || (d.status === "Pending" && !d.dueAt);
                    const hasActive = !!d.activePix && d.activePix.status === "Pending";
                    const due = feeDueText(d, group?.timeZoneId);
                    const paidLine = d.status === "Paid" ? sourceText(d.paymentSource, d.paidAt) : "";
                    // Vencimento e origem ficam na linha do valor; o texto de apoio só cobre os demais estados.
                    const note = due || paidLine || notLaunched ? null : feeNote(d, group?.timeZoneId);
                    return (
                      <Card
                        as="li"
                        key={key}
                        tone={payable ? "hero" : "default"}
                        data-pix-item={key}
                        tabIndex={-1}
                        className={focusRing}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-subtitle text-fg">{d.matchTitle || "Pelada"}</h3>
                            <p className="text-caption text-fg-muted">
                              {new Date(d.startsAt).toLocaleString("pt-BR", {
                                weekday: "short",
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                                timeZone: group?.timeZoneId,
                              })}{" "}
                              · {d.location}
                            </p>
                          </div>
                          <StatusBadge tone={toneOf(ob.tone)} className="shrink-0">
                            {d.status === "Paid" ? "Diária paga" : ob.label}
                          </StatusBadge>
                        </div>
                        {notLaunched ? (
                          <p className="mt-3 text-body text-fg-secondary">A diária é lançada quando o admin fecha a rodada.</p>
                        ) : (
                          <div className="mt-3 flex items-baseline justify-between gap-2">
                            <p
                              className={`font-display tabular-nums ${
                                d.status === "Paid" ? "text-display-card text-fg-secondary" : "text-display-stat text-fg"
                              }`}
                            >
                              {formatMoney(d.amount)}
                            </p>
                            {due ? (
                              <p className={`shrink-0 text-right text-caption ${d.status === "Overdue" ? "text-danger" : "text-fg-muted"}`}>{due}</p>
                            ) : paidLine ? (
                              <p className="text-right text-caption text-fg-muted">{paidLine}</p>
                            ) : null}
                          </div>
                        )}
                        {note ? <p className={`mt-2 text-body ${d.status === "Overdue" ? "text-danger" : "text-fg-secondary"}`}>{note}</p> : null}
                        {payable && !pixOff
                          ? payButton(key, `Pagar ${formatMoney(d.amount)} com Pix`, hasActive, () =>
                              void start(key, () => api.createMatchDayPix(d.matchId), d.activePix, {
                                title: "Pagar com Pix",
                                subtitle: dailySubtitle(d, group?.timeZoneId),
                              }),
                            )
                          : null}
                      </Card>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            {fines.length > 0 ? (
              <section aria-labelledby="multas-titulo" className="flex flex-col gap-3">
                <h2 id="multas-titulo" className="text-subtitle text-fg">
                  Multas
                </h2>
                <ul className="flex flex-col gap-3">
                  {fines.map((f) => {
                    const key = `f:${f.fineId}`;
                    const st = FINE_STATUS[f.status] ?? { label: f.status, tone: "info" as StatusTone };
                    const open = f.status === "Pending" || f.status === "Overdue";
                    const hasActive = f.latestPix?.status === "Pending";
                    return (
                      <Card
                        as="li"
                        key={key}
                        tone={f.status === "Overdue" ? "hero" : "default"}
                        data-pix-item={key}
                        tabIndex={-1}
                        className={focusRing}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-body-strong text-fg">Multa de cancelamento · {f.matchTitle || "Pelada"}</p>
                            <p className="text-caption text-fg-muted">
                              {new Date(f.matchStartsAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: group?.timeZoneId })} · saída depois do
                              horário-limite
                            </p>
                            <p className="font-display text-display-stat text-fg">{formatMoney(f.amount)}</p>
                            {open ? <p className="text-body text-fg-secondary">Vence {dueAtText(f.dueAt, group?.timeZoneId).replace("até", "às")}.</p> : null}
                          </div>
                          <StatusBadge tone={st.tone} className="shrink-0">
                            {st.label}
                          </StatusBadge>
                        </div>
                        {open && !pixOff
                          ? payButton(key, `Pagar multa de ${formatMoney(f.amount)} com Pix`, hasActive, () =>
                              void start(key, () => api.createFinePix(f.fineId), null, { title: "Pagar com Pix", subtitle: "Multa de cancelamento" }),
                            )
                          : null}
                      </Card>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </>
        )}
      </div>
      {open ? (
        <Sheet title="Pagar com Pix" subtitle={open.subtitle} onClose={closeCheckout}>
          <PixCheckout
            key={open.charge.id}
            initialCharge={open.charge}
            onRegenerate={open.regenerate}
            onSettled={() => load().catch(() => undefined)}
            onDone={closeCheckout}
            autoFocus={false}
            embedded
          />
        </Sheet>
      ) : null}
    </AppShell>
  );
}
