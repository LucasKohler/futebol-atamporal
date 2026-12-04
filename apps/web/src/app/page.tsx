"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Icon } from "@/components/icons/Icon";
import { PaymentsLink } from "@/components/pix/PaymentsLink";
import { Button, buttonClass, Card, ConfirmDialog, Overline, SkeletonCard, StatusBadge, useToast } from "@/components/ui";
import { formatMoney } from "@/lib/adminFilters";
import { api, type MatchDetail, type MyMatchDayPayment, type SeasonStats } from "@/lib/api";
import { greeting, heroStats, isMatchDay, stageKey } from "@/lib/homeHero";
import { homePlan, spotsText, whenText, type MatchStage } from "@/lib/homeStage";
import { shouldAnimateHero } from "@/lib/motion";
import { dueAtText } from "@/lib/pix";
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
  const stagePrimary = !plan.overdueFee && (plan.stage.kind === "play" || (plan.stage.kind === "confirm" && !plan.stage.joined));
  const pendingPrimary = !plan.overdueFee && !stagePrimary;
  const name = playerDisplayName(user?.registeredName, user?.nickname);
  const fine = upcoming?.leaveFineAmount;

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

        {plan.pendingFee ? <FeeCard fee={plan.pendingFee} primary={pendingPrimary} timeZone={tz} /> : null}

        <PaymentsLink />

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
  const jersey = name.match(/\d+/)?.[0];
  return (
    <section
      aria-label="Seu resumo"
      className={`relative overflow-hidden rounded-card border border-action/40 bg-card p-4 shadow-elevation-2 ${animate ? "fa-stage-in" : ""}`}
    >
      {/* Luz do estádio: feixe dourado que respira (estático com menos movimento). */}
      <span aria-hidden="true" className="fa-stadium-light pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[radial-gradient(circle,var(--glow-brand),transparent_70%)]" />
      {jersey ? (
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-6 right-2 font-display text-[120px] font-extrabold italic leading-none text-fg/5">
          {jersey}
        </span>
      ) : null}
      <div className="relative flex items-center gap-3">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-action font-display text-display-card italic text-fg-on-brand shadow-glow-brand-ring">
          {initials(name)}
        </span>
        <div className="min-w-0">
          <Overline brand>{greetingText}</Overline>
          <h1 className="break-words font-display text-display-hero uppercase italic text-fg">{name}</h1>
          <StatusBadge tone="info" className="mt-1">
            {role}
          </StatusBadge>
        </div>
      </div>
      <dl className="relative mt-4 grid grid-cols-3 divide-x divide-line-subtle rounded-control bg-subtle py-3">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col items-center gap-1 px-2 text-center">
            <dd className="font-display text-display-stat text-fg-brand">{s.value}</dd>
            <dt className="text-overline uppercase text-fg-muted">{s.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Cobrança da diária lançada no fechamento da rodada. Atrasada vem antes de tudo. */
function FeeCard({ fee, primary, extra = 0, timeZone }: { fee: MyMatchDayPayment; primary: boolean; extra?: number; timeZone?: string }) {
  const overdue = fee.status === "Overdue";
  const amount = formatMoney(fee.amount);
  const when = new Date(fee.startsAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone });
  return (
    <section
      aria-labelledby={`fee-${fee.matchId}`}
      className={`rounded-card border p-4 ${primary ? "shadow-elevation-2" : "shadow-elevation-1"} ${overdue ? "border-danger/50 bg-danger-bg" : "border-line-subtle bg-card"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <Overline className={overdue ? "text-danger" : undefined}>{overdue ? "Diária em atraso" : "Pelada encerrada"}</Overline>
        <StatusBadge tone={overdue ? "danger" : "warning"} pulse={overdue}>
          {overdue ? "Atrasada" : "Pendente"}
        </StatusBadge>
      </div>
      <h3 id={`fee-${fee.matchId}`} className="mt-1 font-display text-display-card uppercase italic text-fg">
        Diária de {when} · {amount}
      </h3>
      <p className="mt-1 text-body text-fg-muted">
        {fee.matchTitle || "Pelada"} · {fee.location}
        {fee.dueAt ? (overdue ? ` · venceu ${dueAtText(fee.dueAt, timeZone)}` : ` · pague ${dueAtText(fee.dueAt, timeZone)}`) : ""}
      </p>
      {extra > 0 ? (
        <p className="mt-1 text-body text-danger">
          E mais {extra} {extra === 1 ? "diária atrasada" : "diárias atrasadas"} em Pagamentos.
        </p>
      ) : null}
      <Link href={`/pagamentos?diaria=${encodeURIComponent(fee.matchId)}`} className={buttonClass(primary ? "primary" : "secondary", true, "mt-4")}>
        <Icon name="qr_code_2" />
        Pagar {amount} com Pix
      </Link>
    </section>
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
  const shell = `rounded-card border border-line-subtle bg-card p-4 ${primary ? "shadow-elevation-2" : "shadow-elevation-1"} ${promoted ? "fa-promote-glow" : ""}`;
  const error = msg ? (
    <p role="alert" className="mt-3 rounded-control bg-danger-bg p-3 text-body text-danger">
      {msg}
    </p>
  ) : null;

  if (stage.kind === "none") {
    return (
      <section className={shell}>
        <Overline>Próxima partida</Overline>
        <p className="mt-1 text-body text-fg-secondary">Nenhuma lista aberta ainda. Você recebe um aviso quando o admin liberar.</p>
        {isAdmin ? (
          <Link href="/partida" className={buttonClass("secondary", false, "mt-3")}>
            Criar partida
          </Link>
        ) : null}
        {error}
      </section>
    );
  }

  const { match, myStatus, myWaitlistPosition, registrationWindows, groupTimeZoneId } = stage.detail;
  const windowNotice = registrationWindows ? registrationWindowMessage(registrationWindows, groupTimeZoneId ?? timeZone) : null;
  const header = (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Overline brand>{stageEyebrow(stage)}</Overline>
        <StatusBadge key={pulse} tone={match.spotsRemaining > 0 ? "success" : "warning"} pulse={pulse > 0}>
          {stage.kind === "play" ? `${match.confirmedCount}/${match.playerLimit} vagas` : spotsText(match)}
        </StatusBadge>
      </div>
      <h3 className="mt-1 font-display text-display-card uppercase italic text-fg">{match.title || "Pelada de quinta"}</h3>
      <p className="mt-1 flex items-center gap-1 text-body text-fg-muted">
        <Icon name="schedule" size={16} />
        {whenText(match.startsAt, timeZone)} · {match.location}
      </p>
    </>
  );

  if (stage.kind === "confirm") {
    const canJoin = registrationWindows?.canJoinNow !== false;
    return (
      <section className={shell}>
        {header}
        <p className="mt-3 text-body text-fg-secondary">
          {stage.joined ? (
            <>
              Você está{" "}
              <StatusBadge tone={myStatus === "Confirmed" ? "success" : "warning"}>
                {myStatus === "Confirmed" ? "Confirmado" : registrationStatusLabel(myStatus)}
                {myWaitlistPosition ? ` · ${myWaitlistPosition}º na fila` : ""}
              </StatusBadge>
            </>
          ) : (
            (windowNotice ?? "Vai jogar? Confirme sua presença.")
          )}
        </p>
        <div className="mt-4 flex flex-col gap-2">
          {!stage.joined && registrationWindows?.isAdminEarlyBypass ? (
            <Link href="/partida" className={buttonClass(primary ? "primary" : "secondary", true)}>
              Entrar antes na fila
            </Link>
          ) : !stage.joined ? (
            <Button variant={primary && !secondaryFee ? "primary" : "secondary"} fullWidth loading={busy} disabled={!canJoin} onClick={onJoin} trailingIcon="arrow_forward">
              {match.spotsRemaining > 0 ? (secondaryFee ? "Confirmar vaga" : "Confirmar presença") : "Entrar na fila"}
            </Button>
          ) : null}
          <Link href="/partida" className={buttonClass("secondary", true)}>
            {stage.joined ? "Ver lista e fila" : "Ver lista"}
          </Link>
          {stage.joined ? (
            <Button variant="ghost" onClick={onLeave} disabled={busy} className="self-center">
              Sair da lista
            </Button>
          ) : null}
        </div>
        {error}
      </section>
    );
  }

  if (stage.kind === "play") {
    return (
      <section className={shell}>
        {header}
        <p className="mt-3 text-body text-fg-secondary">
          {match.status === "InProgress" ? "A pelada está rolando." : match.status === "AwaitingClose" ? "Jogo encerrado, aguardando a súmula." : "Os times foram sorteados."}
          {myStatus ? (
            <>
              {" "}
              Você: <strong className="text-fg">{registrationStatusLabel(myStatus)}</strong>.
            </>
          ) : null}
        </p>
        <Link href="/partida" className={buttonClass(primary ? "primary" : "secondary", true, "mt-4")}>
          {match.status === "Drawn" ? "Ver meu time" : "Ver time e placar"}
          <Icon name="arrow_forward" />
        </Link>
        <p className="mt-3 flex items-center gap-1 text-caption text-fg-muted">
          <Icon name="info" size={16} />A diária desta rodada abre após o fechamento.
        </p>
        {error}
      </section>
    );
  }

  return (
    <section className={shell}>
      {header}
      <p className="mt-3 text-body text-fg-secondary">
        {matchStatusLabel(match.status)}
        {myStatus ? (
          <>
            {" "}
            · Você: <strong className="text-fg">{registrationStatusLabel(myStatus)}</strong>
          </>
        ) : null}
      </p>
      <Link href="/partida" className={buttonClass("secondary", true, "mt-4")}>
        Ver detalhes
      </Link>
      {error}
    </section>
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
