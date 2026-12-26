"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { asList } from "@/components/admin/collections";
import { RowMenu } from "@/components/admin/RowMenu";
import { inputClass } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { PixCheckout } from "@/components/pix/PixCheckout";
import {
  Button,
  Card,
  Chip,
  ChipGroup,
  ConfirmDialog,
  EmptyState,
  Overline,
  Select,
  SkeletonCard,
  StatCard,
  StatGrid,
  STATUS_TEXT,
  StatusBadge,
  type StatusTone,
} from "@/components/ui";
import { formatMoney, PAYMENT_STATUS_LABEL } from "@/lib/adminFilters";
import { api, AdminFine, AdminMatchFee, AdminPixOverview, GatewayStatus, MatchSummary, PixCharge } from "@/lib/api";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { usePixFocusReturn } from "@/components/pix/usePixFocusReturn";
import { dueAtText, GATEWAY_MODE_LABEL, isActivePix, obligationActions, PAYMENT_SOURCE_LABEL, pixSummaryText, remainingMs } from "@/lib/pix";

const OBLIGATION_TONE: Record<string, StatusTone> = {
  Paid: "success",
  Pending: "warning",
  Overdue: "danger",
  Exempt: "info",
  Cancelled: "info",
  RefundPending: "warning",
  Refunded: "info",
  NotCharged: "info",
};

/** Selo do gateway (Mercado Pago conectado, simulador ou sem chave). */
export function GatewayBadge({ gateway }: { gateway: GatewayStatus | null }) {
  if (!gateway) return <StatusBadge tone="info">Gateway: verificando…</StatusBadge>;
  const tone: StatusTone = gateway.mode === "Live" ? "success" : gateway.mode === "Simulator" ? "warning" : "danger";
  return <StatusBadge tone={tone}>{GATEWAY_MODE_LABEL[gateway.mode] ?? gateway.mode}</StatusBadge>;
}

/** Abre o checkout Pix para o admin mostrar/enviar ao jogador (com simulação em modo de teste). */
export function AdminPixPanel({
  title,
  charge,
  onClose,
  onSettled,
  onRegenerate,
}: {
  title: string;
  charge: PixCharge;
  onClose: () => void;
  onSettled: () => void;
  onRegenerate?: () => Promise<void>;
}) {
  return (
    <Card tone="hero" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="break-words text-body-strong text-fg">{title}</p>
        <Button variant="secondary" onClick={onClose}>
          Fechar Pix
        </Button>
      </div>
      <PixCheckout key={charge.id} initialCharge={charge} allowSimulate onSettled={onSettled} onRegenerate={onRegenerate} />
    </Card>
  );
}

// ---------- Configuração e status do gateway ----------

export function GatewaySettingsCard({ groupId, gateway, onSaved }: { groupId: string; gateway: GatewayStatus | null; onSaved: (g: GatewayStatus) => void }) {
  const [monthly, setMonthly] = useState("");
  const [daily, setDaily] = useState("");
  const [minutes, setMinutes] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!gateway) return;
    setMonthly(String(gateway.defaultMonthlyFee));
    setDaily(String(gateway.defaultMatchDayFee));
    setMinutes(String(gateway.pixExpirationMinutes));
  }, [gateway]);

  async function save() {
    const m = Number(monthly.replace(",", "."));
    const d = Number(daily.replace(",", "."));
    const min = Number(minutes);
    if (!(m >= 0) || !(d >= 0)) return setStatus({ error: true, text: "Valores devem ser números positivos." });
    if (!Number.isInteger(min) || min < 30 || min > 1440) return setStatus({ error: true, text: "Validade do Pix entre 30 e 1440 minutos." });
    setBusy(true);
    setStatus(null);
    try {
      onSaved(await api.updatePaymentSettings(groupId, { defaultMonthlyFee: m, defaultMatchDayFee: d, pixExpirationMinutes: min }));
      setStatus({ error: false, text: "Configuração salva. Vale para as próximas cobranças." });
    } catch (e) {
      setStatus({ error: true, text: e instanceof Error ? e.message : "Erro ao salvar." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-subtitle text-fg">Gateway Mercado Pago e valores</h2>
          <p className="text-body text-fg-muted">Chave do Mercado Pago, segredo do webhook e valores padrão das cobranças.</p>
        </div>
        <GatewayBadge gateway={gateway} />
      </div>

      {!gateway ? (
        <SkeletonCard lines={3} label="Carregando configuração do gateway" />
      ) : (
        <div className="flex flex-col gap-4">
          {!gateway.webhookSecretConfigured ? (
            gateway.isSimulated ? (
              <p role="status" className="rounded-control border border-warning/40 bg-warning-bg p-3 text-body text-warning">
                <strong>Webhook sem segredo.</strong> No simulador isso não bloqueia testes, mas em produção nenhum Pix será confirmado
                automaticamente sem o segredo.
              </p>
            ) : (
              <div role="alert" className="flex items-start gap-2 rounded-control border border-danger/40 bg-danger-bg p-3 text-body text-danger">
                <Icon name="warning" className="mt-0.5" />
                <p>
                  <strong>Segredo do webhook não configurado.</strong> Os Pix pagos não serão confirmados automaticamente: a API recusa
                  avisos do Mercado Pago sem assinatura válida. Configure o segredo no servidor antes de cobrar.
                </p>
              </div>
            )
          ) : null}

          <ul className="flex flex-col gap-1 text-body text-fg-secondary">
            <li>Webhook: {gateway.webhookSecretConfigured ? "assinatura configurada" : "sem segredo (veja o alerta acima)"}</li>
            <li className="break-all">
              Endereço do webhook: <code className="font-mono text-caption text-fg">{gateway.webhookPath}</code>
            </li>
            {gateway.mode === "Unconfigured" ? (
              <li className="text-danger">Sem chave do Mercado Pago: jogadores não conseguem pagar por Pix.</li>
            ) : null}
          </ul>

          <form
            className="grid gap-3 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <label className="flex flex-col gap-1 text-label text-fg-secondary">
              Mensalidade (R$)
              <input inputMode="decimal" className={inputClass} value={monthly} onChange={(e) => setMonthly(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-label text-fg-secondary">
              Diária avulsa (R$)
              <input
                inputMode="decimal"
                aria-describedby="diaria-ajuda"
                className={inputClass}
                value={daily}
                onChange={(e) => setDaily(e.target.value)}
              />
              <span id="diaria-ajuda" className="font-normal text-caption text-fg-muted">
                Lançada ao fechar a rodada; diárias já lançadas mantêm o valor da época.
              </span>
            </label>
            <label className="flex flex-col gap-1 text-label text-fg-secondary">
              Validade do Pix (minutos)
              <input inputMode="numeric" className={inputClass} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </label>
            <Button type="submit" loading={busy} className="sm:col-span-3 sm:justify-self-start">
              Salvar configuração
            </Button>
          </form>

          {status ? (
            <p role={status.error ? "alert" : "status"} className={`text-body ${status.error ? "text-danger" : "text-success"}`}>
              {status.text}
            </p>
          ) : null}
        </div>
      )}
    </Card>
  );
}

// ---------- Diárias da rodada ----------

type ConfirmAction = {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: "primary" | "danger";
  run: () => Promise<void>;
};

const FINE_STATUS_LABEL: Record<string, string> = { Pending: "Pendente", Overdue: "Atrasada", Paid: "Paga", Exempt: "Dispensada" };
const FINE_TONE: Record<string, StatusTone> = { Pending: "warning", Overdue: "danger", Paid: "success", Exempt: "info" };

export function MatchFeesPanel({ groupId, timeZone }: { groupId: string; timeZone?: string }) {
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [matchId, setMatchId] = useState("");
  const [fees, setFees] = useState<AdminMatchFee[] | null>(null);
  const [fines, setFines] = useState<AdminFine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pix, setPix] = useState<{ playerProfileId: string; name: string; charge: PixCharge } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [waive, setWaive] = useState<{ fine: AdminFine; reason: string; error: string | null } | null>(null);
  const [waiveBusy, setWaiveBusy] = useState(false);
  const { remember, restore } = usePixFocusReturn();

  useEffect(() => {
    api
      .listMatches(groupId)
      .then((list) => {
        const relevant = asList(list).filter((m) => m.status !== "Draft" && m.status !== "Cancelled").sort((a, b) => b.startsAt.localeCompare(a.startsAt));
        setMatches(relevant);
        setMatchId((cur) => cur || relevant[0]?.id || "");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar partidas."));
  }, [groupId]);

  const load = useCallback(async () => {
    if (!matchId) return;
    const [feeList, fineList] = await Promise.all([api.matchFees(groupId, matchId), api.matchFines(groupId, matchId)]);
    setFees(asList(feeList));
    setFines(asList(fineList));
  }, [groupId, matchId]);

  useEffect(() => {
    setFees(null);
    setFines(null);
    setPix(null);
    setError(null);
    load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar diárias."));
  }, [load]);

  async function act(id: string, action: () => Promise<unknown>, success: string) {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await action();
      await load();
      setNotice(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro.");
      await load().catch(() => undefined);
    } finally {
      setBusyId(null);
    }
  }

  async function runConfirm() {
    if (!confirm) return;
    setConfirmBusy(true);
    try {
      await confirm.run();
      setConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  async function openPix(f: AdminMatchFee) {
    const create = async () => {
      const charge = await api.createMatchDayPix(f.matchId, { playerProfileId: f.playerProfileId });
      setPix({ playerProfileId: f.playerProfileId, name: playerDisplayName(f.playerName), charge });
    };
    setBusyId(f.playerProfileId);
    setError(null);
    try {
      await create();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível gerar o Pix.");
    } finally {
      setBusyId(null);
    }
  }

  async function sendWaive() {
    if (!waive) return;
    const reason = waive.reason.trim();
    if (reason.length < 3) {
      setWaive({ ...waive, error: "Informe o motivo com pelo menos 3 caracteres." });
      return;
    }
    setWaiveBusy(true);
    setError(null);
    try {
      const updated = await api.waiveFine(groupId, waive.fine.fineId, { reason });
      setFines((list) => (list ?? []).map((f) => (f.fineId === updated.fineId ? updated : f)));
      setNotice(`Multa de ${playerDisplayName(waive.fine.playerName)} dispensada.`);
      setWaive(null);
    } catch (e) {
      setWaive({ ...waive, error: e instanceof Error ? e.message : "Erro ao dispensar a multa." });
    } finally {
      setWaiveBusy(false);
    }
  }

  const summary = useMemo(() => {
    const feeList = fees ?? [];
    const fineList = fines ?? [];
    const paidFees = feeList.filter((f) => f.status === "Paid");
    const paidFines = fineList.filter((f) => f.status === "Paid");
    return {
      total: feeList.length + fineList.length,
      paidPix: paidFees.filter((f) => f.paymentSource === "Pix").length + paidFines.length,
      paidManual: paidFees.filter((f) => f.paymentSource !== "Pix").length,
      open:
        feeList.filter((f) => f.status === "Pending" || f.status === "Overdue").length +
        fineList.filter((f) => f.status === "Pending" || f.status === "Overdue").length,
      received: [...paidFees, ...paidFines].reduce((sum, f) => sum + f.amount, 0),
    };
  }, [fees, fines]);

  const rows = useMemo(() => {
    const feeRows = (fees ?? []).map((f) => ({ kind: "fee" as const, fee: f, name: playerDisplayName(f.playerName) }));
    const fineRows = (fines ?? []).map((f) => ({ kind: "fine" as const, fine: f, name: playerDisplayName(f.playerName) }));
    return [...feeRows, ...fineRows].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [fees, fines]);

  return (
    <div className="flex flex-col gap-4">
      <div className="sm:max-w-md">
        <Select
          id="rodada"
          label="Rodada"
          value={matchId}
          onChange={(e) => setMatchId(e.target.value)}
        >
          {matches?.length === 0 ? <option value="">Nenhuma rodada</option> : null}
          {(matches ?? []).map((m) => (
            <option key={m.id} value={m.id}>
              {new Date(m.startsAt).toLocaleDateString("pt-BR", { timeZone })} · {m.title || "Partida"}
            </option>
          ))}
        </Select>
      </div>

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-danger/40 bg-danger-bg p-3 text-danger">
          <p className="flex items-center gap-2 text-body">
            <Icon name="warning" />
            {error}
          </p>
          <Button variant="ghost" onClick={() => load().catch(() => undefined)}>
            Tentar de novo
          </Button>
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-control border border-success/40 bg-success-bg px-3 py-2 text-body text-success">
          {notice}
        </p>
      ) : null}

      {matches === null || (matchId && (fees === null || fines === null)) ? (
        error ? null : <SkeletonCard lines={4} label="Carregando diárias da rodada" />
      ) : !matchId ? (
        <EmptyState icon="event" title="Nenhuma rodada com lista aberta ou encerrada">
          As diárias aparecem depois que você fechar uma rodada.
        </EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState icon="payments" title="Nenhuma cobrança nesta rodada">
          Nenhum avulso pagante e nenhuma multa. Mensalistas ativos não pagam diária.
        </EmptyState>
      ) : (
        <>
          <StatGrid columns={2}>
            <StatCard value={summary.paidPix} label="Pagas via Pix" />
            <StatCard value={summary.paidManual} label="Baixa manual" />
            <StatCard value={summary.open} label="Pendentes" />
            <StatCard value={formatMoney(summary.received)} label="Recebido" />
          </StatGrid>

          {pix ? (
            <AdminPixPanel
              title={`Pix da diária · ${pix.name}`}
              charge={pix.charge}
              onClose={() => {
                const key = `d:${pix.playerProfileId}`;
                setPix(null);
                restore(key);
                load().catch(() => undefined);
              }}
              onSettled={() => load().catch(() => undefined)}
              onRegenerate={async () => {
                const f = fees?.find((x) => x.playerProfileId === pix.playerProfileId);
                if (f) await openPix(f);
              }}
            />
          ) : null}

          <ul className="overflow-hidden rounded-card border border-line-subtle bg-card">
            {rows.map((row) => {
              if (row.kind === "fine") {
                const f = row.fine;
                const open = f.status === "Pending" || f.status === "Overdue";
                return (
                  <li key={`fine-${f.fineId}`} className="flex flex-col gap-2 border-b border-line-subtle p-4 last:border-0">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="break-words text-body-strong text-fg">{row.name}</p>
                          <StatusBadge tone="brand">Multa</StatusBadge>
                        </div>
                        <p className="text-caption tabular-nums text-fg-muted">
                          {formatMoney(f.amount)} · <span className={STATUS_TEXT[FINE_TONE[f.status] ?? "info"]}>{FINE_STATUS_LABEL[f.status] ?? f.status}</span>
                        </p>
                        <p className="break-words text-caption text-fg-muted">{pixSummaryText(f.latestPix, "Pix", Date.now(), timeZone)}</p>
                        <p className="text-caption text-fg-muted">
                          {f.paidAt
                            ? `Paga em ${new Date(f.paidAt).toLocaleDateString("pt-BR", { timeZone })}`
                            : `Vence ${dueAtText(f.dueAt, timeZone)}`}
                        </p>
                        {f.waiverReason ? <p className="text-caption text-fg-secondary">Dispensada: {f.waiverReason}</p> : null}
                      </div>
                      {open ? (
                        <Button
                          variant="secondary-compact"
                          className="shrink-0"
                          disabled={busyId === f.fineId}
                          onClick={() => setWaive({ fine: f, reason: "", error: null })}
                        >
                          Dispensar
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              }

              const f = row.fee;
              // Sem dueAt = diária ainda não lançada no fechamento: sem Pix, baixa ou isenção antes de fechar a rodada.
              const notLaunched = f.status === "NotCharged" || (f.status === "Pending" && !f.dueAt);
              const actions = notLaunched
                ? { pix: false, sync: false, markPaid: false, revertPending: false, exempt: false, confirmRefund: false }
                : obligationActions(f.status, f.paymentSource, f.latestPix, Date.now());
              const busy = busyId === f.playerProfileId;
              const hasMenu = actions.pix || actions.sync || actions.exempt || actions.revertPending;
              return (
                <li
                  key={`fee-${f.playerProfileId}`}
                  data-pix-item={`d:${f.playerProfileId}`}
                  tabIndex={-1}
                  className={`border-b border-line-subtle py-3 pl-4 pr-3 last:border-0 ${f.status === "RefundPending" ? "bg-warning-bg/30" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-body-strong text-fg">{row.name}</p>
                      <p className="text-caption tabular-nums text-fg-muted">
                        {formatMoney(f.amount)} ·{" "}
                        <span className={STATUS_TEXT[notLaunched ? "info" : (OBLIGATION_TONE[f.status] ?? "info")]}>
                          {notLaunched ? "Sem cobrança ainda" : (PAYMENT_STATUS_LABEL[f.status] ?? f.status)}
                        </span>
                      </p>
                      <p className="break-words text-caption text-fg-muted">{pixSummaryText(f.latestPix, f.paymentSource, Date.now(), timeZone)}</p>
                      {f.status === "RefundPending" ? <p className="text-caption text-warning-strong">corrigido para ausente</p> : null}
                      {f.dueAt && (f.status === "Pending" || f.status === "Overdue") ? (
                        <p className={`text-caption ${f.status === "Overdue" ? "text-danger" : "text-fg-secondary"}`}>
                          {f.status === "Overdue"
                            ? `Venceu ${dueAtText(f.dueAt, timeZone).replace("até", "às")}`
                            : `Pagamento ${dueAtText(f.dueAt, timeZone)}`}
                        </p>
                      ) : null}
                      {notLaunched ? <p className="text-caption text-fg-secondary">A diária é lançada quando você fechar a rodada.</p> : null}
                    </div>

                    {actions.confirmRefund || actions.markPaid || hasMenu ? (
                      <div className="flex shrink-0 items-center gap-2">
                        {actions.confirmRefund ? (
                          <Button
                            className="!px-3 !text-label"
                            disabled={busy}
                            onClick={() =>
                              setConfirm({
                                title: `Confirmar devolução para ${row.name}?`,
                                message: `Você já devolveu ${formatMoney(f.amount)} para ${row.name}? A diária passa a "Devolvida".`,
                                confirmLabel: "Sim, devolvi",
                                run: () =>
                                  act(
                                    f.playerProfileId,
                                    () => api.updateMatchFee(groupId, f.matchId, f.playerProfileId, { amount: f.amount, status: "Refunded" }),
                                    `Devolução da diária de ${row.name} confirmada.`,
                                  ),
                              })
                            }
                          >
                            Confirmar devolução
                          </Button>
                        ) : actions.markPaid ? (
                          <Button
                            variant="secondary-compact"
                            className="!px-2.5"
                            disabled={busy}
                            onClick={() =>
                              act(
                                f.playerProfileId,
                                () => api.updateMatchFee(groupId, f.matchId, f.playerProfileId, { amount: f.amount, status: "Paid" }),
                                `Baixa manual da diária de ${row.name}.`,
                              )
                            }
                          >
                            Marcar pago
                          </Button>
                        ) : null}

                        {hasMenu ? (
                          <RowMenu label={`Mais ações da diária de ${row.name}`} disabled={busy}>
                            {actions.pix ? (
                              <Button
                                variant="secondary"
                                data-pix-trigger={`d:${f.playerProfileId}`}
                                disabled={busy}
                                onClick={() => {
                                  remember();
                                  openPix(f);
                                }}
                              >
                                {actions.sync ? "Ver QR Code Pix" : "Gerar Pix"}
                              </Button>
                            ) : null}
                            {actions.sync && f.latestPix ? (
                              <Button
                                variant="secondary"
                                disabled={busy}
                                onClick={() => act(f.playerProfileId, () => api.verifyPix(f.latestPix!.id), `Pix de ${row.name} sincronizado com o Mercado Pago.`)}
                              >
                                Sincronizar com MP
                              </Button>
                            ) : null}
                            {actions.exempt ? (
                              <Button
                                variant="ghost"
                                disabled={busy}
                                onClick={() =>
                                  setConfirm({
                                    title: `Isentar ${row.name} desta diária?`,
                                    message: `A diária de ${formatMoney(f.amount)} deixa de ser cobrada.`,
                                    confirmLabel: "Isentar",
                                    run: () =>
                                      act(
                                        f.playerProfileId,
                                        () => api.updateMatchFee(groupId, f.matchId, f.playerProfileId, { amount: f.amount, status: "Exempt" }),
                                        `${row.name} isento da diária.`,
                                      ),
                                  })
                                }
                              >
                                Isentar
                              </Button>
                            ) : null}
                            {actions.revertPending ? (
                              <Button
                                variant="ghost"
                                disabled={busy}
                                onClick={() =>
                                  setConfirm({
                                    title: `Voltar a diária de ${row.name} para pendente?`,
                                    message: "A baixa manual ou a isenção será desfeita.",
                                    confirmLabel: "Voltar a pendente",
                                    tone: "danger",
                                    run: () =>
                                      act(
                                        f.playerProfileId,
                                        () => api.updateMatchFee(groupId, f.matchId, f.playerProfileId, { amount: f.amount, status: "Pending" }),
                                        `Diária de ${row.name} voltou a pendente.`,
                                      ),
                                  })
                                }
                              >
                                {f.status === "Exempt" ? "Desfazer isenção" : "Desfazer baixa"}
                              </Button>
                            ) : null}
                          </RowMenu>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-caption text-fg-muted">
            Fontes de baixa: {PAYMENT_SOURCE_LABEL.Pix} (webhook ou verificação) e {PAYMENT_SOURCE_LABEL.Manual}. Multas são dispensadas
            com motivo e aparecem junto das diárias.
          </p>
        </>
      )}

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ""}
        confirmLabel={confirm?.confirmLabel ?? "Confirmar"}
        tone={confirm?.tone}
        busy={confirmBusy}
        onCancel={() => setConfirm(null)}
        onConfirm={runConfirm}
      >
        {confirm?.message}
      </ConfirmDialog>

      <ConfirmDialog
        open={waive !== null}
        title={waive ? `Dispensar multa de ${playerDisplayName(waive.fine.playerName)}?` : "Dispensar multa?"}
        confirmLabel="Dispensar multa"
        busy={waiveBusy}
        onCancel={() => setWaive(null)}
        onConfirm={sendWaive}
      >
        {waive ? (
          <div className="flex flex-col gap-2">
            <p>
              A multa de {formatMoney(waive.fine.amount)} deixa de ser cobrada e os Pix pendentes dela são cancelados. Informe o motivo
              (mínimo 3 caracteres).
            </p>
            <label htmlFor="motivo-dispensa" className="text-label text-fg-secondary">
              Motivo da dispensa
            </label>
            <textarea
              id="motivo-dispensa"
              rows={3}
              value={waive.reason}
              onChange={(e) => setWaive({ ...waive, reason: e.target.value, error: null })}
              className={inputClass}
            />
            {waive.error ? (
              <p role="alert" className="text-body text-danger">
                {waive.error}
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

// ---------- Transações Pix ----------

type ChargeFilter = "all" | "Pending" | "Approved" | "Expired";
const CHARGE_FILTERS: { id: ChargeFilter; label: string }[] = [
  { id: "all", label: "Todas" },
  { id: "Pending", label: "Ativas" },
  { id: "Approved", label: "Aprovadas" },
  { id: "Expired", label: "Expiradas" },
];

const CHARGE_KIND_LABEL: Record<string, string> = { Membership: "Mensalidade", MatchDay: "Diária", CancellationFine: "Multa" };
const CHARGE_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  Approved: { label: "Confirmado", tone: "success" },
  Pending: { label: "Aguardando", tone: "warning" },
  Expired: { label: "Expirado", tone: "danger" },
  Cancelled: { label: "Cancelado", tone: "info" },
};

function chargeWhen(charge: PixCharge, now: number, timeZone?: string) {
  if (isActivePix(charge, now)) {
    const minutes = Math.max(1, Math.ceil(remainingMs(charge.expiresAt, now) / 60_000));
    return `Expira em ${minutes} min`;
  }
  const at = charge.approvedAt ?? charge.createdAt;
  const date = new Date(at);
  return `${date.toLocaleDateString("pt-BR", { timeZone })} · ${date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone })}`;
}

/** `onGateway` precisa ser estável (ex.: o setter de um useState), pois entra nas dependências do carregamento. */
export function PixTransactionsPanel({ groupId, timeZone, onGateway }: { groupId: string; timeZone?: string; onGateway?: (g: GatewayStatus) => void }) {
  const [filter, setFilter] = useState<ChargeFilter>("all");
  const [data, setData] = useState<AdminPixOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const d = await api.pixOverview(groupId, filter === "all" ? {} : { status: filter });
    if (!d) {
      setData(null);
      setError("Não foi possível carregar as transações Pix.");
      return;
    }
    setData({ ...d, charges: asList(d.charges) });
    onGateway?.(d.gateway);
  }, [groupId, filter, onGateway]);

  useEffect(() => {
    setData(null);
    setError(null);
    load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar transações."));
  }, [load]);

  async function act(id: string, action: () => Promise<string>) {
    setBusy(id);
    setError(null);
    setNotice(null);
    try {
      const msg = await action();
      await load();
      setNotice(msg);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-danger/40 bg-danger-bg p-3 text-danger">
          <p className="flex items-center gap-2 text-body">
            <Icon name="warning" />
            {error}
          </p>
          <Button variant="ghost" onClick={() => load().catch(() => undefined)}>
            Tentar de novo
          </Button>
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-control border border-success/40 bg-success-bg px-3 py-2 text-body text-success">
          {notice}
        </p>
      ) : null}

      <ChipGroup label="Filtrar transações Pix">
        {CHARGE_FILTERS.map((option) => (
          <Chip key={option.id} active={filter === option.id} onClick={() => setFilter(option.id)}>
            {option.label}
          </Chip>
        ))}
      </ChipGroup>

      {!data ? (
        error ? null : <SkeletonCard lines={4} label="Carregando transações Pix" />
      ) : data.charges.length === 0 ? (
        <EmptyState icon="qr_code_2" title="Nenhuma cobrança Pix com esse filtro">
          As cobranças geradas para mensalidades, diárias e multas aparecem aqui.
        </EmptyState>
      ) : (
        <ul className="overflow-hidden rounded-card border border-line-subtle bg-card">
          {data.charges.map((c) => {
            const active = isActivePix(c, Date.now());
            const status = CHARGE_STATUS[c.status] ?? { label: c.status, tone: "info" as StatusTone };
            return (
              <li key={c.id} className="flex items-center gap-3 border-b border-line-subtle px-4 py-3 last:border-0">
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="break-words text-body-strong text-fg">
                    {playerDisplayName(c.playerName)} · {CHARGE_KIND_LABEL[c.kind] ?? c.kind}
                  </p>
                  <span className="text-caption tabular-nums text-fg-muted">{chargeWhen(c, Date.now(), timeZone)}</span>
                  <span className="break-words text-caption text-fg-muted">
                    {c.mpPaymentId ? `Provedor: ${c.mpPaymentId}` : "Sem id do provedor"}
                    {c.isSimulated ? " · simulado" : ""}
                  </span>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="font-display text-subtitle tabular-nums text-fg">{formatMoney(c.amount)}</span>
                  <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                </div>
                {active ? (
                  <div className="shrink-0">
                    <RowMenu label={`Mais ações da cobrança de ${playerDisplayName(c.playerName)}`} disabled={busy === c.id}>
                      <Button variant="secondary" disabled={busy === c.id} onClick={() => act(c.id, async () => (await api.verifyPix(c.id)).message)}>
                        Sincronizar com MP
                      </Button>
                      {c.isSimulated && data.gateway.mode === "Simulator" ? (
                        <Button
                          variant="ghost"
                          disabled={busy === c.id}
                          onClick={() => act(c.id, async () => (await api.simulateApprovePix(c.id)).message)}
                        >
                          Simular aprovação
                        </Button>
                      ) : null}
                    </RowMenu>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-subtitle text-fg">Valores do grupo</h2>
          <GatewayBadge gateway={data?.gateway ?? null} />
        </div>
        <StatGrid className="!rounded-control">
          <GroupValue label="MENSAL" value={data ? formatMoney(data.gateway.defaultMonthlyFee) : "—"} />
          <GroupValue label="DIÁRIA" value={data ? formatMoney(data.gateway.defaultMatchDayFee) : "—"} />
          <GroupValue label="PIX (MIN)" value={data ? String(data.gateway.pixExpirationMinutes) : "—"} />
        </StatGrid>
        <Button
          fullWidth
          icon="sync"
          loading={busy === "reconcile"}
          disabled={!data}
          onClick={() =>
            act("reconcile", async () => {
              const r = await api.reconcilePix(groupId);
              return `Conferidas ${r.checked}: ${r.approved} aprovadas, ${r.expired} expiradas, ${r.cancelled} canceladas, ${r.stillPending} pendentes${r.errors ? `, ${r.errors} com erro` : ""}.`;
            })
          }
        >
          Atualizar status Pix
        </Button>
      </Card>
    </div>
  );
}

function GroupValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 bg-card p-3">
      <Overline>{label}</Overline>
      <span className="break-words text-body-strong tabular-nums text-fg">{value}</span>
    </div>
  );
}
