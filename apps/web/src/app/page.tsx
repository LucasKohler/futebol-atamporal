"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Icon } from "@/components/icons/Icon";
import { focusRing } from "@/components/admin/ui";
import { Button, ButtonPair, buttonClass, Card, ConfirmDialog, Overline, RoleBadge, SkeletonCard, StatusBadge, useToast } from "@/components/ui";
import { formatMoney } from "@/lib/adminFilters";
import { api, type MatchDetail, type MyMatchDayPayment, type SeasonStats } from "@/lib/api";
import { greeting, heroStats, isMatchDay, stageKey } from "@/lib/homeHero";
import { feeDueText, homePlan, paymentsShortcut, spotsText, whenText, type MatchStage } from "@/lib/homeStage";
import { shouldAnimateHero } from "@/lib/motion";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { registrationWindowMessage } from "@/lib/registrationWindows";
import { groupPeriod } from "@/lib/season";
import { initials } from "@/lib/shell";
import { useRegistrationWindowRefresh } from "@/lib/useRegistrationWindowRefresh";
import { matchStatusLabel, registrationStatusLabel, useSession } from "@/lib/useSession";

/**
 * player-home (telas 03-P1..P4): Hero do jogador + card da próxima ação por etapa.
 * Um único primário por tela: diária atrasada > ação da etapa > diária pendente do dia.
 * Diária só aparece depois de o admin concluir o dia (a API só lança a cobrança no fechamento).
 */
export default function HomePage() {
  const { user, group, loading, error, isAdmin } = useSession();
  const toast = useToast();
  const [upcoming, setUpcoming] = useState<MatchDetail | null>(null);
  const [upcomingLoaded, setUpcomingLoaded] = useState(false);
  const [upcomingError, setUpcomingError] = useState<string | null>(null);
  const [fees, setFees] = useState<MyMatchDayPayment[] | null>(null);
  const [season, setSeason] = useState<SeasonStats | null>(null);
  const [isGoalkeeper, setIsGoalkeeper] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [pulse, setPulse] = useState(0);
  const [promoted, setPromoted] = useState(false);
  const [animateHero, setAnimateHero] = useState(false);
  const lastStatus = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!group) return;
    api
      .upcomingMatch(group.id)
      .then((d) => {
        setUpcoming(d);
        setUpcomingError(null);
      })
      .catch((e) => {
        setUpcoming(null);
        setUpcomingError(e instanceof Error ? e.message : "Não foi possível carregar a próxima partida.");
      })
      .finally(() => setUpcomingLoaded(true));
    // Cobrança e estatísticas são complementares: se falharem, a Home segue só com a etapa da rodada.
    api
      .myPayments(group.id)
      .then((p) => setFees(p.matchDays))
      .catch(() => setFees(null));
    const period = groupPeriod(new Date(), group.timeZoneId);
    api
      .season(group.id, period.year, period.month)
      .then(setSeason)
      .catch(() => setSeason(null));
  }, [group]);

  useEffect(() => {
    if (!user?.playerProfileId) return;
    api
      .playerHistory(user.playerProfileId)
      .then((h) => setIsGoalkeeper(h.history.find((x) => x.status === "Participated")?.playedGoalkeeper === true))
      .catch(() => undefined);
  }, [user?.playerProfileId]);

  // Promovido da fila: o card ganha o brilho dourado uma vez quando o status muda de "Na fila" para "Confirmado".
  useEffect(() => {
    const status = upcoming?.myStatus;
    if (lastStatus.current === "Waitlisted" && status === "Confirmed") setPromoted(true);
    lastStatus.current = status;
  }, [upcoming?.myStatus]);

  const refreshWindow = useCallback(async (matchId: string) => {
    const updated = await api.getMatch(matchId);
    setUpcoming((current) => (current?.match.id === matchId && (current.version ?? 0) <= (updated.version ?? 0) ? updated : current));
  }, []);
  useRegistrationWindowRefresh(upcoming, refreshWindow);

  const plan = homePlan(upcoming, fees);
  const key = stageKey(plan);
  // Hero anima só na 1ª abertura da sessão ou quando a etapa muda (ui-motion).
  useEffect(() => {
    if (!upcomingLoaded) return;
    let store: Storage | null = null;
    try {
      store = window.sessionStorage;
    } catch {
      store = null;
    }
    setAnimateHero(shouldAnimateHero(store, key));
  }, [key, upcomingLoaded]);

  if (loading) {
    return (
      <AppShell>
        <SkeletonCard lines={3} label="Carregando" />
      </AppShell>
    );
  }
  if (error) {
    return (
      <p role="alert" className="p-6 text-danger">
        {error}
      </p>
    );
  }

  async function join() {
    if (!upcoming) return;
    setBusy(true);
    setMsg(null);
    try {
      const updated = await api.joinMatch(upcoming.match.id);
      setUpcoming(updated);
      setPulse((n) => n + 1);
      toast.show(updated.myStatus === "Waitlisted" ? "Você entrou na fila de espera." : "Presença confirmada.", "success");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Não foi possível atualizar sua presença.");
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    if (!upcoming) return;
    setBusy(true);
    setMsg(null);
    try {
      const updated = await api.leaveMatch(upcoming.match.id);
      setUpcoming(updated);
      setConfirmLeave(false);
      setPulse((n) => n + 1);
      toast.show("Você saiu da lista.", "info");
    } catch (e) {
      setConfirmLeave(false);
      setMsg(e instanceof Error ? e.message : "Não foi possível sair da lista.");
    } finally {
      setBusy(false);
    }
  }

  const tz = group?.timeZoneId ?? "America/Sao_Paulo";
  const stagePrimary = !plan.overdueFee && (plan.stage.kind === "play" || plan.stage.kind === "confirm");
  const pendingPrimary = !plan.overdueFee && !stagePrimary;
  const name = playerDisplayName(user?.registeredName, user?.nickname);
  const fine = upcoming?.leaveFineAmount;
  const shortcut = paymentsShortcut(plan);

  return (
    <AppShell>
      <div className="flex flex-col gap-5">
        <Hero
          name={name}
          greetingText={greeting(new Date(), tz, isMatchDay(upcoming, new Date(), tz))}
          role={isGoalkeeper ? "Jogador · Goleiro" : "Jogador · Linha"}
          stats={heroStats(season, user?.playerProfileId, isGoalkeeper)}
          animate={animateHero}
        />

        <h2 className="sr-only">Sua próxima ação</h2>

        {plan.overdueFee ? <FeeCard fee={plan.overdueFee} extra={plan.overdueCount - 1} primary timeZone={tz} /> : null}

        {/* P3: a diária pendente é a ação principal e vem antes da próxima partida, como no Stitch. */}
        {plan.pendingFee && pendingPrimary ? <FeeCard fee={plan.pendingFee} primary timeZone={tz} /> : null}

        {!upcomingLoaded ? (
          <SkeletonCard lines={3} label="Carregando a próxima partida" />
        ) : (
          // Troca de etapa: crossfade + 8 px (fade com menos movimento).
          <div key={key} className="fa-stage-in">
            <StageCard
              stage={plan.stage}
              primary={stagePrimary}
              busy={busy}
              msg={msg ?? upcomingError}
              timeZone={tz}
              isAdmin={isAdmin}
              pulse={pulse}
              promoted={promoted}
              onJoin={join}
              onLeave={() => setConfirmLeave(true)}
              secondaryFee={Boolean(plan.overdueFee)}
            />
          </div>
        )}

        {plan.pendingFee && !pendingPrimary ? <FeeCard fee={plan.pendingFee} primary={false} timeZone={tz} /> : null}

        {shortcut ? <PaymentsShortcut title={shortcut.title} text={shortcut.text} /> : null}

        {isAdmin ? (
          <Card tone="subtle">
            <Overline>Admin</Overline>
            <p className="mt-1 text-body text-fg-secondary">Rodada da semana, sorteio, súmula, elenco e mensalidades ficam na central do admin.</p>
            <Link href="/admin" className={buttonClass("secondary", false, "mt-3")}>
              <Icon name="verified_user" />
              Abrir central do admin
            </Link>
          </Card>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmLeave}
        title="Sair da lista?"
        confirmLabel="Confirmar saída"
        cancelLabel="Manter minha vaga"
        tone="danger"
        busy={busy}
        onConfirm={leave}
        onCancel={() => setConfirmLeave(false)}
      >
        <p>Sua vaga vai para o primeiro da fila de espera.</p>
        {typeof fine === "number" ? (
          <p className="mt-2 font-semibold text-warning">Sair agora gera multa de {formatMoney(fine)}.</p>
        ) : (
          <p className="mt-2">Cancelamentos dentro do prazo não geram multa.</p>
        )}
      </ConfirmDialog>
    </AppShell>
  );
}

function Hero({ name, greetingText, role, stats, animate }: { name: string; greetingText: string; role: string; stats: { value: string; label: string }[]; animate: boolean }) {
  return (
    <Card
      as="section"
      tone="hero"
      aria-label="Seu resumo"
      className={`relative flex flex-col gap-4 overflow-hidden ${animate ? "fa-stage-in" : ""}`}
    >
      {/* Luz do estádio: feixe dourado que respira (estático com menos movimento). */}
      <span aria-hidden="true" className="fa-stadium-light pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[radial-gradient(circle,var(--glow-brand),transparent_70%)]" />
      <div className="relative flex items-center gap-3">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-action font-display text-display-card italic text-fg-on-brand shadow-glow-brand-ring">
          {initials(name)}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <Overline brand>{greetingText}</Overline>
          <h1 className="break-words font-display text-display-hero uppercase italic text-fg">{name}</h1>
          <RoleBadge>{role}</RoleBadge>
        </div>
      </div>
      <dl className="relative grid grid-cols-3 divide-x divide-line-subtle border-t border-line-subtle pt-2">
        {stats.map((s, i) => (
          <div key={s.label} className={`flex min-w-0 flex-col gap-1 ${i === 0 ? "pr-2" : i === 1 ? "px-3" : "pl-3"}`}>
            <dd className={`font-display text-display-stat tabular-nums ${i === 0 ? "text-fg-brand" : "text-fg"}`}>{s.value}</dd>
            <dt className="text-overline uppercase text-fg-muted">{s.label}</dt>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** Cobrança da diária lançada no fechamento da rodada. Atrasada vem antes de tudo. */
function FeeCard({ fee, primary, extra = 0, timeZone }: { fee: MyMatchDayPayment; primary: boolean; extra?: number; timeZone?: string }) {
  const overdue = fee.status === "Overdue";
  const amount = formatMoney(fee.amount);
  const when = new Date(fee.startsAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone });
  const due = fee.dueAt ? feeDueText(fee.dueAt, timeZone, overdue) : "";
  const shell = overdue
    ? "rounded-card border border-danger bg-danger-bg p-4"
    : "rounded-card border border-line-subtle bg-card p-4";
  return (
    <section
      aria-labelledby={`fee-${fee.matchId}`}
      className={`${shell} flex flex-col gap-3 ${primary ? "shadow-elevation-2" : "shadow-elevation-1"}`}
    >
      <div className="flex items-center justify-between gap-2">
        <Overline className={overdue ? "text-danger" : undefined}>{overdue ? "Diária em atraso" : "Pelada encerrada"}</Overline>
        <StatusBadge tone={overdue ? "danger" : "warning"} pulse={overdue}>
          {overdue ? "Atrasada" : "Pendente"}
        </StatusBadge>
      </div>
      <div className="flex flex-col gap-1">
        <h3 id={`fee-${fee.matchId}`} className="font-display text-display-card text-fg">
          Diária de {when} · {amount}
        </h3>
        <p className={`text-body text-pretty ${overdue ? "text-fg-secondary" : "text-fg-muted"}`}>
          {fee.matchTitle || "Pelada"} · {fee.location}
          {due ? ` · ${due}` : ""}
        </p>
      </div>
      {extra > 0 ? (
        <p className="text-body text-danger">
          E mais {extra} {extra === 1 ? "diária atrasada" : "diárias atrasadas"} em Pagamentos.
        </p>
      ) : null}
      <Link href={`/pagamentos?diaria=${encodeURIComponent(fee.matchId)}`} className={buttonClass(primary ? "primary" : "secondary", true)}>
        <Icon name="qr_code_2" />
        Pagar {amount} com Pix
      </Link>
    </section>
  );
}

/** Atalho de Pagamentos & Pix da Home, com o título e o texto de cada etapa do Stitch. */
function PaymentsShortcut({ title, text }: { title: string; text: string }) {
  return (
    <Link
      href="/pagamentos"
      className={`flex min-h-11 items-center justify-between gap-3 rounded-card border border-line-subtle bg-card p-4 transition-colors duration-instant ease-standard hover:bg-raised ${focusRing}`}
    >
      <span className="flex flex-col gap-1">
        <span className="text-subtitle text-fg">{title}</span>
        <span className="text-body text-fg-muted">{text}</span>
      </span>
      <Icon name="arrow_forward" className="text-fg-brand" />
    </Link>
  );
}

function StageCard({
  stage,
  primary,
  busy,
  msg,
  timeZone,
  isAdmin,
  pulse,
  promoted,
  onJoin,
  onLeave,
  secondaryFee,
}: {
  stage: MatchStage;
  primary: boolean;
  busy: boolean;
  msg: string | null;
  timeZone: string;
  isAdmin: boolean;
  pulse: number;
  promoted: boolean;
  onJoin: () => void;
  onLeave: () => void;
  secondaryFee: boolean;
}) {
  const error = msg ? (
    <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
      {msg}
    </p>
  ) : null;

  if (stage.kind === "none") {
    return (
      <Card tone="subtle" className="flex flex-col gap-1">
        <h3 className="text-subtitle text-fg">Próxima partida</h3>
        <p className="text-body text-fg-muted">Nenhuma lista aberta ainda. Você recebe um aviso quando o admin liberar.</p>
        {isAdmin ? (
          <Link href="/partida" className={buttonClass("secondary", false, "mt-2")}>
            Criar partida
          </Link>
        ) : null}
        {error}
      </Card>
    );
  }

  const { match, myStatus, myWaitlistPosition, registrationWindows, groupTimeZoneId } = stage.detail;
  const windowNotice = registrationWindows ? registrationWindowMessage(registrationWindows, groupTimeZoneId ?? timeZone) : null;
  const live = stage.kind === "play" && match.status === "InProgress";
  const slots = stage.kind === "play" ? `${match.confirmedCount}/${match.playerLimit} vagas` : spotsText(match);
  const header = (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        {live ? (
          <span className="inline-flex items-center gap-1.5 text-overline uppercase text-fg-brand">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-team-green" />
            {stageEyebrow(stage)}
          </span>
        ) : (
          <Overline brand>{stageEyebrow(stage)}</Overline>
        )}
        <StatusBadge key={pulse} tone={match.spotsRemaining > 0 ? "success" : "info"} pulse={pulse > 0}>
          {slots}
        </StatusBadge>
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="font-display text-display-card text-fg">{match.title || "Pelada de quinta"}</h3>
        <p className="flex items-center gap-1 text-body text-fg-muted">
          <Icon name="schedule" size={16} />
          {whenText(match.startsAt, timeZone)} · {match.location}
        </p>
      </div>
    </>
  );

  if (stage.kind === "confirm") {
    const canJoin = registrationWindows?.canJoinNow !== false;
    const joinLabel = match.spotsRemaining > 0 ? (secondaryFee ? "Confirmar vaga" : "Confirmar presença") : "Entrar na fila";
    return (
      <Card className={`flex flex-col gap-4 ${promoted ? "fa-promote-glow" : ""}`}>
        {header}
        {stage.joined ? (
          <p className="text-body text-fg-secondary">
            {myStatus === "Confirmed" ? (
              <StatusBadge tone="success">
                <Icon name="check_circle" size={16} />
                Você está Confirmado
              </StatusBadge>
            ) : (
              <StatusBadge tone="warning">
                <Icon name="hourglass_top" size={16} />
                {myWaitlistPosition ? `Na fila · posição #${myWaitlistPosition}` : "Na fila"}
              </StatusBadge>
            )}
          </p>
        ) : windowNotice ? (
          <p className="text-body text-fg-secondary">{windowNotice}</p>
        ) : null}
        <div className="flex flex-col gap-2">
          {!stage.joined && registrationWindows?.isAdminEarlyBypass ? (
            <Link href="/partida" className={buttonClass(primary ? "primary" : "secondary", true)}>
              Entrar antes na fila
            </Link>
          ) : !stage.joined && !primary ? (
            <ButtonPair>
              <Button variant="secondary-compact" loading={busy} disabled={!canJoin} onClick={onJoin}>
                {joinLabel}
              </Button>
              <Link href="/partida" className={buttonClass("secondary-compact", true)}>
                Ver lista
              </Link>
            </ButtonPair>
          ) : !stage.joined ? (
            <>
              <Button variant="primary" fullWidth loading={busy} disabled={!canJoin} onClick={onJoin} trailingIcon="arrow_forward">
                {joinLabel}
              </Button>
              <Link href="/partida" className={buttonClass("secondary", true)}>
                Ver lista
              </Link>
            </>
          ) : (
            <>
              <Link href="/partida" className={buttonClass(primary ? "primary" : "secondary", true)}>
                Ver lista e fila
                <Icon name="arrow_forward" />
              </Link>
              <Button variant="ghost" onClick={onLeave} disabled={busy} className="self-center">
                Sair da lista
              </Button>
            </>
          )}
        </div>
        {error}
      </Card>
    );
  }

  if (stage.kind === "play") {
    return (
      <Card className={`flex flex-col gap-4 ${live ? "!border-team-green" : ""}`}>
        {header}
        <p className="text-body text-fg-secondary">
          {match.status === "InProgress" ? "A pelada está rolando." : match.status === "AwaitingClose" ? "Jogo encerrado, aguardando a súmula." : "Os times foram sorteados."}
          {myStatus ? (
            <>
              {" "}
              Você: <strong className="text-fg">{registrationStatusLabel(myStatus)}</strong>.
            </>
          ) : null}
        </p>
        <Link href="/partida" className={buttonClass(primary ? "primary" : "secondary", true)}>
          {match.status === "Drawn" ? "Ver meu time" : "Ver time e placar"}
          <Icon name="arrow_forward" />
        </Link>
        {error}
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-4">
      {header}
      <p className="text-body text-fg-secondary">
        {matchStatusLabel(match.status)}
        {myStatus ? (
          <>
            {" "}
            · Você: <strong className="text-fg">{registrationStatusLabel(myStatus)}</strong>
          </>
        ) : null}
      </p>
      <Link href="/partida" className={buttonClass("secondary", true)}>
        Ver detalhes
      </Link>
      {error}
    </Card>
  );
}

function stageEyebrow(stage: MatchStage): string {
  switch (stage.kind) {
    case "confirm":
      return stage.detail.registrationWindows?.canJoinNow === false && !stage.joined ? "Inscrições agendadas" : "Inscrições abertas";
    case "closed":
      return "Inscrições encerradas";
    case "play":
      return stage.detail.match.status === "InProgress" ? "Dia de jogo · ao vivo" : "Dia de jogo";
    default:
      return "Próxima partida";
  }
}
