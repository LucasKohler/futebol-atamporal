"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { MatchControls } from "@/components/admin/MatchControls";
import { RoundStepper } from "@/components/admin/RoundStepper";
import { focusRing } from "@/components/admin/ui";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Button, ButtonPair, Card, ScreenTitle, Sheet, SkeletonCard, StatCard, StatusBadge, type StatusTone } from "@/components/ui";
import { formatMoney, summarizePayments } from "@/lib/adminFilters";
import { ADMIN_MODULES, sortAdminModules } from "@/lib/adminModules";
import { AdminPixOverview, api, Draw, GroupPlayer, MatchDetail, Payment } from "@/lib/api";
import { buildWhatsAppSummary } from "@/lib/matchSummary";
import { deriveRoundStep } from "@/lib/roundStep";
import { groupPeriod } from "@/lib/season";
import { buildTeamsSummary } from "@/lib/teams";
import { useSession } from "@/lib/useSession";

type HubData = {
  match: MatchDetail | null;
  draw: Draw | null;
  players: GroupPlayer[] | null;
  payments: Payment[] | null;
  pix: AdminPixOverview | null;
  period: { year: number; month: number };
};

const TRANSITION_NOTICE: Record<string, string> = {
  RegistrationOpen: "Inscrições abertas.",
  InProgress: "Partida iniciada. O elenco está congelado.",
  AwaitingClose: "Partida aguardando a súmula.",
};

type ModuleRow = { id: string; title: string; description: string; href: string; icon: IconName };

/** Atalhos que não estão no registro (telas de apoio da lista). */
const EXTRA_MODULES: ModuleRow[] = [
  {
    id: "aberturas",
    title: "Aberturas da lista",
    description: "Abertura automática, vagas e multa",
    href: "/admin/aberturas",
    icon: "event",
  },
  {
    id: "fila",
    title: "Reordenar fila",
    description: "Ordem da fila de espera e promoções",
    href: "/admin/fila",
    icon: "swap_vert",
  },
];

/** Módulos do grupo na mesma ordem do menu, com os atalhos da lista no fim. */
const MODULES: ModuleRow[] = [
  ...sortAdminModules(ADMIN_MODULES).map((m) => ({ id: m.id, title: m.title, description: m.description, href: m.href, icon: m.icon })),
  ...EXTRA_MODULES,
];

/** "qui., 20:00" no fuso do grupo. */
function matchWhen(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Data a confirmar";
  const weekday = date.toLocaleDateString("pt-BR", { weekday: "short", timeZone });
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone });
  return `${weekday}, ${time}`;
}

/** Valor em reais com espaço normal (o Intl usa espaço não separável). */
function money(value: number): string {
  return formatMoney(value).replace(/\u00a0/g, " ");
}

/** Selo do estado da partida, com texto que diz o estado (a cor não é a única pista). */
function matchBadge(status: string): { label: string; tone: StatusTone } {
  switch (status) {
    case "Draft":
      return { label: "Lista não aberta", tone: "info" };
    case "RegistrationOpen":
      return { label: "Lista aberta", tone: "success" };
    case "RegistrationClosed":
      return { label: "Lista fechada", tone: "warning" };
    case "Drawn":
      return { label: "Times sorteados", tone: "brand" };
    case "InProgress":
      return { label: "Em andamento", tone: "warning" };
    case "AwaitingClose":
      return { label: "Aguardando súmula", tone: "warning" };
    case "Completed":
      return { label: "Concluída", tone: "info" };
    case "Cancelled":
      return { label: "Cancelada", tone: "danger" };
    default:
      return { label: status, tone: "info" };
  }
}

/** Valor grande + linha de apoio dentro do StatCard. */
function statValue(value: string, hint?: string): ReactNode {
  return (
    <span className="flex flex-col gap-1">
      <span className="tabular-nums">{value}</span>
      {hint ? <span className="font-sans text-caption font-normal text-fg-secondary">{hint}</span> : null}
    </span>
  );
}

/** Central de comando do admin: etapa da rodada com o próximo passo, indicadores e módulos. */
export default function AdminHubPage() {
  const { group, isAdmin } = useSession();
  const [data, setData] = useState<HubData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    if (!group) return;
    setError(null);
    const period = groupPeriod(new Date(), group.timeZoneId);
    const match = await api.upcomingMatch(group.id);
    // Indicadores secundários não derrubam o hub: falha vira "indisponível".
    const [draw, players, payments, pix] = await Promise.all([
      match ? api.getDraw(match.match.id).catch(() => null) : Promise.resolve(null),
      api.listPlayers(group.id).catch(() => null),
      // Só leitura: não abre a competência (abrir gera cobranças; isso fica na tela de Mensalidades).
      api.listPayments(group.id, period.year, period.month).catch(() => null),
      api.pixOverview(group.id).catch(() => null),
    ]);
    setData({ match, draw, players, payments, pix, period });
  }, [group]);

  useEffect(() => {
    if (!group || !isAdmin) return;
    load().catch((e) => setError(e instanceof Error ? e.message : "Não foi possível carregar a central."));
  }, [group, isAdmin, load]);

  async function transition(to: string, success?: string) {
    if (!data?.match) return;
    const id = data.match.match.id;
    await runMatch(() => api.transitionMatch(id, to), success ?? TRANSITION_NOTICE[to] ?? "Partida atualizada.");
  }

  async function runMatch(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      await load();
      setNotice(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao atualizar a partida.");
      await load().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  async function copySummary() {
    if (!data?.match) return;
    const teams = data.draw && data.draw.status === "Confirmed" && !data.draw.rosterChanged ? buildTeamsSummary(data.draw) : null;
    const text = buildWhatsAppSummary(data.match, {
      link: `${window.location.origin}/partida`,
      now: new Date(),
      timeZone: group?.timeZoneId ?? "America/Sao_Paulo",
      teams,
    });
    try {
      await navigator.clipboard.writeText(text);
      setError(null);
      setNotice("Resumo copiado. Cole no grupo do WhatsApp.");
    } catch {
      setNotice(null);
      setError("Não foi possível copiar o resumo automaticamente. Abra a tela da partida para copiar o texto.");
    }
  }

  const step = data
    ? deriveRoundStep({ status: data.match?.match.status ?? null, confirmedCount: data.match?.match.confirmedCount ?? 0, draw: data.draw })
    : null;
  const badge = data?.match ? matchBadge(data.match.match.status) : null;

  return (
    <AdminShell title="" hideNav>
      <div className="flex flex-col gap-8">
        <header>
          <ScreenTitle overline="PAINEL DO ADMIN" title="CENTRAL DO" highlight="ADMIN" highlightBrand />
        </header>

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
          <div role="status" className="flex items-center gap-2 rounded-card border border-success/40 bg-success-bg p-3 text-body text-success">
            <Icon name="check_circle" />
            {notice}
          </div>
        ) : null}

        {!data ? (
          error ? null : <SkeletonCard lines={4} label="Carregando a rodada" />
        ) : (
          <>
            <Card as="section" tone="hero" aria-labelledby="partida-titulo" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 id="partida-titulo" className="text-subtitle text-fg">
                    {data.match ? data.match.match.title?.trim() || "Pelada" : "Partida da rodada"}
                  </h2>
                  <p className="text-caption text-fg-muted">
                    {data.match ? `${matchWhen(data.match.match.startsAt, group?.timeZoneId)} · ${data.match.match.location}` : "Nenhuma partida aberta no momento."}
                  </p>
                </div>
                {badge ? <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge> : null}
              </div>

              {step ? <RoundStepper state={step} onTransition={(to) => transition(to)} busy={busy} /> : null}

              {data.match ? (
                <ButtonPair className="border-t border-line-subtle pt-4">
                  <Button variant="secondary-compact" icon="content_copy" onClick={() => copySummary().catch(() => undefined)}>
                    Copiar resumo
                  </Button>
                  <Button variant="secondary-compact" icon="tune" onClick={() => setEditing(true)}>
                    Editar partida
                  </Button>
                </ButtonPair>
              ) : null}
            </Card>

            <Indicators data={data} />

            <Modules />
          </>
        )}
      </div>

      {editing && data?.match ? (
        <Sheet title="Editar partida" subtitle={data.match.match.title || undefined} onClose={() => setEditing(false)}>
          <MatchControls
            match={data.match.match}
            busy={busy}
            onTransition={(to, success) => transition(to, success)}
            onUpdate={(body) => {
              const id = data.match!.match.id;
              return runMatch(() => api.updateMatch(id, body), "Dados da partida salvos.");
            }}
          />
        </Sheet>
      ) : null}
    </AdminShell>
  );
}

function Indicators({ data }: { data: HubData }) {
  const match = data.match?.match;
  const players = data.players;
  const pay = data.payments ? summarizePayments(data.payments) : null;
  const goalkeepers = players?.filter((p) => p.canPlayGoalkeeper).length ?? 0;
  const monthly = players?.filter((p) => p.isMonthlyMember).length ?? 0;
  const pending = pay ? Math.max(0, pay.expected - pay.received) : 0;
  const monthlyValue = pay === null || pay.total === 0 ? "—" : `${pay.paid}/${pay.total}`;
  const monthlyHint = pay === null ? "Indisponível" : pay.total === 0 ? "Nenhuma cobrança no mês" : pay.open > 0 ? `${money(pending)} pendente` : "Tudo em dia";
  // No Stitch o estado do simulador fica como apoio da diária, não como selo no topo.
  const simulated = Boolean(data.pix?.gateway.isSimulated || data.pix?.gateway.mode === "Simulator");
  const matchDayHint = !data.pix ? "Pix indisponível" : simulated ? "Modo simulador" : "por jogador avulso";

  return (
    <section aria-label="Indicadores da rodada" className="grid grid-cols-2 gap-3">
      <StatCard
        label="Vagas"
        value={statValue(match ? `${match.confirmedCount}/${match.playerLimit}` : "—", match ? `${match.waitlistCount} na fila` : "Sem partida aberta")}
      />
      <StatCard label="Elenco ativo" value={statValue(players ? `${players.length}` : "—", players ? `${goalkeepers} goleiros · ${monthly} mens.` : "Elenco indisponível")} />
      <StatCard label="Mensalidades do mês" value={statValue(monthlyValue, monthlyHint)} />
      <StatCard
        label="Diária avulsa"
        value={statValue(data.pix ? money(data.pix.gateway.defaultMatchDayFee) : "—", matchDayHint)}
      />
    </section>
  );
}

function Modules() {
  return (
    <section aria-labelledby="modulos-titulo" className="flex flex-col gap-2">
      <h2 id="modulos-titulo" className="text-overline uppercase tracking-wider text-fg-muted">
        MÓDULOS DO GRUPO
      </h2>
      <ul className="divide-y divide-line-subtle overflow-hidden rounded-card border border-line-subtle bg-card">
        {MODULES.map((m) => (
          <li key={m.id}>
            <Link
              href={m.href}
              className={`press flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 transition-colors duration-fast ease-standard hover:bg-raised ${focusRing}`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Icon name={m.icon} className="text-fg-brand" />
                <span className="min-w-0">
                  <span className="block break-words text-body-strong text-fg">{m.title}</span>
                  <span className="block break-words text-caption text-fg-muted">{m.description}</span>
                </span>
              </span>
              <Icon name="chevron_right" className="text-fg-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
