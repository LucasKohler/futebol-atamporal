"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { asList } from "@/components/admin/collections";
import { AdminPixPanel, GatewaySettingsCard, MatchFeesPanel, PixTransactionsPanel } from "@/components/admin/pix/PixAdmin";
import { AdminShell } from "@/components/admin/AdminShell";
import { RowMenu } from "@/components/admin/RowMenu";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import {
  Button,
  buttonClass,
  Chip,
  ChipGroup,
  ConfirmDialog,
  EmptyState,
  Select,
  Skeleton,
  SkeletonScreen,
  StatCard,
  StatusBadge,
  type StatusTone,
} from "@/components/ui";
import {
  filterMembers,
  formatMoney,
  isOpenPayment,
  MEMBER_FILTERS,
  MEMBER_STATUS_LABEL,
  PAYMENT_STATUS_LABEL,
  recentPeriods,
  summarizePayments,
  type MemberFilter,
} from "@/lib/adminFilters";
import { api, GatewayStatus, MonthlyMember, Payment, PixCharge } from "@/lib/api";
import { newIdempotencyKey } from "@/lib/notifications";
import { obligationActions, pixSummaryText } from "@/lib/pix";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { usePixFocusReturn } from "@/components/pix/usePixFocusReturn";
import { groupPeriod, monthName, type Period } from "@/lib/season";
import { useSession } from "@/lib/useSession";

type Tab = "mensalidades" | "diarias" | "pix" | "vinculos";

const TABS: { id: Tab; label: string }[] = [
  { id: "mensalidades", label: "Cobranças mensais" },
  { id: "diarias", label: "Diárias" },
  { id: "pix", label: "Pix" },
  { id: "vinculos", label: "Vínculos" },
];

/** Chips do segmentado financeiro: ativo em dourado escuro, inativo em surface (Stitch 10). */
function tabChipClass(active: boolean) {
  return [
    "press inline-flex min-h-touch items-center rounded-full border px-3 text-label transition-colors duration-fast ease-standard",
    active
      ? "border-action/40 bg-selected text-fg-brand"
      : "border-line-subtle bg-card text-fg-secondary hover:bg-raised hover:text-fg",
    focusRing,
  ].join(" ");
}

const PAYMENT_TONE: Record<string, StatusTone> = { Paid: "success", Pending: "warning", Overdue: "danger", Exempt: "info", Cancelled: "info" };

const samePeriod = (a: Period, b: Period) => a.year === b.year && a.month === b.month;
const periodKey = (p: Period) => `${p.year}-${p.month}`;

type ConfirmState = {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: "primary" | "danger";
  run: () => Promise<void>;
};

/**
 * Financeiro do admin: mensalidades por competência, diárias/multas da rodada e transações Pix.
 * Rota mantida em /admin/mensalistas por compatibilidade; notas e apelidos ficam em Elenco & Notas.
 */
export default function MensalidadesPage() {
  const { group, isAdmin } = useSession();
  const current = useMemo(() => (group ? groupPeriod(new Date(), group.timeZoneId) : null), [group]);
  const [period, setPeriod] = useState<Period | null>(null);
  const [tab, setTab] = useState<Tab>("mensalidades");
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [members, setMembers] = useState<MonthlyMember[] | null>(null);
  const [gateway, setGateway] = useState<GatewayStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pixOpen, setPixOpen] = useState<{ paymentId: string; name: string; charge: PixCharge } | null>(null);
  const [memberQuery, setMemberQuery] = useState("");
  const [memberFilter, setMemberFilter] = useState<MemberFilter>("active");
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const { remember, restore } = usePixFocusReturn();

  useEffect(() => {
    if (current && !period) setPeriod(current);
  }, [current, period]);

  useEffect(() => {
    if (!group || !isAdmin) return;
    // Falha aqui não bloqueia a baixa manual: o selo fica em "verificando".
    api.paymentSettings(group.id).then(setGateway).catch(() => undefined);
  }, [group, isAdmin]);

  const loadPayments = useCallback(
    async (p: Period) => {
      if (!group || !current) return;
      // Mês corrente: abre a competência como antes (gera as cobranças pendentes dos ativos, idempotente).
      if (samePeriod(p, current)) await api.ensurePeriod(group.id, p.year, p.month);
      setPayments(asList(await api.listPayments(group.id, p.year, p.month)));
    },
    [group, current],
  );

  const loadMembers = useCallback(async () => {
    if (!group) return;
    setMembers(asList(await api.listMembers(group.id)));
  }, [group]);

  useEffect(() => {
    if (!group || !isAdmin || !period) return;
    setPayments(null);
    setError(null);
    loadPayments(period).catch((e) => setError(e instanceof Error ? e.message : "Não foi possível carregar as mensalidades."));
  }, [group, isAdmin, period, loadPayments]);

  useEffect(() => {
    if (!group || !isAdmin) return;
    loadMembers().catch((e) => setError(e instanceof Error ? e.message : "Não foi possível carregar os vínculos."));
  }, [group, isAdmin, loadMembers]);

  async function act(id: string, action: () => Promise<unknown>, success: string, reload: () => Promise<void>) {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await action();
      await reload();
      setNotice(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar.");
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

  function onTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = -1;
    if (e.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setTab(TABS[next].id);
    tabRefs.current[TABS[next].id]?.focus();
  }

  /** Admin gera/vê o Pix da mensalidade para enviar ao jogador (mesma rota do jogador; a API autoriza admin). */
  async function openPix(paymentId: string, name: string) {
    setBusyId(paymentId);
    setError(null);
    try {
      setPixOpen({ paymentId, name, charge: await api.createMembershipPix(paymentId) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível gerar o Pix.");
      if (period) await loadPayments(period).catch(() => undefined);
    } finally {
      setBusyId(null);
    }
  }

  async function chargePending() {
    if (!group) return;
    setBusyId("reminder");
    setError(null);
    setNotice(null);
    try {
      const campaign = await api.adminQuickReminder(group.id, { kind: "PaymentReminder" }, newIdempotencyKey());
      setNotice(
        `Lembrete de pagamento enviado: ${campaign.recipientCount} pessoa(s) no app e ${campaign.pushDeviceCount} aparelho(s) na fila de push.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível enviar o lembrete de pagamento.");
    } finally {
      setBusyId(null);
    }
  }

  const options = useMemo(() => (current ? recentPeriods(current, 12) : []), [current]);
  const summary = useMemo(() => (payments ? summarizePayments(payments) : null), [payments]);
  const pendingPayments = useMemo(() => [...(payments ?? [])].filter(isOpenPayment), [payments]);
  const pendingAmount = useMemo(() => pendingPayments.reduce((sum, p) => sum + p.amount, 0), [pendingPayments]);
  const sortedPayments = useMemo(
    () => [...(payments ?? [])].sort((a, b) => playerDisplayName(a.playerName).localeCompare(playerDisplayName(b.playerName), "pt-BR")),
    [payments],
  );
  const visibleMembers = useMemo(() => (members ? filterMembers(members, memberQuery, memberFilter) : []), [members, memberQuery, memberFilter]);
  const activeMembers = members?.filter((m) => m.status === "Active").length ?? 0;
  const label = period ? `${monthName(period.month)} de ${period.year}` : "";

  return (
    // O AdminShell cuida da trilha, do título e dos módulos (10–12).
    <AdminShell moduleId="mensalistas" title="Mensalidades & Pix">
      <div className="flex flex-col gap-4">
        <div role="tablist" aria-label="Visão financeira" className="flex flex-wrap gap-2">
          {TABS.map((t, index) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[t.id] = el;
                }}
                type="button"
                role="tab"
                id={`fin-tab-${t.id}`}
                aria-selected={active}
                aria-controls={`fin-panel-${t.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={(e) => onTabKeyDown(e, index)}
                className={tabChipClass(active)}
              >
                {t.label}
                {t.id === "vinculos" && members ? <span className="ml-1">({activeMembers})</span> : null}
              </button>
            );
          })}
        </div>

        {error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-danger/40 bg-danger-bg p-3 text-danger">
            <p className="flex items-center gap-2 text-body">
              <Icon name="warning" />
              {error}
            </p>
            <Button variant="ghost" onClick={() => setError(null)}>
              Fechar aviso
            </Button>
          </div>
        ) : null}
        {notice ? (
          <p role="status" className="rounded-control border border-success/40 bg-success-bg px-3 py-2 text-body text-success">
            {notice}
          </p>
        ) : null}

        <div id={`fin-panel-${tab}`} role="tabpanel" aria-labelledby={`fin-tab-${tab}`} className="focus-visible:outline-none">
          {tab === "mensalidades" ? (
            <div className="flex flex-col gap-4">
              <div className="sm:max-w-xs">
                <Select
                  id="competencia"
                  label="Competência"
                  value={period ? periodKey(period) : ""}
                  onChange={(e) => {
                    const [y, m] = e.target.value.split("-").map(Number);
                    setPeriod({ year: y, month: m });
                  }}
                >
                  {options.map((o) => (
                    <option key={periodKey(o)} value={periodKey(o)}>
                      {monthName(o.month)} de {o.year}
                      {current && samePeriod(o, current) ? " (atual)" : ""}
                    </option>
                  ))}
                </Select>
              </div>

              {payments === null || !summary ? (
                error ? null : <MensalidadesSkeleton />
              ) : summary.total === 0 ? (
                <EmptyState icon="calendar_month" title={`Nenhuma cobrança em ${label}`}>
                  <div className="flex flex-col items-center gap-3">
                    <p>
                      {period && current && samePeriod(period, current)
                        ? "Não há mensalistas ativos: torne jogadores mensalistas em Elenco & Notas."
                        : "A competência ainda não foi aberta."}
                    </p>
                    {period && current && !samePeriod(period, current) ? (
                      <Button
                        onClick={() =>
                          setConfirm({
                            title: `Abrir competência de ${label}?`,
                            message: "Gera uma cobrança pendente para cada mensalista ativo hoje.",
                            confirmLabel: "Abrir competência",
                            run: () =>
                              act("period", () => api.ensurePeriod(group!.id, period.year, period.month), `Competência de ${label} aberta.`, () =>
                                loadPayments(period),
                              ),
                          })
                        }
                      >
                        Abrir competência de {label}
                      </Button>
                    ) : null}
                  </div>
                </EmptyState>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <StatCard
                      label="Pagos"
                      value={
                        <span className="flex flex-col">
                          <span>{summary.paid}</span>
                          <span className="font-sans text-caption font-normal text-fg-muted">de {summary.total} mensalistas</span>
                        </span>
                      }
                    />
                    <StatCard
                      label="Pendentes"
                      value={
                        <span className="flex flex-col">
                          <span>{summary.open}</span>
                          <span className="font-sans text-caption font-normal text-warning">{formatMoney(pendingAmount)} previstos</span>
                        </span>
                      }
                    />
                  </div>

                  <Button fullWidth icon="notifications_active" loading={busyId === "reminder"} disabled={pendingPayments.length === 0} onClick={chargePending}>
                    Cobrar pendentes ({pendingPayments.length})
                  </Button>

                  {pixOpen ? (
                    <AdminPixPanel
                      title={`Pix da mensalidade · ${pixOpen.name}`}
                      charge={pixOpen.charge}
                      onClose={() => {
                        const key = `m:${pixOpen.paymentId}`;
                        setPixOpen(null);
                        restore(key);
                        loadPayments(period!).catch(() => undefined); // botão passa a "Ver QR Code Pix"
                      }}
                      onSettled={() => loadPayments(period!).catch(() => undefined)}
                      onRegenerate={() => openPix(pixOpen.paymentId, pixOpen.name)}
                    />
                  ) : null}

                  <ul className="overflow-hidden rounded-card border border-line-subtle bg-card">
                    {sortedPayments.map((p) => (
                      <PaymentRow
                        key={p.id}
                        payment={p}
                        timeZone={group?.timeZoneId}
                        busy={busyId === p.id}
                        onAsk={setConfirm}
                        onPix={() => {
                          remember();
                          openPix(p.id, playerDisplayName(p.playerName));
                        }}
                        onSync={() =>
                          p.latestPix &&
                          act(
                            p.id,
                            () => api.verifyPix(p.latestPix!.id),
                            `Pix de ${playerDisplayName(p.playerName)} sincronizado com o Mercado Pago.`,
                            () => loadPayments(period!),
                          )
                        }
                        onSet={(status, success) =>
                          act(
                            p.id,
                            () => api.upsertPayment(group!.id, p.monthlyMembershipId, p.billingPeriodId, p.amount, status),
                            success,
                            () => loadPayments(period!),
                          )
                        }
                      />
                    ))}
                  </ul>
                </>
              )}
            </div>
          ) : tab === "diarias" ? (
            group ? <MatchFeesPanel groupId={group.id} timeZone={group.timeZoneId} /> : null
          ) : tab === "pix" ? (
            group ? <PixTransactionsPanel groupId={group.id} timeZone={group.timeZoneId} onGateway={setGateway} /> : null
          ) : (
            <div className="flex flex-col gap-4">
              {group ? <GatewaySettingsCard groupId={group.id} gateway={gateway} onSaved={setGateway} /> : null}

              <div className="flex flex-col gap-1">
                <h2 className="text-title text-fg">Vínculos de mensalistas</h2>
                <p className="text-body text-fg-muted">Quem paga mensalidade em vez de diária por rodada.</p>
              </div>

              <div className="flex flex-col gap-3">
                <div className="relative">
                  <label htmlFor="busca-vinculo" className="sr-only">
                    Buscar vínculo
                  </label>
                  <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted" />
                  <input
                    id="busca-vinculo"
                    type="search"
                    autoComplete="off"
                    placeholder="Nome ou apelido"
                    value={memberQuery}
                    onChange={(e) => setMemberQuery(e.target.value)}
                    className={`min-h-touch w-full rounded-full border border-line-subtle bg-card py-2 pl-10 pr-4 text-body text-fg placeholder:text-fg-placeholder focus:border-action ${focusRing}`}
                  />
                </div>
                <ChipGroup label="Filtrar vínculos">
                  {MEMBER_FILTERS.map((option) => (
                    <Chip
                      key={option.id}
                      active={memberFilter === option.id}
                      count={
                        members
                          ? option.id === "all"
                            ? members.length
                            : option.id === "active"
                              ? members.filter((m) => m.status === "Active").length
                              : members.filter((m) => m.status !== "Active").length
                          : undefined
                      }
                      onClick={() => setMemberFilter(option.id)}
                    >
                      {option.label}
                    </Chip>
                  ))}
                </ChipGroup>
              </div>

              {members === null ? (
                error ? null : <VinculosSkeleton />
              ) : visibleMembers.length === 0 ? (
                <EmptyState icon="group" title={members.length === 0 ? "Nenhum mensalista cadastrado" : "Nenhum vínculo com esses critérios"}>
                  <Link href="/admin/elenco" className={buttonClass("secondary")}>
                    Tornar jogadores mensalistas em Elenco & Notas
                  </Link>
                </EmptyState>
              ) : (
                <ul className="overflow-hidden rounded-card border border-line-subtle bg-card">
                  {visibleMembers.map((m) => {
                    const name = playerDisplayName(m.displayName);
                    const active = m.status === "Active";
                    return (
                      <li
                        key={m.id}
                        aria-labelledby={`vinculo-${m.id}`}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle p-4 last:border-0"
                      >
                        <div className="min-w-0">
                          <p id={`vinculo-${m.id}`} className="break-words text-body-strong text-fg">
                            {name}
                          </p>
                          <p className="text-caption text-fg-muted">Desde {new Date(m.startedAt).toLocaleDateString("pt-BR")}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge tone={active ? "success" : "info"}>{MEMBER_STATUS_LABEL[m.status] ?? m.status}</StatusBadge>
                          {active ? (
                            <Button
                              variant="secondary"
                              disabled={busyId === m.id}
                              onClick={() =>
                                setConfirm({
                                  title: `Desativar ${name}?`,
                                  message: "O vínculo deixa de gerar mensalidade; o histórico financeiro é mantido.",
                                  confirmLabel: "Desativar",
                                  tone: "danger",
                                  run: () =>
                                    act(
                                      m.id,
                                      () => api.setMemberStatus(group!.id, m.id, "Inactive"),
                                      `${name} desativado.`,
                                      async () => {
                                        await loadMembers();
                                      },
                                    ),
                                })
                              }
                            >
                              Desativar
                            </Button>
                          ) : (
                            <Button
                              variant="secondary"
                              disabled={busyId === m.id}
                              onClick={() =>
                                act(
                                  m.id,
                                  () => api.setMemberStatus(group!.id, m.id, "Active"),
                                  `${name} reativado.`,
                                  async () => {
                                    await loadMembers();
                                    if (period) await loadPayments(period);
                                  },
                                )
                              }
                            >
                              Reativar
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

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
    </AdminShell>
  );
}

function PaymentRow({
  payment: p,
  busy,
  onSet,
  onPix,
  onSync,
  onAsk,
  timeZone,
}: {
  payment: Payment;
  busy: boolean;
  onSet: (status: string, success: string) => Promise<void>;
  onPix: () => void;
  onSync: () => void;
  onAsk: (state: ConfirmState) => void;
  timeZone?: string;
}) {
  const name = playerDisplayName(p.playerName);
  const actions = obligationActions(p.status, p.paymentSource, p.latestPix, Date.now());
  const hasSecondary = actions.pix || actions.sync || actions.revertPending || actions.exempt;
  return (
    <li
      data-pix-item={`m:${p.id}`}
      tabIndex={-1}
      aria-labelledby={`mensalidade-${p.id}`}
      className="border-b border-line-subtle p-4 last:border-0"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p id={`mensalidade-${p.id}`} className="break-words text-body-strong text-fg">
              {name}
            </p>
            <StatusBadge tone={PAYMENT_TONE[p.status] ?? "info"}>{PAYMENT_STATUS_LABEL[p.status] ?? p.status}</StatusBadge>
          </div>
          <p className="text-caption tabular-nums text-fg-muted">
            {formatMoney(p.amount)}
            {p.paidAt ? ` · pago em ${new Date(p.paidAt).toLocaleDateString("pt-BR", { timeZone })}` : ""}
          </p>
          <p className="text-caption text-fg-muted">{pixSummaryText(p.latestPix, p.paymentSource, Date.now(), timeZone)}</p>
        </div>
        {actions.markPaid || hasSecondary ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {actions.markPaid ? (
              <Button variant="secondary" disabled={busy} onClick={() => onSet("Paid", `Pagamento de ${name} registrado.`)}>
                Marcar pago
              </Button>
            ) : null}
            {hasSecondary ? (
              <RowMenu label={`Mais ações da mensalidade de ${name}`} disabled={busy}>
                {actions.pix ? (
                  <Button variant="secondary" data-pix-trigger={`m:${p.id}`} disabled={busy} onClick={onPix}>
                    {actions.sync ? "Ver QR Code Pix" : "Gerar Pix"}
                  </Button>
                ) : null}
                {actions.sync ? (
                  <Button variant="secondary" disabled={busy} onClick={onSync}>
                    Sincronizar com MP
                  </Button>
                ) : null}
                {/* Pago via Pix é definitivo na tela (o dinheiro entrou no Mercado Pago); a API também recusa com 409. */}
                {actions.revertPending ? (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      onAsk({
                        title: `Voltar ${name} para pendente?`,
                        message: `A baixa manual de ${formatMoney(p.amount)} será desfeita.`,
                        confirmLabel: "Voltar a pendente",
                        tone: "danger",
                        run: async () => onSet("Pending", `${name} voltou para pendente.`),
                      })
                    }
                  >
                    Voltar a pendente
                  </Button>
                ) : null}
                {actions.exempt ? (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      onAsk({
                        title: `Isentar ${name} em ${p.periodLabel}?`,
                        message: "A mensalidade deixa de ser cobrada nesta competência.",
                        confirmLabel: "Isentar",
                        run: async () => onSet("Exempt", `${name} isento em ${p.periodLabel}.`),
                      })
                    }
                  >
                    Isentar
                  </Button>
                ) : null}
              </RowMenu>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

/**
 * Financeiro carregando (aba Cobranças mensais): resumo em dois cartões, ação de cobrança e
 * linhas de mensalidade no mesmo formato de `PaymentRow` — sem o card genérico de linhas.
 */
function MensalidadesSkeleton() {
  return (
    <SkeletonScreen label="Carregando mensalidades" className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        {[0, 1].map((i) => (
          <div
            key={i}
            data-skeleton-summary
            className="flex min-w-0 flex-col gap-1 rounded-control border border-line-subtle bg-card p-3"
          >
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-10" />
            <Skeleton className="h-4 w-24 max-w-full" />
          </div>
        ))}
      </div>

      <Skeleton className="h-11 w-full" rounded="rounded-control" />

      <ul className="overflow-hidden rounded-card border border-line-subtle bg-card">
        {Array.from({ length: 5 }, (_, i) => (
          <li
            key={i}
            data-skeleton-row
            className="flex items-start justify-between gap-3 border-b border-line-subtle p-4 last:border-0"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-4 w-32 max-w-full" />
                <Skeleton className="h-6 w-20" rounded="rounded-badge" />
              </div>
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-40 max-w-full" />
            </div>
            <Skeleton className="h-9 w-24 shrink-0" rounded="rounded-control" />
          </li>
        ))}
      </ul>
    </SkeletonScreen>
  );
}

/** Aba Vínculos carregando: lista de mensalistas no formato final (nome, desde, selo e ação). */
function VinculosSkeleton() {
  return (
    <SkeletonScreen label="Carregando vínculos" className="flex flex-col">
      <ul className="overflow-hidden rounded-card border border-line-subtle bg-card">
        {Array.from({ length: 4 }, (_, i) => (
          <li
            key={i}
            data-skeleton-row
            className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle p-4 last:border-0"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <Skeleton className="h-4 w-32 max-w-full" />
              <Skeleton className="h-3 w-24" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-6 w-20" rounded="rounded-badge" />
              <Skeleton className="h-9 w-20" rounded="rounded-control" />
            </div>
          </li>
        ))}
      </ul>
    </SkeletonScreen>
  );
}
