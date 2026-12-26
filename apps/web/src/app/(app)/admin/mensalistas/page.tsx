"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { asList } from "@/components/admin/collections";
import { AdminPixPanel, GatewaySettingsCard, MatchFeesPanel, PixTransactionsPanel } from "@/components/admin/pix/PixAdmin";
import { TabRail } from "@/components/TabRail";
import { AdminShell } from "@/components/admin/AdminShell";
import { RowMenu } from "@/components/admin/RowMenu";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import {
  Avatar,
  Button,
  buttonClass,
  Card,
  Chip,
  ChipGroup,
  ConfirmDialog,
  EmptyState,
  Meter,
  SectionTitle,
  Select,
  Skeleton,
  SkeletonScreen,
  StatCard,
  StatGrid,
  STATUS_TEXT,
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
  { id: "mensalidades", label: "Mensais" },
  { id: "diarias", label: "Diárias" },
  { id: "pix", label: "Pix" },
  { id: "vinculos", label: "Vínculos" },
];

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
  const paymentGroups = useMemo(() => {
    const settled = sortedPayments.filter((p) => !isOpenPayment(p));
    return [
      { title: "Pendentes", items: sortedPayments.filter(isOpenPayment) },
      { title: settled.every((p) => p.status === "Paid") ? "Pagos" : "Pagos e isentos", items: settled },
    ].filter((g) => g.items.length > 0);
  }, [sortedPayments]);
  const visibleMembers = useMemo(() => (members ? filterMembers(members, memberQuery, memberFilter) : []), [members, memberQuery, memberFilter]);
  const label = period ? `${monthName(period.month)} de ${period.year}` : "";

  const periodSelect = (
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
  );

  return (
    // O AdminShell cuida da trilha, do título e dos módulos (10–12).
    <AdminShell moduleId="mensalistas" title="Mensalidades & Pix">
      <div className="flex flex-col gap-4">
        <TabRail label="Visão financeira" tabs={TABS} value={tab} onChange={setTab} idFor={(id) => `fin-tab-${id}`} controls={(id) => `fin-panel-${id}`} />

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
              {payments === null || !summary ? (
                error ? (
                  periodSelect
                ) : (
                  <>
                    <Card>{periodSelect}</Card>
                    <MensalidadesSkeleton />
                  </>
                )
              ) : summary.total === 0 ? (
                <>
                <Card>{periodSelect}</Card>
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
                </>
              ) : (
                <>
                  <Card tone="hero" className="flex flex-col gap-4">
                    {periodSelect}
                    <div className="flex flex-col gap-2">
                      <div className="flex items-end justify-between gap-3">
                        <p className="text-body text-fg-muted">
                          <span className="font-display text-display-card tabular-nums text-fg">{summary.paid}</span> de {summary.total} pagos
                        </p>
                        <span className="font-display text-subtitle tabular-nums text-fg-secondary">{Math.round((summary.paid / summary.total) * 100)}%</span>
                      </div>
                      <Meter value={summary.paid} max={summary.total} barClassName="bg-success" />
                    </div>
                    <StatGrid columns={2} className="!rounded-control">
                      <StatCard label="Recebido" value={formatMoney(summary.received)} />
                      <StatCard label="Pendente" value={formatMoney(pendingAmount)} />
                    </StatGrid>
                    <Button fullWidth icon="notifications_active" loading={busyId === "reminder"} disabled={pendingPayments.length === 0} onClick={chargePending}>
                      Cobrar pendentes ({pendingPayments.length})
                    </Button>
                  </Card>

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

                  {paymentGroups.map((g) => (
                    <section key={g.title} aria-label={g.title} className="flex flex-col gap-3">
                      <SectionTitle aside={String(g.items.length)}>{g.title}</SectionTitle>
                      <ul className="overflow-hidden rounded-card border border-line-subtle bg-card">
                        {g.items.map((p) => (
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
                    </section>
                  ))}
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
                <SectionTitle>Vínculos de mensalistas</SectionTitle>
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
                        className="flex items-center gap-3 border-b border-line-subtle px-4 py-3 last:border-0"
                      >
                        <Avatar name={name} />
                        <div className="min-w-0 flex-1">
                          <p id={`vinculo-${m.id}`} className="break-words text-body-strong text-fg">
                            {name}
                          </p>
                          <p className="text-caption text-fg-muted">
                            <span className={active ? "text-success" : "text-fg-secondary"}>{MEMBER_STATUS_LABEL[m.status] ?? m.status}</span> · desde{" "}
                            {new Date(m.startedAt).toLocaleDateString("pt-BR")}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {active ? (
                            <Button
                              variant="secondary-compact"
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
                              variant="secondary-compact"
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
  const open = isOpenPayment(p);
  const hasSecondary = actions.pix || actions.sync || actions.revertPending || actions.exempt;
  return (
    <li
      data-pix-item={`m:${p.id}`}
      tabIndex={-1}
      aria-labelledby={`mensalidade-${p.id}`}
      className="border-b border-line-subtle py-3 pl-4 pr-3 last:border-0"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p id={`mensalidade-${p.id}`} className="break-words text-body-strong text-fg">
            {name}
          </p>
          <p className="text-caption tabular-nums text-fg-muted">
            {formatMoney(p.amount)}
            {/* "Pendente" já é o título da seção: visível só o que foge dela (atrasado, isento). */}
            <span className={p.status === "Pending" ? "sr-only" : undefined}>
              {" · "}
              <span className={STATUS_TEXT[PAYMENT_TONE[p.status] ?? "info"]}>{PAYMENT_STATUS_LABEL[p.status] ?? p.status}</span>
            </span>
            {p.paidAt ? ` em ${new Date(p.paidAt).toLocaleDateString("pt-BR", { timeZone })}` : ""}
          </p>
          {open || p.latestPix ? (
            <p className="text-caption text-fg-muted">{pixSummaryText(p.latestPix, p.paymentSource, Date.now(), timeZone)}</p>
          ) : null}
        </div>
        {actions.markPaid || hasSecondary ? (
          <div className="flex shrink-0 items-center gap-2">
            {actions.markPaid ? (
              <Button variant="secondary-compact" className="!px-2.5" disabled={busy} onClick={() => onSet("Paid", `Pagamento de ${name} registrado.`)}>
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
 * Financeiro carregando (aba Mensais): resumo em dois cartões, ação de cobrança e
 * linhas de mensalidade no mesmo formato de `PaymentRow` — sem o card genérico de linhas.
 */
function MensalidadesSkeleton() {
  return (
    <SkeletonScreen label="Carregando mensalidades" className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 rounded-card border border-line-subtle bg-card p-4">
        <Skeleton className="h-7 w-32" />
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-control border border-line-subtle bg-line-subtle">
          {[0, 1].map((i) => (
            <div key={i} data-skeleton-summary className="flex min-w-0 flex-col gap-2 bg-card p-3">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-6 w-24 max-w-full" />
            </div>
          ))}
        </div>
        <Skeleton className="h-11 w-full" rounded="rounded-full" />
      </div>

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
