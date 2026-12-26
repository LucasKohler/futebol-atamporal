"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { InstallAppBanner } from "@/components/pwa/InstallAppBanner";
import { Icon, type IconName } from "@/components/icons/Icon";
import { focusRing } from "@/components/admin/ui";
import { Avatar, Button, ButtonPair, buttonClass, Card, ConfirmDialog, DateBlock, Meter, Overline, SectionTitle, Skeleton, SkeletonScreen, StatusBadge, useToast } from "@/components/ui";
import { formatMoney } from "@/lib/adminFilters";
import {
  api,
  apiReadKeys,
  peekCachedRead,
  subscribeCachedRead,
  type MatchDetail,
  type MyMatchDayPayment,
  type MyPayments,
  type SeasonStats,
} from "@/lib/api";
import { peladaName } from "@/lib/format";
import { greeting, heroStats, isMatchDay, stageKey } from "@/lib/homeHero";
import { feeDueText, homePlan, paymentsShortcut, whenText, type MatchStage } from "@/lib/homeStage";
import { shouldAnimateHero } from "@/lib/motion";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { registrationWindowMessage } from "@/lib/registrationWindows";
import { groupPeriod } from "@/lib/season";
import { useRegistrationWindowRefresh } from "@/lib/useRegistrationWindowRefresh";
import { matchStatusLabel, registrationStatusLabel, useSession } from "@/lib/useSession";

/** Leituras da Home que podem ser repetidas individualmente pelo "Tentar de novo". */
type HomeReadTarget = "upcoming" | "payments" | "season";
/** Cada leitura tem o próprio contador: repetir uma não reexecuta as que já resolveram. */
type HomeReadRuns = Record<HomeReadTarget, number>;
/** A Home pinta o snapshot e aguarda a revalidação para poder oferecer "Tentar de novo" no erro. */
const AWAIT_REVALIDATION = { awaitRevalidation: true } as const;

/** Histórico do jogador: a última partida jogada define a função exibida no hero. */
type PlayerHistory = { history: { status: string; playedGoalkeeper?: boolean }[] };

function readErrorMessage(cause: unknown, fallback: string) {
  const message = cause instanceof Error ? cause.message.trim() : "";
  return message || fallback;
}

function playedGoalkeeper(history: PlayerHistory | undefined) {
  return history?.history.find((entry) => entry.status === "Participated")?.playedGoalkeeper === true;
}

/**
 * player-home (telas 03-P1..P4): Hero do jogador + card da próxima ação por etapa.
 * Um único primário por tela: diária atrasada > ação da etapa > diária pendente do dia.
 * Diária só aparece depois de o admin concluir o dia (a API só lança a cobrança no fechamento).
 *
 * Revisita: as áreas pintam o snapshot da aba (`peekCachedRead`) no primeiro frame e recebem a
 * revalidação por `subscribeCachedRead`, sem voltar ao skeleton. Cada resposta só é aplicada na
 * identidade (conta + grupo) e na geração em que foi disparada: inscrição/saída e troca de
 * grupo/conta descartam promessas antigas.
 */
export default function HomePage() {
  const { user, group, loading, error, isAdmin, refresh: refreshSession } = useSession();
  const toast = useToast();
  const [upcoming, setUpcoming] = useState<MatchDetail | null>(null);
  const [upcomingLoaded, setUpcomingLoaded] = useState(false);
  const [upcomingError, setUpcomingError] = useState<string | null>(null);
  const [fees, setFees] = useState<MyMatchDayPayment[] | null>(null);
  /** Diária e estatísticas só entram no layout depois de resolvidas (sem empurrar o hero). */
  const [feesLoaded, setFeesLoaded] = useState(false);
  const [feesError, setFeesError] = useState<string | null>(null);
  const [season, setSeason] = useState<SeasonStats | null>(null);
  const [seasonLoaded, setSeasonLoaded] = useState(false);
  const [seasonError, setSeasonError] = useState<string | null>(null);
  const [isGoalkeeper, setIsGoalkeeper] = useState(false);
  const [roleLoaded, setRoleLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [pulse, setPulse] = useState(0);
  const [promoted, setPromoted] = useState(false);
  const [animateHero, setAnimateHero] = useState(false);
  const [readRuns, setReadRuns] = useState<HomeReadRuns>({ upcoming: 0, payments: 0, season: 0 });
  /** Leituras em voo: cada aviso só fica ocupado enquanto repete o próprio GET. */
  const [pendingReads, setPendingReads] = useState<HomeReadTarget[]>([]);
  const [sessionRetrying, setSessionRetrying] = useState(false);
  const lastStatus = useRef<string | null | undefined>(undefined);
  /** Escritas de inscrição/saída: leituras disparadas antes delas não podem repintar a tela. */
  const writeSeq = useRef(0);
  /** Identidade corrente (conta + grupo), comparada pelas respostas que chegam depois. */
  const identityRef = useRef<string | null>(null);

  const userId = user?.id ?? null;
  const playerProfileId = user?.playerProfileId ?? null;
  const groupId = group?.id;
  const timeZone = group?.timeZoneId ?? "America/Sao_Paulo";
  // Chave da tela: trocar de conta zera os dados e continuações mesmo que o id do grupo se repita.
  // Sem grupo, a conta ainda entra na chave para um usuário não herdar o estado do anterior.
  const homeKey = userId ? `${userId}|${groupId ?? ""}|${timeZone}` : null;
  const roleKey = userId && playerProfileId ? `${userId}|${playerProfileId}` : null;
  identityRef.current = homeKey;
  const playerKey = playerProfileId ? apiReadKeys.playerHistory(playerProfileId) : null;

  // As chaves saem de `apiReadKeys` para casar exatamente com o cache por aba de `lib/api`.
  const readPlan = useMemo(() => {
    if (!groupId) return null;
    const period = groupPeriod(new Date(), timeZone);
    return {
      groupId,
      year: period.year,
      month: period.month,
      upcoming: apiReadKeys.upcomingMatch(groupId),
      payments: apiReadKeys.myPayments(groupId),
      season: apiReadKeys.season(groupId, period.year, period.month),
    };
  }, [groupId, timeZone]);

  // A sessão pode trocar de grupo/jogador sem remontar a Home. Zera os estados ligados à
  // identidade anterior ainda na renderização (antes de pintar) e aproveita o snapshot que a aba
  // já tem para a nova identidade — voltando do Rankings a Home não passa pelo skeleton.
  const [boundHomeKey, setBoundHomeKey] = useState<string | null>(null);
  if (homeKey !== boundHomeKey) {
    setBoundHomeKey(homeKey);
    const upcomingSnapshot = readPlan ? peekCachedRead<MatchDetail | null>(readPlan.upcoming) : undefined;
    setUpcoming(upcomingSnapshot ?? null);
    setUpcomingLoaded(upcomingSnapshot !== undefined);
    setUpcomingError(null);
    const paymentsSnapshot = readPlan ? peekCachedRead<MyPayments>(readPlan.payments) : undefined;
    setFees(paymentsSnapshot?.matchDays ?? null);
    setFeesLoaded(paymentsSnapshot !== undefined);
    setFeesError(null);
    const seasonSnapshot = readPlan ? peekCachedRead<SeasonStats>(readPlan.season) : undefined;
    setSeason(seasonSnapshot ?? null);
    setSeasonLoaded(seasonSnapshot !== undefined);
    setSeasonError(null);
    // Continuações da identidade anterior (diálogo aberto, mensagem de escrita, pulso) não passam.
    setMsg(null);
    setBusy(false);
    setConfirmLeave(false);
    setPulse(0);
    setPromoted(false);
    setPendingReads([]);
    lastStatus.current = undefined;
  }
  const [boundRoleKey, setBoundRoleKey] = useState<string | null>(null);
  if (roleKey !== boundRoleKey) {
    setBoundRoleKey(roleKey);
    const historySnapshot = playerKey ? peekCachedRead<PlayerHistory>(playerKey) : undefined;
    setIsGoalkeeper(playedGoalkeeper(historySnapshot));
    setRoleLoaded(historySnapshot !== undefined);
  }

  // Revalidação em segundo plano: quando a resposta atual de cada chave é gravada no cache,
  // repinta com ela. O efeito se inscreve por identidade, então uma resposta gravada depois da
  // troca de conta não encontra assinante da conta anterior.
  useEffect(() => {
    if (!readPlan) return;
    let active = true;
    const stillHere = () => active && identityRef.current === homeKey;
    const unsubscribe = [
      subscribeCachedRead(readPlan.upcoming, () => {
        if (!stillHere()) return;
        const value = peekCachedRead<MatchDetail | null>(readPlan.upcoming);
        if (value === undefined) return;
        setUpcoming(value);
        setUpcomingLoaded(true);
        setUpcomingError(null);
      }),
      subscribeCachedRead(readPlan.payments, () => {
        if (!stillHere()) return;
        const value = peekCachedRead<MyPayments>(readPlan.payments);
        if (value === undefined) return;
        setFees(value.matchDays);
        setFeesLoaded(true);
        setFeesError(null);
      }),
      subscribeCachedRead(readPlan.season, () => {
        if (!stillHere()) return;
        const value = peekCachedRead<SeasonStats>(readPlan.season);
        if (value === undefined) return;
        setSeason(value);
        setSeasonLoaded(true);
        setSeasonError(null);
      }),
    ];
    if (playerKey) {
      unsubscribe.push(
        subscribeCachedRead(playerKey, () => {
          if (!stillHere()) return;
          const value = peekCachedRead<PlayerHistory>(playerKey);
          if (value === undefined) return;
          setIsGoalkeeper(playedGoalkeeper(value));
          setRoleLoaded(true);
        }),
      );
    }
    return () => {
      active = false;
      for (const stop of unsubscribe) stop();
    };
  }, [homeKey, readPlan, playerKey]);

  // Leituras da Home: o snapshot já pintou; aqui só revalidamos. Cada leitura tem o próprio
  // disparo, então repetir uma não cancela nem reexecuta as que já resolveram. A resposta é
  // descartada se a identidade mudou ou se uma inscrição/saída aconteceu depois do disparo.
  useEffect(() => {
    if (!readPlan) return;
    const identityAtStart = homeKey;
    const writeMark = writeSeq.current;
    const runAtStart = readRuns.upcoming;
    let active = true;
    // Só a etapa e as diárias (multa de saída) são afetadas por escritas de inscrição/saída.
    const fresh = () => active && identityRef.current === identityAtStart && writeSeq.current === writeMark && readRuns.upcoming === runAtStart;
    setPendingReads((current) => (current.includes("upcoming") ? current : [...current, "upcoming"]));
    api
      .upcomingMatch(readPlan.groupId, AWAIT_REVALIDATION)
      .then((detail) => {
        if (!fresh()) return;
        setUpcoming(detail);
        setUpcomingLoaded(true);
        setUpcomingError(null);
      })
      .catch((cause: unknown) => {
        if (!fresh()) return;
        // Mantém o snapshot já pintado; a ação mostra o aviso com Tentar de novo.
        setUpcomingError(readErrorMessage(cause, "Não foi possível carregar a próxima partida."));
      })
      .finally(() => {
        if (active) setPendingReads((current) => current.filter((item) => item !== "upcoming"));
      });
    return () => {
      active = false;
    };
  }, [homeKey, readPlan, readRuns.upcoming]);

  useEffect(() => {
    if (!readPlan) return;
    const identityAtStart = homeKey;
    const writeMark = writeSeq.current;
    const runAtStart = readRuns.payments;
    let active = true;
    const fresh = () => active && identityRef.current === identityAtStart && writeSeq.current === writeMark && readRuns.payments === runAtStart;
    setPendingReads((current) => (current.includes("payments") ? current : [...current, "payments"]));
    api
      .myPayments(readPlan.groupId, AWAIT_REVALIDATION)
      .then((payments) => {
        if (!fresh()) return;
        setFees(payments.matchDays);
        setFeesLoaded(true);
        setFeesError(null);
      })
      .catch((cause: unknown) => {
        if (!fresh()) return;
        // A etapa não depende das diárias: pinta o que já existe e oferece repetir a leitura.
        setFeesLoaded(true);
        setFeesError(readErrorMessage(cause, "Não foi possível carregar as diárias."));
      })
      .finally(() => {
        if (active) setPendingReads((current) => current.filter((item) => item !== "payments"));
      });
    return () => {
      active = false;
    };
  }, [homeKey, readPlan, readRuns.payments]);

  useEffect(() => {
    if (!readPlan) return;
    const identityAtStart = homeKey;
    const runAtStart = readRuns.season;
    let active = true;
    // Estatísticas não dependem de escritas de inscrição/saída: seguem só a identidade.
    const fresh = () => active && identityRef.current === identityAtStart && readRuns.season === runAtStart;
    setPendingReads((current) => (current.includes("season") ? current : [...current, "season"]));
    api
      .season(readPlan.groupId, readPlan.year, readPlan.month, false, AWAIT_REVALIDATION)
      .then((stats) => {
        if (!fresh()) return;
        setSeason(stats);
        setSeasonLoaded(true);
        setSeasonError(null);
      })
      .catch((cause: unknown) => {
        if (!fresh()) return;
        setSeasonLoaded(true);
        setSeasonError(readErrorMessage(cause, "Não foi possível carregar as estatísticas."));
      })
      .finally(() => {
        if (active) setPendingReads((current) => current.filter((item) => item !== "season"));
      });
    return () => {
      active = false;
    };
  }, [homeKey, readPlan, readRuns.season]);

  // Função só depois do histórico: a conta entra na chave para o histórico antigo não pintar a
  // função de outro jogador (o efeito anterior é cancelado na troca).
  useEffect(() => {
    if (!playerProfileId || !playerKey) return;
    let active = true;
    const fresh = () => active && identityRef.current === homeKey;
    api
      .playerHistory(playerProfileId)
      .then((history) => {
        if (fresh()) setIsGoalkeeper(playedGoalkeeper(history));
      })
      .catch(() => undefined)
      .finally(() => {
        if (fresh()) setRoleLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [homeKey, playerProfileId, playerKey]);

  /** Repete a leitura da sessão (`/me` e grupo); escritas nunca são refeitas. */
  async function retrySession() {
    setSessionRetrying(true);
    try {
      await refreshSession();
    } finally {
      setSessionRetrying(false);
    }
  }

  /** Reexecuta só as leituras escolhidas; as que já resolveram continuam intocadas. */
  function runReads(targets: HomeReadTarget[]) {
    if (targets.length === 0) return;
    setReadRuns((current) => {
      const next = { ...current };
      for (const target of targets) next[target] += 1;
      return next;
    });
  }

  /** Repete só as leituras da Home que falharam ou ainda não resolveram. */
  function retryHome() {
    // A sessão é uma leitura própria: repetir só ela não refaz as áreas da Home.
    if (error) void retrySession();
    if (!groupId) return;
    // Repete só o que falhou ou ainda não resolveu (o timeout de uma leitura não refaz as outras).
    const targets: HomeReadTarget[] = [];
    if (!upcomingLoaded || upcomingError) targets.push("upcoming");
    if (!feesLoaded || feesError) targets.push("payments");
    if (!seasonLoaded || seasonError) targets.push("season");
    runReads(targets);
  }

  // Promovido da fila: o card ganha o brilho dourado uma vez quando o status muda de "Na fila" para "Confirmado".
  useEffect(() => {
    const status = upcoming?.myStatus;
    if (lastStatus.current === "Waitlisted" && status === "Confirmed") setPromoted(true);
    lastStatus.current = status;
  }, [upcoming?.myStatus]);

  const refreshWindow = useCallback(async (matchId: string) => {
    const identityAtStart = identityRef.current;
    const writeMark = writeSeq.current;
    const updated = await api.getMatch(matchId, AWAIT_REVALIDATION);
    if (identityRef.current !== identityAtStart || writeSeq.current !== writeMark) return;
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
    // A moldura vem do layout compartilhado (app/(app)/layout.tsx); a página só define o conteúdo.
    return (
      <>
        <InstallAppBanner />
        <HomeSkeleton />
      </>
    );
  }
  if (error && !user) {
    // Sessão sem identidade confirmada: cabeçalho e banner ficam; a ação oferece repetir a leitura.
    return (
      <>
        <InstallAppBanner />
        <Card tone="subtle" className="flex flex-col gap-3">
          <div role="alert" className="flex flex-col items-start gap-3">
            <p className="flex items-center gap-2 text-body text-danger">
              <Icon name="warning" />
              <span className="text-pretty">{error}</span>
            </p>
            <p className="text-body text-fg-muted">Não foi possível carregar sua sessão. Confira a conexão e tente de novo.</p>
            <Button variant="secondary" loading={sessionRetrying} onClick={() => void retrySession()}>
              Tentar de novo
            </Button>
          </div>
        </Card>
      </>
    );
  }

  async function join() {
    if (!upcoming) return;
    const identityAtStart = identityRef.current;
    setBusy(true);
    setMsg(null);
    try {
      const updated = await api.joinMatch(upcoming.match.id);
      if (identityRef.current !== identityAtStart) return;
      // A resposta da escrita é a mais nova: leituras disparadas antes dela não podem repintar.
      writeSeq.current += 1;
      setUpcoming(updated);
      setUpcomingLoaded(true);
      setUpcomingError(null);
      setPulse((n) => n + 1);
      toast.show(updated.myStatus === "Waitlisted" ? "Você entrou na fila de espera." : "Presença confirmada.", "success");
    } catch (e) {
      if (identityRef.current !== identityAtStart) return;
      setMsg(e instanceof Error ? e.message : "Não foi possível atualizar sua presença.");
    } finally {
      // Uma escrita da conta anterior não pode apagar o "ocupado" de uma escrita da nova.
      if (identityRef.current === identityAtStart) setBusy(false);
    }
  }

  async function leave() {
    if (!upcoming) return;
    const identityAtStart = identityRef.current;
    setBusy(true);
    setMsg(null);
    try {
      const updated = await api.leaveMatch(upcoming.match.id);
      if (identityRef.current !== identityAtStart) return;
      writeSeq.current += 1;
      setUpcoming(updated);
      setUpcomingLoaded(true);
      setUpcomingError(null);
      setConfirmLeave(false);
      setPulse((n) => n + 1);
      // A saída invalida myPayments (a multa é lançada na mesma transação): busca os valores
      // vigentes sem repetir o POST. A leitura anterior em voo já está descartada pela guarda.
      runReads(["payments"]);
      toast.show("Você saiu da lista.", "info");
    } catch (e) {
      if (identityRef.current !== identityAtStart) return;
      setConfirmLeave(false);
      setMsg(e instanceof Error ? e.message : "Não foi possível sair da lista.");
    } finally {
      if (identityRef.current === identityAtStart) setBusy(false);
    }
  }

  const stagePrimary = !plan.overdueFee && (plan.stage.kind === "play" || plan.stage.kind === "confirm");
  const pendingPrimary = !plan.overdueFee && !stagePrimary;
  const name = playerDisplayName(user?.registeredName, user?.nickname);
  const fine = upcoming?.leaveFineAmount;
  const shortcut = paymentsShortcut(plan);
  // A ação só pinta quando a próxima partida e as diárias já resolveram: a diária que chega depois
  // não empurra o card de etapa nem o hero (app-performance / layout estável). Sem grupo, a ausência
  // de dados é real (nenhuma lista aberta), não um skeleton eterno.
  const actionLoaded = groupId ? upcomingLoaded && feesLoaded : Boolean(userId);
  /** Falha inicial da ação (sem snapshot): nunca vira "Nenhuma lista aberta ainda". */
  const actionError = !upcomingLoaded ? (upcomingError ?? (groupId ? null : error)) : null;

  return (
    <>
      <InstallAppBanner />
      <div className="flex flex-col gap-6">
        <Hero
          name={name}
          greetingText={greeting(new Date(), timeZone, isMatchDay(upcoming, new Date(), timeZone))}
          role={roleLoaded ? (isGoalkeeper ? "Jogador · Goleiro" : "Jogador · Linha") : null}
          stats={seasonLoaded && roleLoaded ? heroStats(season, user?.playerProfileId, isGoalkeeper) : null}
          animate={animateHero}
        />

        <div data-home-action className="flex flex-col gap-6">
          {actionError ? (
            <ReadErrorCard message={actionError} busy={pendingReads.includes("upcoming") || sessionRetrying} onRetry={retryHome} />
          ) : !actionLoaded ? (
            <HomeActionSkeleton />
          ) : (
            <>
              {plan.overdueFee ? <FeeCard fee={plan.overdueFee} extra={plan.overdueCount - 1} primary timeZone={timeZone} /> : null}

              {/* P3: a diária pendente é a ação principal e vem antes da próxima partida, como no Stitch. */}
              {plan.pendingFee && pendingPrimary ? <FeeCard fee={plan.pendingFee} primary timeZone={timeZone} /> : null}

              {/* Troca de etapa: crossfade + 8 px (fade com menos movimento). */}
              <div key={key} className="fa-stage-in">
                <StageCard
                  stage={plan.stage}
                  primary={stagePrimary}
                  busy={busy}
                  msg={msg}
                  readError={upcomingError}
                  retrying={pendingReads.includes("upcoming")}
                  onRetry={retryHome}
                  timeZone={timeZone}
                  isAdmin={isAdmin}
                  pulse={pulse}
                  promoted={promoted}
                  onJoin={join}
                  onLeave={() => setConfirmLeave(true)}
                  secondaryFee={Boolean(plan.overdueFee)}
                />
              </div>

              {plan.pendingFee && !pendingPrimary ? <FeeCard fee={plan.pendingFee} primary={false} timeZone={timeZone} /> : null}

              {shortcut ? <PaymentsShortcut title={shortcut.title} text={shortcut.text} /> : null}

              {/* Diárias/estatísticas são complementares: falham sem esconder a etapa, mas oferecem repetir. */}
              {feesError || seasonError ? (
                <ReadErrorCard
                  message={feesError ?? seasonError ?? "Não foi possível carregar alguns dados."}
                  busy={pendingReads.includes("payments") || pendingReads.includes("season")}
                  onRetry={retryHome}
                />
              ) : null}
            </>
          )}
        </div>

        {isAdmin ? (
          <section className="flex flex-col gap-3">
            <SectionTitle>Admin</SectionTitle>
            <ShortcutLink
              href="/admin"
              icon="verified_user"
              title="Abrir central do admin"
              text="Rodada, sorteio, súmula, elenco e mensalidades."
            />
          </section>
        ) : null}

        {/* Sessão com dados em tela: o aviso fica no fim para não empurrar hero e ação já exibidos.
            Quando a própria ação já mostra a falha (sem snapshot/grupo), um só aviso basta. */}
        {error && !actionError ? <ReadErrorCard message={error} busy={sessionRetrying} onRetry={retryHome} /> : null}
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
    </>
  );
}

/** Falha de leitura: aviso acessível com ação que repete só as leituras (nunca uma escrita). */
function ReadErrorCard({ message, busy, onRetry }: { message: string; busy: boolean; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-card border border-danger/40 bg-danger-bg p-4 text-danger">
      <p className="flex items-start gap-2 text-body">
        <Icon name="warning" size={18} />
        <span className="text-pretty">{message}</span>
      </p>
      <Button variant="secondary" loading={busy} onClick={onRetry}>
        Tentar de novo
      </Button>
    </div>
  );
}

function Hero({ name, greetingText, role, stats, animate }: { name: string; greetingText: string; role: string | null; stats: { value: string; label: string }[] | null; animate: boolean }) {
  return (
    <Card as="section" aria-label="Seu resumo" className={`!p-0 ${animate ? "fa-stage-in" : ""}`}>
      <div className="flex items-center gap-3 p-4">
        <Avatar name={name} size="lg" brand />
        <div className="flex min-w-0 flex-col gap-1">
          <Overline brand>{greetingText}</Overline>
          <h1 className="break-words font-display text-display-hero uppercase italic text-fg">{name}</h1>
          {/* Função só depois da última pelada: nunca pinta "Linha" para então virar "Goleiro". */}
          <p className="min-h-4 text-caption text-fg-muted">{role ?? <Skeleton className="h-4 w-24" />}</p>
        </div>
      </div>
      <dl className="grid grid-cols-3 divide-x divide-line-subtle border-t border-line-subtle py-3">
        {stats
          ? stats.map((s) => (
              <div key={s.label} className="flex min-w-0 flex-col gap-1 px-3">
                <dd className="font-display text-display-stat tabular-nums text-fg">{s.value}</dd>
                <dt className="text-overline uppercase text-fg-muted max-[359px]:min-h-6">{s.label}</dt>
              </div>
            ))
          : HERO_STAT_SKELETON}
      </dl>
    </Card>
  );
}

const HERO_STAT_SKELETON = [0, 1, 2].map((i) => (
  <div key={i} className="flex min-w-0 flex-col gap-1 px-3">
    <dd className="h-7">
      <Skeleton className="h-7 w-10" />
    </dd>
    <dt className="max-[359px]:min-h-6">
      <Skeleton className="h-3 w-16 max-w-full" />
    </dt>
  </div>
));

/** Home carregando: hero e card de ação nas mesmas medidas do conteúdo final (app-performance). */
function HomeSkeleton() {
  return (
    <SkeletonScreen label="Carregando a home" className="flex flex-col gap-6">
      <div className="rounded-card border border-line-subtle bg-card">
        <div className="flex items-center gap-3 p-4">
          <Skeleton className="h-16 w-16 shrink-0" rounded="rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-8 w-40 max-w-full" />
            <Skeleton className="h-4 w-24" />
          </div>
        </div>
        <dl className="grid grid-cols-3 divide-x divide-line-subtle border-t border-line-subtle py-3">{HERO_STAT_SKELETON}</dl>
      </div>
      <HomeActionSkeleton />
    </SkeletonScreen>
  );
}

/** Card da próxima ação no formato de um card de partida; reserva a altura até os dados chegarem. */
function HomeActionSkeleton() {
  return (
    <SkeletonScreen label="Carregando a próxima ação" className="flex flex-col gap-3">
      <div className="flex min-h-6 items-center justify-between gap-3">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-3 w-24" />
      </div>
      <div className="flex flex-col divide-y divide-line-subtle rounded-card border border-line-subtle bg-card">
        <div className="flex items-center gap-3 p-4">
          <Skeleton className="h-20 w-14 shrink-0" rounded="rounded-control" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-full" />
          </div>
        </div>
        <div className="flex flex-col gap-2 px-4 py-3">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-1.5 w-full" rounded="rounded-full" />
        </div>
        <div className="p-4">
          <Skeleton className="h-11 w-full" rounded="rounded-full" />
        </div>
      </div>
    </SkeletonScreen>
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
    : primary
      ? "rounded-card border border-[color:var(--brand-deep)] bg-card fa-brand-surface p-4"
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

/** Linha de atalho: ícone, título, apoio curto e seta. */
function ShortcutLink({ href, icon, title, text }: { href: string; icon: IconName; title: string; text: string }) {
  return (
    <Link
      href={href}
      className={`press flex min-h-touch items-center gap-3 rounded-card border border-line-subtle bg-card p-4 transition-colors duration-instant ease-standard hover:bg-raised ${focusRing}`}
    >
      <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-control border border-line-subtle bg-subtle text-fg-secondary">
        <Icon name={icon} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-subtitle text-fg">{title}</span>
        <span className="text-body text-fg-muted">{text}</span>
      </span>
      <Icon name="chevron_right" className="shrink-0 text-fg-muted" />
    </Link>
  );
}

/** Atalho de Pagamentos & Pix da Home, com o título e o texto de cada etapa do Stitch. */
function PaymentsShortcut({ title, text }: { title: string; text: string }) {
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>Pagamentos</SectionTitle>
      <ShortcutLink href="/pagamentos" icon="qr_code_2" title={title} text={text} />
    </section>
  );
}

function StageCard({
  stage,
  primary,
  busy,
  msg,
  readError,
  retrying,
  onRetry,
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
  /** Falha da leitura da próxima partida: mantém o dado exibido e oferece repetir só o GET. */
  readError: string | null;
  retrying: boolean;
  onRetry: () => void;
  timeZone: string;
  isAdmin: boolean;
  pulse: number;
  promoted: boolean;
  onJoin: () => void;
  onLeave: () => void;
  secondaryFee: boolean;
}) {
  // Falha de escrita (sem repetição automática) e falha de leitura (com Tentar de novo) podem
  // coexistir: as duas ficam visíveis; só o botão repete GETs.
  const error = msg || readError ? (
    <>
      {msg ? (
        <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
          {msg}
        </p>
      ) : null}
      {readError ? (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-control bg-danger-bg p-3 text-body text-danger">
          <p className="text-pretty">{readError}</p>
          <Button variant="secondary-compact" loading={retrying} onClick={onRetry}>
            Tentar de novo
          </Button>
        </div>
      ) : null}
    </>
  ) : null;

  if (stage.kind === "none") {
    return (
      <section className="flex flex-col gap-3">
        <SectionTitle>Próxima partida</SectionTitle>
        <Card className="flex flex-col items-start gap-3">
          <p className="text-body text-fg-muted">Nenhuma lista aberta ainda. Você recebe um aviso quando o admin liberar.</p>
          {isAdmin ? (
            <Link href="/partida" className={buttonClass("secondary")}>
              Criar partida
            </Link>
          ) : null}
          {error}
        </Card>
      </section>
    );
  }

  const { match, myStatus, myWaitlistPosition, registrationWindows, groupTimeZoneId } = stage.detail;
  const windowNotice = registrationWindows ? registrationWindowMessage(registrationWindows, groupTimeZoneId ?? timeZone) : null;
  const live = stage.kind === "play" && match.status === "InProgress";
  const full = match.spotsRemaining <= 0;
  const [day, time] = splitWhen(whenText(match.startsAt, timeZone));
  // Hoje/Amanhã ficam à vista; nas outras datas o bloco de calendário já mostra o dia, então o texto fica só para leitor de tela.
  const nearDay = day === "Hoje" || day === "Amanhã";
  const eyebrow = stageEyebrow(stage);
  const status = myStatus === "Confirmed" ? (
    <StatusBadge tone="success">
      <Icon name="check_circle" size={16} />
      Você está Confirmado
    </StatusBadge>
  ) : myStatus === "Waitlisted" ? (
    <StatusBadge tone="warning">
      <Icon name="hourglass_top" size={16} />
      {myWaitlistPosition ? `Na fila · posição #${myWaitlistPosition}` : "Na fila"}
    </StatusBadge>
  ) : null;

  return (
    <section className="flex flex-col gap-3">
      <SectionTitle
        aside={
          <span className={`inline-flex items-center gap-1.5 text-overline uppercase ${live ? "text-success" : "text-fg-brand"}`}>
            {live ? <span aria-hidden="true" className="h-2 w-2 rounded-full bg-team-green" /> : null}
            {eyebrow}
          </span>
        }
      >
        {live ? "Rolando agora" : "Próxima pelada"}
      </SectionTitle>
      <Card
        tone={primary ? "hero" : "default"}
        className={`relative flex flex-col divide-y divide-line-subtle overflow-hidden !p-0 ${live ? "!border-team-green" : ""} ${promoted ? "fa-promote-glow" : ""}`}
      >
        <div className="flex items-center gap-3 p-4">
          <DateBlock iso={match.startsAt} timeZone={timeZone} tone={live ? "live" : "brand"} />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
            <h3 className="font-display text-display-card text-fg">{peladaName(match)}</h3>
            <p className="text-body text-fg-muted">
              <span className={nearDay ? undefined : "sr-only"}>{day} · </span>
              {time} · {match.location}
            </p>
            {status}
          </div>
        </div>

        <div className="flex flex-col gap-2 px-4 py-3">
          <p className="flex items-baseline justify-between gap-2">
            <span key={pulse} className={`text-body-strong tabular-nums text-fg ${pulse > 0 ? "fa-pop-bump" : ""}`}>
              {match.confirmedCount}/{match.playerLimit} vagas
            </span>
            {match.waitlistCount > 0 ? <span className="text-caption tabular-nums text-fg-muted">{match.waitlistCount} na fila</span> : null}
          </p>
          <Meter value={match.confirmedCount} max={match.playerLimit} barClassName={full ? "bg-action" : "bg-success"} />
        </div>

        <div className="flex flex-col gap-3 p-4">
          {stage.kind === "confirm" ? (
            <>
              {!stage.joined && windowNotice ? <p className="text-body text-fg-secondary">{windowNotice}</p> : null}
              <div className="flex flex-col gap-2">{confirmActions(stage.joined)}</div>
            </>
          ) : stage.kind === "play" ? (
            <>
              <p className="text-body text-fg-secondary">
                {match.status === "InProgress" ? "A pelada está rolando." : match.status === "AwaitingClose" ? "Jogo encerrado, aguardando a súmula." : "Os times foram sorteados."}
              </p>
              <Link href="/partida" className={buttonClass(primary ? "primary" : "secondary", true)}>
                {match.status === "Drawn" ? "Ver meu time" : "Ver time e placar"}
                <Icon name="arrow_forward" />
              </Link>
            </>
          ) : (
            <>
              <p className="text-body text-fg-secondary">
                {matchStatusLabel(match.status)}
                {myStatus && !status ? (
                  <>
                    {" "}
                    · Você: <strong className="text-fg">{registrationStatusLabel(myStatus)}</strong>
                  </>
                ) : null}
              </p>
              <Link href="/partida" className={buttonClass("secondary", true)}>
                Ver detalhes
              </Link>
            </>
          )}
          {error}
        </div>
      </Card>
    </section>
  );

  function confirmActions(joined: boolean) {
    const canJoin = registrationWindows?.canJoinNow !== false;
    const joinLabel = !full ? (secondaryFee ? "Confirmar vaga" : "Confirmar presença") : "Entrar na fila";
    if (joined)
      return (
        <>
          <Link href="/partida" className={buttonClass(primary ? "primary" : "secondary", true)}>
            Ver lista e fila
            <Icon name="arrow_forward" />
          </Link>
          <Button variant="ghost" onClick={onLeave} disabled={busy} className="self-center">
            Sair da lista
          </Button>
        </>
      );
    if (registrationWindows?.isAdminEarlyBypass)
      return (
        <Link href="/partida" className={buttonClass(primary ? "primary" : "secondary", true)}>
          Entrar antes na fila
        </Link>
      );
    if (!primary)
      return (
        <ButtonPair>
          <Button variant="secondary-compact" loading={busy} disabled={!canJoin} onClick={onJoin}>
            {joinLabel}
          </Button>
          <Link href="/partida" className={buttonClass("secondary-compact", true)}>
            Ver lista
          </Link>
        </ButtonPair>
      );
    return (
      <>
        <Button variant="primary" fullWidth loading={busy} disabled={!canJoin} onClick={onJoin} trailingIcon="arrow_forward">
          {joinLabel}
        </Button>
        <Link href="/partida" className={buttonClass("ghost", false, "self-center")}>
          Ver lista
        </Link>
      </>
    );
  }
}

/** "Hoje · 20:00" → ["Hoje", "20:00"]. */
function splitWhen(text: string): [string, string] {
  const at = text.lastIndexOf(" · ");
  return at < 0 ? [text, ""] : [text.slice(0, at), text.slice(at + 3)];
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
