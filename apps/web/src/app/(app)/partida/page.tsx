"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmedTeams } from "@/components/live/ConfirmedTeams";
import { PublicLiveDay } from "@/components/live/PublicLiveDay";
import { asList } from "@/components/admin/collections";
import { AdminConfirmButton } from "@/components/admin/AdminConfirmButton";
import { RegistrationControls, RegistrationReasonDialog } from "@/components/admin/RegistrationControls";
import { formatRegistrationTime, registrationWindowMessage } from "@/lib/registrationWindows";
import { useRegistrationWindowRefresh } from "@/lib/useRegistrationWindowRefresh";
import { AdminSearch } from "@/components/admin/AdminSearch";
import { RowMenu } from "@/components/admin/RowMenu";
import { focusRing, inputClass } from "@/components/admin/ui";
import { filterRegistrations, formatMoney } from "@/lib/adminFilters";
import { api, Draw, MatchDetail, MatchSummary, type RegistrationPlayer, type WaitlistPlacement } from "@/lib/api";
import { Icon } from "@/components/icons/Icon";
import {
  Button,
  ButtonPair,
  buttonClass,
  Card,
  ConfirmDialog,
  EmptyState,
  DateBlock,
  Meter,
  Overline,
  PersonList,
  PersonRow,
  ScreenTitle,
  SectionTitle,
  Select,
  Skeleton,
  SkeletonScreen,
  StatCard,
  StatGrid,
  StatusBadge,
  type StatusTone,
} from "@/components/ui";
import { TabRail } from "@/components/TabRail";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { formatRating } from "@/lib/ratings";
import { deriveRoundStep, MIN_PLAYERS_TO_DRAW } from "@/lib/roundStep";
import { isLineupFrozen } from "@/lib/teams";
import { matchStatusLabel, useSession } from "@/lib/useSession";

/** O motivo fica no histórico do grupo; a API exige 5 a 300 caracteres. */
const ADMIN_MOVE_REASON = "Movido para a fila pelo admin na lista da partida.";

/** A API pode devolver null no lugar das listas de inscritos; a tela trata como vazias. */
function withRegistrationLists(detail: MatchDetail): MatchDetail {
  return { ...detail, confirmed: asList(detail.confirmed), waitlist: asList(detail.waitlist) };
}

/** "qui., 26 de nov., 20:00" no fuso do grupo. */
function formatWhen(iso: string, timeZone?: string) {
  const date = new Date(iso);
  const day = date.toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    timeZone,
  });
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone });
  return `${day}, ${time}`;
}

function statusTone(status: string): StatusTone {
  switch (status) {
    case "RegistrationOpen":
      return "success";
    case "Drawn":
    case "InProgress":
    case "AwaitingClose":
      return "warning";
    case "Cancelled":
      return "danger";
    default:
      return "info";
  }
}

/** Partida carregando: título, card do resumo e listas no formato final (app-performance). */
function PartidaSkeleton({ withHeader = true }: { withHeader?: boolean }) {
  return (
    <SkeletonScreen label="Carregando a partida" className="flex flex-col gap-5">
      {withHeader ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-9 w-56 max-w-full" />
        </div>
      ) : null}

      <div className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-6 w-28" rounded="rounded-badge" />
          <Skeleton className="h-6 w-24" rounded="rounded-badge" />
        </div>
        <Skeleton className="h-11 w-full" rounded="rounded-control" />
        <Skeleton className="h-11 w-full" rounded="rounded-control" />
      </div>

      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-32" />
        <div className="flex flex-col gap-0 overflow-hidden rounded-card border border-line-subtle bg-card">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3 border-b border-line-subtle px-4 py-3 last:border-b-0">
              <Skeleton className="h-5 w-6 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
              <Skeleton className="h-6 w-16 shrink-0" rounded="rounded-badge" />
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-card border border-line-subtle bg-card p-4">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-20" />
      </div>
    </SkeletonScreen>
  );
}

export default function PartidaPage() {
  const { user, group, loading, error } = useSession();
  const groupId = group?.id;
  const isAdmin = !!group && !!user?.memberships.some(
    (membership) => membership.groupId === group.id && membership.role === "Admin" && membership.status === "Active",
  );
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [matchesError, setMatchesError] = useState<string | null>(null);
  const [retryingMatches, setRetryingMatches] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [switchFineOpen, setSwitchFineOpen] = useState<"Line" | "Goalkeeper" | null>(null);
  /** Cada toque remonta o ícone e reinicia a animação de girar uma vez. */
  const [refreshKey, setRefreshKey] = useState(0);

  const [draw, setDraw] = useState<Draw | null>(null);
  /** Sorteio como está (prévia ou confirmado), só para o stepper do admin. */
  const [rawDraw, setRawDraw] = useState<Draw | null>(null);
  const [query, setQuery] = useState("");
  const [earlyJoin, setEarlyJoin] = useState(false);
  const [matchChoices, setMatchChoices] = useState<MatchSummary[]>([]);
  const [chosenMatchId, setChosenMatchId] = useState("");
  /** O link "Adicionar convidado na fila" da tela Reordenar fila chega em ?inscrever=fila. */
  const [autoEnroll, setAutoEnroll] = useState<WaitlistPlacement | undefined>(undefined);

  /** Só a escalação confirmada e ainda válida aparece na tela da partida. */
  const drawRequestRef = useRef(0);
  const loadDraw = useCallback(async (matchId: string) => {
    const request = ++drawRequestRef.current;
    const d = await api.getDraw(matchId).catch(() => null);
    if (drawRequestRef.current !== request) return;
    setRawDraw(d);
    setDraw(d && d.status === "Confirmed" && !d.rosterChanged ? d : null);
  }, []);

  const reloadRequestRef = useRef(0);
  const reload = useCallback(
    async (groupId: string): Promise<boolean> => {
      const request = ++reloadRequestRef.current;
      drawRequestRef.current += 1;
      let d: MatchDetail | null;
      try {
        d = chosenMatchId ? await api.getMatch(chosenMatchId) : await api.upcomingMatch(groupId);
      } catch (e) {
        if (reloadRequestRef.current !== request) return false;
        throw e;
      }
      if (reloadRequestRef.current !== request) return false;
      setDetail(d ? withRegistrationLists(d) : null);
      if (d) await loadDraw(d.match.id);
      else {
        setDraw(null);
        setRawDraw(null);
      }
      if (reloadRequestRef.current !== request) return false;
      setLoaded(true);
      return true;
    },
    [chosenMatchId, loadDraw],
  );

  useEffect(() => {
    if (!group) return;
    setLoadError(null);
    setRetrying(false);
    reload(group.id).catch((e) => {
      setLoadError(e instanceof Error ? e.message : "Não foi possível carregar a lista.");
      setLoaded(true);
    });
  }, [group, reload]);

  /** Só repete a leitura da partida; ações de escrita continuam com o próprio fluxo. */
  const retryLoad = useCallback(async () => {
    if (!group) return;
    setRetrying(true);
    try {
      const applied = await reload(group.id);
      if (applied) setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Não foi possível carregar a lista.");
    } finally {
      setRetrying(false);
    }
  }, [group, reload]);

  /**
   * Token da leitura do histórico vigente: cada leitura (inicial ou retry) e cada troca de
   * contexto (grupo ou acesso) o substitui, então uma resposta tardia de outro grupo é
   * descartada em vez de substituir as opções ou o erro do grupo atual.
   */
  const matchesRequestRef = useRef(0);

  /** Só repete a leitura do histórico de partidas; criar partida continua no formulário próprio. */
  const loadMatches = useCallback(async (targetGroupId: string) => {
    const request = ++matchesRequestRef.current;
    try {
      const choices = await api.listMatches(targetGroupId);
      if (matchesRequestRef.current !== request) return request;
      setMatchChoices(asList(choices));
      setMatchesError(null);
    } catch (error) {
      if (matchesRequestRef.current !== request) return request;
      setMatchesError(error instanceof Error ? error.message : "Não foi possível listar as partidas.");
    }
    return request;
  }, []);

  useEffect(() => {
    // Troca de grupo ou perda de acesso invalida a leitura/retry em voo e tira da tela o
    // histórico e o erro do contexto anterior antes de ler o novo.
    matchesRequestRef.current += 1;
    setMatchChoices([]);
    setMatchesError(null);
    setRetryingMatches(false);
    if (!isAdmin || !groupId) return;
    void loadMatches(groupId);
    return () => {
      matchesRequestRef.current += 1;
    };
  }, [groupId, isAdmin, loadMatches]);

  const retryMatches = useCallback(async () => {
    if (!groupId || !isAdmin) return;
    setRetryingMatches(true);
    let request: number | undefined;
    try {
      request = await loadMatches(groupId);
    } finally {
      // Um retry de outro contexto não pode encerrar o ocupado do retry vigente.
      if (request !== undefined && matchesRequestRef.current === request) {
        setRetryingMatches(false);
      }
    }
  }, [groupId, isAdmin, loadMatches]);

  useEffect(() => {
    if (!isAdmin) return;
    const requested = new URLSearchParams(window.location.search).get("inscrever");
    if (requested === "fila") setAutoEnroll("Waitlist");
  }, [isAdmin]);

  const refreshWindow = useCallback(async (matchId: string) => {
    const updated = withRegistrationLists(await api.getMatch(matchId, { awaitRevalidation: true }));
    setDetail((current) => current?.match.id === matchId && (current.version ?? 0) <= (updated.version ?? 0) ? updated : current);
  }, []);
  useRegistrationWindowRefresh(detail, refreshWindow);

  /** Executa uma ação, mostra o estado persistido devolvido pela API e anuncia o resultado. */
  async function run(action: () => Promise<MatchDetail | void>, success: string) {
    setBusy(true);
    setMsg(null);
    setNotice(null);
    try {
      const result = await action();
      if (result) {
        setDetail(withRegistrationLists(result));
        await loadDraw(result.match.id); // desistência/remoção pode invalidar a escalação
      } else if (group) await reload(group.id);
      setNotice(success);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Erro");
      if (group) await reload(group.id).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <PartidaSkeleton />;
  if (error) return <p className="p-lg text-danger">{error}</p>;

  const match = detail?.match;
  const activeDraw = draw && match && draw.matchId === match.id ? draw : null;
  const activeRawDraw = rawDraw && match && rawDraw.matchId === match.id ? rawDraw : null;
  const canJoin = !detail?.myStatus || detail.myStatus === "Withdrawn" || detail.myStatus === "Removed";
  // Mesma política da API: depois do início, ninguém sai nem é removido (elenco preservado).
  const frozen = match ? isLineupFrozen(match.status) : false;
  const windows = detail?.registrationWindows;
  const zone = detail?.groupTimeZoneId ?? group?.timeZoneId ?? "UTC";
  const windowNotice = windows ? registrationWindowMessage(windows, zone) : null;
  const fine = detail?.leaveFineAmount;
  const mySlot = detail?.mySlot ?? (detail?.myStatus === "Confirmed" || detail?.myStatus === "Waitlisted" ? "Line" : null);
  const canPlayGoalkeeper = detail?.canPlayGoalkeeper ?? false;
  const goalkeeperConfirmed = asList(detail?.goalkeeperConfirmed);
  const goalkeeperWaitlist = asList(detail?.goalkeeperWaitlist);
  const goalkeeperConfirmedCount = goalkeeperConfirmed.length || match?.goalkeeperConfirmedCount || 0;
  const goalkeeperWaitlistCount = goalkeeperWaitlist.length || match?.goalkeeperWaitlistCount || 0;
  const goalkeeperLimit = match?.goalkeeperLimit ?? 4;
  const canJoinNow = windows?.canJoinNow ?? (match?.status === "RegistrationOpen");
  /** Vínculo do jogador na pelada (selo de papel do resumo). */
  const myEntry = detail
    ? [
        ...asList(detail.confirmed),
        ...asList(detail.waitlist),
        ...goalkeeperConfirmed,
        ...goalkeeperWaitlist,
      ].find((p) => p.playerProfileId === user?.playerProfileId)
    : undefined;
  const myBond = myEntry?.priorityClass === "Monthly" ? "Mensalista" : myEntry?.priorityClass === "Casual" ? "Avulso" : null;

  const isSwitchTargetFull = (slot: "Line" | "Goalkeeper") => {
    if (slot === "Goalkeeper") {
      const confirmed = Math.max(goalkeeperConfirmedCount, match?.goalkeeperConfirmedCount ?? 0);
      const waitlist = Math.max(goalkeeperWaitlistCount, match?.goalkeeperWaitlistCount ?? 0);
      return confirmed >= goalkeeperLimit || waitlist > 0;
    }
    const confirmed = Math.max(asList(detail?.confirmed).length, match?.confirmedCount ?? 0);
    const waitlist = Math.max(asList(detail?.waitlist).length, match?.waitlistCount ?? 0);
    return confirmed >= (match?.playerLimit ?? 0) || waitlist > 0;
  };
  const runSlotSwitch = (slot: "Line" | "Goalkeeper") => {
    if (!match) return;
    void run(
      () => api.joinMatch(match.id, { slot, switchSlot: true }),
      slot === "Goalkeeper" ? "Inscrição registrada na lista de goleiros." : "Inscrição registrada.",
    );
  };
  const requestSlotSwitch = (slot: "Line" | "Goalkeeper") => {
    if (detail?.myStatus === "Confirmed" && typeof fine === "number" && fine > 0 && isSwitchTargetFull(slot)) {
      setSwitchFineOpen(slot);
      return;
    }
    runSlotSwitch(slot);
  };

  return (
    <div className="flex flex-col gap-6">
        {!isAdmin || !detail ? <ScreenTitle overline="LISTA DA PARTIDA" title="PRÓXIMA PELADA" /> : null}

        {isAdmin && matchChoices.length > 0 ? <Select
          label="Partida para administrar"
          value={chosenMatchId}
          disabled={busy}
          onChange={(event) => {
            const next = event.target.value;
            if (next === chosenMatchId) return;
            setLoaded(false);
            setEarlyJoin(false);
            setChosenMatchId(next);
            setQuery("");
          }}
        >
          <option value="">Próxima partida</option>
          {matchChoices.map((m) => (
            <option key={m.id} value={m.id}>
              {formatWhen(m.startsAt, zone)} · {m.title || "Partida"}
            </option>
          ))}
        </Select> : null}
        {isAdmin && detail ? <AdminRoundBar match={detail.match} draw={activeRawDraw} /> : null}

        <div aria-live="polite" role="status" className="sr-only">
          {notice ?? ""}
        </div>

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

        {isAdmin && matchesError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-danger/40 bg-danger-bg p-3 text-danger"
          >
            <p className="flex items-center gap-2 text-body">
              <Icon name="warning" />
              {matchesError}
            </p>
            <Button variant="secondary" loading={retryingMatches} onClick={retryMatches}>
              Tentar de novo
            </Button>
          </div>
        ) : null}

        {!loaded ? (
          <PartidaSkeleton withHeader={false} />
        ) : !detail || !match ? (
          loadError ? null : (
            <Card tone="subtle" className="flex flex-col gap-3">
              <EmptyState icon="event" title="Nenhuma partida aberta no momento.">
                A próxima lista aparece aqui assim que o admin abrir.
              </EmptyState>
              {isAdmin && group ? (
                <CreateMatchForm
                  groupId={group.id}
                  onCreated={(created) => {
                    setChosenMatchId(created.id);
                    setMatchChoices((current) => [created, ...current]);
                    setNotice(created.status === "Draft" ? "Rascunho criado. Configure as aberturas antes de liberar as inscrições." : "Partida criada e lista aberta.");
                  }}
                />
              ) : null}
            </Card>
          )
        ) : isAdmin ? (
          <>
            <AdminMatchView
              detail={detail}
              draw={activeDraw}
              query={query}
              onQueryChange={setQuery}
              busy={busy}
              msg={msg}
              notice={notice}
              meId={user?.playerProfileId ?? undefined}
              locked={frozen || match.status === "Cancelled" || match.status === "Completed"}
              autoEnroll={autoEnroll}
              onChanged={(updated) => {
                setDetail(withRegistrationLists(updated));
                void loadDraw(updated.match.id);
              }}
              onRemove={(p) => {
                void run(
                  () => api.removeRegistration(match.id, p.playerProfileId),
                  `${playerDisplayName(p.displayName)} removido ${p.status === "Waitlisted" ? "da fila" : "da lista"}.`,
                );
              }}
              onMove={(p) => {
                void run(
                  () => api.adjustRegistrationStatus(match.id, p.playerProfileId, {
                    reason: ADMIN_MOVE_REASON,
                    expectedVersion: detail.version ?? 0,
                    targetStatus: "Waitlisted",
                    promoteNext: true,
                  }),
                  `${playerDisplayName(p.displayName)} foi para a fila de espera.`,
                );
              }}
              onJoin={() => {
                if (windows?.isAdminEarlyBypass) setEarlyJoin(true);
                else void run(() => api.joinMatch(match.id), "Inscrição registrada.");
              }}
              onLeave={() => setLeaveOpen(true)}
            />
            {activeDraw ? <ConfirmedTeams draw={activeDraw} /> : null}
            {["Drawn", "InProgress", "AwaitingClose"].includes(match.status) ? <PublicLiveDay matchId={match.id} matchStatus={match.status} /> : null}
            {earlyJoin ? <RegistrationReasonDialog title="Entrar antes na fila de espera" onCancel={() => setEarlyJoin(false)}
              onSubmit={async (reason) => {
                const joined = await api.joinMatch(match.id, reason);
                setDetail(withRegistrationLists(joined));
                setEarlyJoin(false);
                setNotice(joined.myStatus === "Waitlisted" ? "Você entrou na fila de espera." : "Inscrição registrada.");
                void loadDraw(match.id);
              }}>
              <p>Se a sua janela ainda estiver fechada, você entrará no fim da fila de espera. O motivo ficará no histórico do grupo.</p>
            </RegistrationReasonDialog> : null}

            <ConfirmDialog
              open={leaveOpen}
              tone="danger"
              title="Sair da lista?"
              confirmLabel="Confirmar saída"
              cancelLabel="Manter minha vaga"
              busy={busy}
              onCancel={() => setLeaveOpen(false)}
              onConfirm={() => {
                setLeaveOpen(false);
                void run(() => api.leaveMatch(match.id), "Você saiu da lista.");
              }}
            >
              <p>Sua vaga será liberada e o admin será avisado da sua ausência.</p>
              <p className="mt-2">
                {typeof fine === "number"
                  ? `Sair agora gera multa de ${formatMoney(fine)}`
                  : "Cancelamentos dentro do prazo não geram multa."}
              </p>
            </ConfirmDialog>
          </>
        ) : (
          <>
            <Card tone="hero" className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <DateBlock iso={match.startsAt} timeZone={zone} />
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <h2 className="break-words text-balance font-display text-display-card text-fg">{match.title || "Partida"}</h2>
                  <p className="text-body text-fg-muted">
                    {formatWhen(match.startsAt, zone)} · {match.location}
                  </p>
                  <StatusBadge tone={statusTone(match.status)}>{matchStatusLabel(match.status)}</StatusBadge>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 empty:hidden" aria-label="Sua situação">
                {detail.myStatus === "Confirmed" ? (
                  <StatusBadge tone={mySlot === "Goalkeeper" ? "brand" : "success"} className="!whitespace-normal">
                    <Icon name={mySlot === "Goalkeeper" ? "sports_handball" : "check_circle"} size={14} />
                    {mySlot === "Goalkeeper"
                      ? `Você está na lista de goleiros · ${myBond ?? "Avulso"}`
                      : `Você está na lista de linha · ${myBond ?? "Avulso"}`}
                  </StatusBadge>
                ) : detail.myStatus === "Waitlisted" ? (
                  <StatusBadge tone="warning">
                    {mySlot === "Goalkeeper"
                      ? `Na fila de goleiros${detail.myWaitlistPosition ? ` · ${detail.myWaitlistPosition}º` : ""}`
                      : `Na fila${detail.myWaitlistPosition ? ` · ${detail.myWaitlistPosition}º` : ""}`}
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="info">Fora da lista</StatusBadge>
                )}
              </div>

              {frozen ? (
                <p className="text-caption text-fg-muted text-pretty">Elenco fechado após o início. Não vai jogar? Avise o admin.</p>
              ) : null}

              <div className="flex flex-col gap-2">
                {canJoin ? (
                  <Button
                    fullWidth
                    disabled={busy || !canJoinNow}
                    onClick={() => {
                      if (windows?.isAdminEarlyBypass) setEarlyJoin(true);
                      else void run(() => api.joinMatch(match.id), "Inscrição registrada.");
                    }}
                  >
                    {windows?.isAdminEarlyBypass ? "Entrar antes na fila" : "Entrar na lista"}
                  </Button>
                ) : null}
                {!canJoin && !frozen && mySlot === "Line" && canPlayGoalkeeper ? (
                  <Button
                    fullWidth
                    disabled={busy || !canJoinNow}
                    onClick={() => requestSlotSwitch("Goalkeeper")}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon name="sports_handball" size={18} />
                      Entrar na lista de goleiros
                    </span>
                  </Button>
                ) : null}
                {!canJoin && !frozen && mySlot === "Goalkeeper" ? (
                  <Button
                    variant="secondary"
                    fullWidth
                    disabled={busy || !canJoinNow}
                    onClick={() => requestSlotSwitch("Line")}
                  >
                    Entrar na lista
                  </Button>
                ) : null}
                <div className={!canJoin && !frozen ? "grid grid-cols-2 gap-2 [&>*]:min-w-0" : "grid"}>
                <Button variant="secondary-compact" disabled={busy} onClick={() => {
                  setRefreshKey((key) => key + 1);
                  void run(async () => undefined, "Lista atualizada.");
                }}>
                  <span className="inline-flex items-center gap-2">
                    <Icon
                      key={refreshKey}
                      name="refresh"
                      size={18}
                      className={refreshKey > 0 ? "animate-[spin_280ms_var(--ease-standard)_1] motion-reduce:animate-none" : undefined}
                    />
                    Atualizar lista
                  </span>
                </Button>
                {!canJoin && !frozen ? (
                  <Button
                    variant="ghost"
                    fullWidth
                    disabled={busy}
                    className="justify-center rounded-full !text-label hover:bg-danger-bg/40 hover:text-danger"
                    onClick={() => setLeaveOpen(true)}
                  >
                    Sair da lista
                  </Button>
                ) : null}
                </div>
              </div>

              {canPlayGoalkeeper && mySlot === "Line" ? (
                <p className="text-caption text-fg-muted text-pretty">
                  Você é apto para o gol: fica em uma lista por vez.
                </p>
              ) : null}

              {windows?.isConfigured && windows.monthlyOpensAt && windows.casualOpensAt ? (
                <p className="text-caption text-fg-muted">
                  Mensalistas: {formatRegistrationTime(windows.monthlyOpensAt, zone)} · Geral: {formatRegistrationTime(windows.casualOpensAt, zone)}
                </p>
              ) : null}
              {(canJoin || (!frozen && ((mySlot === "Line" && canPlayGoalkeeper) || mySlot === "Goalkeeper"))) && windowNotice ? (
                <p className="text-body text-fg-secondary" role="status">{windowNotice}</p>
              ) : null}
              {msg ? (
                <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
                  {msg}
                </p>
              ) : null}
              {notice ? <p className="text-label text-fg-muted">{notice}</p> : null}
            </Card>

            {["Drawn", "InProgress", "AwaitingClose"].includes(match.status) ? <PublicLiveDay matchId={match.id} matchStatus={match.status} /> : null}

            {activeDraw ? <ConfirmedTeams draw={activeDraw} meId={user?.playerProfileId ?? undefined} /> : null}

            {detail.myStatus === "Confirmed" ? (
              <Card
                as={Link}
                href="/pagamentos"
                className={`press flex min-h-touch items-center gap-3 transition-colors duration-fast ease-standard hover:bg-raised ${focusRing}`}
              >
                <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-control border border-line-subtle bg-subtle text-fg-secondary">
                  <Icon name="qr_code_2" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-subtitle text-fg">Pagamentos &amp; Pix</span>
                  <span className="text-body text-fg-muted">A diária é lançada quando o admin fecha a rodada.</span>
                </span>
                <Icon name="chevron_right" className="shrink-0 text-fg-muted" />
              </Card>
            ) : null}

            <section aria-label="Lista de linha" className="flex flex-col gap-3">
              <SectionTitle aside={`${match.confirmedCount}/${match.playerLimit} vagas · fila ${match.waitlistCount}`}>LISTA DE LINHA</SectionTitle>
              <Meter value={match.confirmedCount} max={match.playerLimit} barClassName={match.confirmedCount >= match.playerLimit ? "bg-action" : "bg-success"} />

              {activeDraw === null ? (
                <PlayerList
                  title="Confirmados"
                  players={detail.confirmed}
                  positionOf={(p) => detail.confirmed.findIndex((x) => x.registrationId === p.registrationId) + 1}
                  isAdmin={false}
                  canRemove={false}
                  busy={busy}
                  meId={user?.playerProfileId ?? undefined}
                  onRemove={() => undefined}
                  emptyTitle="Ninguém confirmado ainda."
                />
              ) : null}

              <PlayerList
                title="Fila de espera"
                players={detail.waitlist}
                isAdmin={false}
                canRemove={false}
                busy={busy}
                meId={user?.playerProfileId ?? undefined}
                onRemove={() => undefined}
                emptyTitle="Fila vazia"
                waitlist
              />
            </section>

            <GoalkeeperSection
              confirmed={goalkeeperConfirmed}
              waitlist={goalkeeperWaitlist}
              confirmedCount={goalkeeperConfirmedCount}
              waitlistCount={goalkeeperWaitlistCount}
              limit={goalkeeperLimit}
              canPlayGoalkeeper={canPlayGoalkeeper}
              canJoin={canJoin}
              canJoinNow={canJoinNow}
              busy={busy}
              frozen={frozen}
              meId={user?.playerProfileId ?? undefined}
              onJoin={() => void run(
                () => api.joinMatch(match.id, { slot: "Goalkeeper" }),
                "Inscrição registrada na lista de goleiros.",
              )}
            />

            <ConfirmDialog
              open={switchFineOpen !== null}
              tone="danger"
              title="Trocar de lista?"
              confirmLabel="Confirmar troca"
              cancelLabel="Manter minha vaga"
              busy={busy}
              onCancel={() => setSwitchFineOpen(null)}
              onConfirm={() => {
                const slot = switchFineOpen;
                setSwitchFineOpen(null);
                if (slot) runSlotSwitch(slot);
              }}
            >
              <p>
                Ao trocar para {switchFineOpen === "Goalkeeper" ? "a lista de goleiros" : "a lista de linha"}, sua vaga atual será liberada e você vai para o fim da fila se a lista estiver cheia.
              </p>
              <p className="mt-2">
                {typeof fine === "number"
                  ? `Trocar agora gera multa de ${formatMoney(fine)}`
                  : "Cancelamentos dentro do prazo não geram multa."}
              </p>
            </ConfirmDialog>

            {earlyJoin ? <RegistrationReasonDialog title="Entrar antes na fila de espera" onCancel={() => setEarlyJoin(false)}
              onSubmit={async (reason) => {
                const joined = await api.joinMatch(match.id, reason);
                setDetail(withRegistrationLists(joined));
                setEarlyJoin(false);
                setNotice(joined.myStatus === "Waitlisted" ? "Você entrou na fila de espera." : "Inscrição registrada.");
                void loadDraw(match.id);
              }}>
              <p>Se a sua janela ainda estiver fechada, você entrará no fim da fila de espera. O motivo ficará no histórico do grupo.</p>
            </RegistrationReasonDialog> : null}

            <ConfirmDialog
              open={leaveOpen}
              tone="danger"
              title="Sair da lista?"
              confirmLabel="Confirmar saída"
              cancelLabel="Manter minha vaga"
              busy={busy}
              onCancel={() => setLeaveOpen(false)}
              onConfirm={() => {
                setLeaveOpen(false);
                void run(() => api.leaveMatch(match.id), "Você saiu da lista.");
              }}
            >
              <p>Sua vaga será liberada e o admin será avisado da sua ausência.</p>
              <p className="mt-2">
                {typeof fine === "number"
                  ? `Sair agora gera multa de ${formatMoney(fine)}`
                  : "Cancelamentos dentro do prazo não geram multa."}
              </p>
            </ConfirmDialog>
          </>
        )}
      </div>
  );
}

function PlayerList({
  title,
  players,
  isAdmin,
  canRemove,
  busy,
  onRemove,
  emptyTitle,
  waitlist,
  positionOf,
  meId,
}: {
  title: string;
  players: MatchDetail["confirmed"];
  isAdmin: boolean;
  /** Admin com elenco ainda aberto (antes do início da partida). */
  canRemove: boolean;
  busy: boolean;
  onRemove: (p: MatchDetail["confirmed"][number]) => void;
  emptyTitle: string;
  waitlist?: boolean;
  /** Posição real na lista completa (a busca filtra sem renumerar). */
  positionOf?: (p: MatchDetail["confirmed"][number]) => number;
  /** Jogador logado, para o selo "Você". */
  meId?: string;
}) {
  return (
    <section aria-label={`${title} (${players.length})`} className="flex flex-col gap-2">
      {waitlist && players.length === 0 ? (
        // 04s: fila vazia é uma linha compacta com o estado à direita, não um bloco de estado vazio.
        <Card as="div" className="flex flex-wrap items-center justify-between gap-2 !py-3">
          <ListHeading title={title} count={players.length} />
          <span className="text-caption text-fg-muted">{emptyTitle}</span>
        </Card>
      ) : (
        <>
          <ListHeading title={title} count={players.length} />
          {players.length === 0 ? (
            <EmptyState icon={waitlist ? "hourglass_top" : "group"} title={emptyTitle}>
              {waitlist ? "Quem entrar agora fica no fim da fila." : "A lista ainda está vazia."}
            </EmptyState>
          ) : (
            <PersonList>
              {players.map((p, i) => {
                const name = playerDisplayName(p.displayName);
                const position = waitlist ? (p.waitlistPosition ?? i + 1) : (positionOf?.(p) ?? i + 1);
                return (
                  <PersonRow
                    key={p.registrationId}
                    name={name}
                    position={waitlist ? `${position}º` : `${position}.`}
                    waiting={waitlist}
                    isMe={p.playerProfileId === meId}
                    detail={isAdmin && p.skillRating !== null ? `Linha ${formatRating(p.skillRating)}` : undefined}
                  >
                    {isAdmin || canRemove ? (
                      <>
                        {isAdmin ? <StatusBadge tone="info">{p.priorityClass === "Monthly" ? "Mensalista" : "Avulso"}</StatusBadge> : null}
                        {canRemove ? (
                          <AdminConfirmButton
                            label="Remover"
                            question={`Remover ${name}?`}
                            confirmLabel="Remover"
                            disabled={busy}
                            className={`min-h-11 px-2 text-label text-danger underline disabled:opacity-50 ${focusRing}`}
                            onConfirm={() => onRemove(p)}
                          />
                        ) : null}
                      </>
                    ) : null}
                  </PersonRow>
                );
              })}
            </PersonList>
          )}
        </>
      )}
    </section>
  );
}

/** Subtítulo de lista dentro de uma seção: "Confirmados (15)". */
function ListHeading({ title, count }: { title: string; count: number }) {
  return (
    <h3 className="text-label text-fg-secondary">
      {title} <span className="tabular-nums text-fg-muted">({count})</span>
    </h3>
  );
}

/** Card separado da lista de linha (04s-G/04s-H): goleiros confirmados, fila própria e entrada restrita a aptos. */
function GoalkeeperSection({
  confirmed,
  waitlist,
  confirmedCount,
  waitlistCount,
  limit,
  canPlayGoalkeeper,
  canJoin,
  canJoinNow,
  busy,
  frozen,
  meId,
  onJoin,
}: {
  confirmed: RegistrationPlayer[];
  waitlist: RegistrationPlayer[];
  confirmedCount: number;
  waitlistCount: number;
  limit: number;
  canPlayGoalkeeper: boolean;
  canJoin: boolean;
  canJoinNow: boolean;
  busy: boolean;
  frozen: boolean;
  meId?: string;
  onJoin: () => void;
}) {
  const canRequest = canPlayGoalkeeper && canJoin && !frozen;
  return (
    <section aria-label="Lista de goleiros" className="flex flex-col gap-3">
      <SectionTitle aside={`${confirmedCount}/${limit} vagas · fila ${waitlistCount}`}>LISTA DE GOLEIROS</SectionTitle>
      <Meter value={confirmedCount} max={limit} barClassName={confirmedCount >= limit ? "bg-action" : "bg-success"} />
      <p className="text-caption text-fg-muted text-pretty">
        Uma vaga de goleiro por time (Time 1, 2 e 3). Só entra quem está apto para o gol.
      </p>

      <div className="flex flex-col gap-2">
        <ListHeading title="Goleiros confirmados" count={confirmedCount} />
        {confirmed.length === 0 ? (
          <Card className="!py-3 text-caption text-fg-muted">Nenhum goleiro confirmado ainda.</Card>
        ) : (
          <PersonList>
            {confirmed.map((p, index) => (
              <GoalkeeperRow key={p.registrationId} player={p} position={`${index + 1}.`} meId={meId} />
            ))}
          </PersonList>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <ListHeading title="Fila de goleiros" count={waitlistCount} />
        {waitlist.length === 0 ? (
          <Card className="!py-3 text-caption text-fg-muted">Fila de goleiros vazia.</Card>
        ) : (
          <PersonList>
            {waitlist.map((p, index) => (
              <GoalkeeperRow key={p.registrationId} player={p} position={`${p.waitlistPosition ?? index + 1}º`} waitlist meId={meId} />
            ))}
          </PersonList>
        )}
      </div>

      {!canPlayGoalkeeper ? (
        <div className="flex flex-col gap-2 pt-1">
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="inline-flex min-h-touch w-full cursor-not-allowed items-center justify-center gap-2 rounded-full border border-line-subtle bg-raised px-4 py-2 text-button text-fg-placeholder"
          >
            <Icon name="lock" size={18} />
            <span>Entrar na lista de goleiros</span>
          </button>
          <div role="note" className="flex items-start gap-2 rounded-control border border-warning/30 bg-warning-bg p-3">
            <Icon name="info" size={18} className="mt-0.5 shrink-0 text-warning" />
            <p className="text-caption text-warning text-pretty">
              Você não está marcado como apto para o gol. Só o admin muda isso em Elenco &amp; Notas. Fale com ele se quiser jogar no gol.
            </p>
          </div>
        </div>
      ) : canRequest ? (
        <div className="pt-1">
          <Button variant="secondary" fullWidth icon="sports_handball" disabled={busy || !canJoinNow} onClick={onJoin}>
            Entrar na lista de goleiros
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function GoalkeeperRow({
  player,
  position,
  waitlist = false,
  meId,
}: {
  player: RegistrationPlayer;
  position: string;
  waitlist?: boolean;
  meId?: string;
}) {
  return (
    <PersonRow
      name={playerDisplayName(player.displayName)}
      position={position}
      waiting={waitlist}
      isMe={player.playerProfileId === meId}
      detail={player.primaryRole === "Goalkeeper" ? "Goleiro principal" : "Apto para o gol"}
    />
  );
}

/** "Linha 6 · Mensalista" — função na linha e vínculo do inscrito. */
function registrationDetail(player: RegistrationPlayer) {
  const line = player.skillRating !== null ? `Linha ${formatRating(player.skillRating)}` : null;
  const bond = player.priorityClass === "Monthly" ? "Mensalista" : "Avulso";
  return line ? `${line} · ${bond}` : bond;
}

function MenuAction({ icon, children, danger = false, disabled = false, onClick }: {
  icon: "swap_vert" | "delete";
  children: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex min-h-touch items-center gap-2 rounded-control px-3 text-left text-body transition-colors duration-fast ease-standard hover:bg-raised disabled:cursor-not-allowed disabled:opacity-50 ${danger ? "text-danger" : "text-fg"} ${focusRing}`}
    >
      <Icon name={icon} size={18} />
      {children}
    </button>
  );
}

/** Partida do admin (04a): etapa, vagas, contadores, sorteio, busca, listas com menu de linha e inscrição por exceção. */
function AdminMatchView({
  detail,
  draw,
  query,
  onQueryChange,
  busy,
  msg,
  notice,
  meId,
  locked,
  autoEnroll,
  onChanged,
  onRemove,
  onMove,
  onJoin,
  onLeave,
}: {
  detail: MatchDetail;
  draw: Draw | null;
  query: string;
  onQueryChange: (value: string) => void;
  busy: boolean;
  msg: string | null;
  notice: string | null;
  meId?: string;
  /** Elenco fechado: sem menu de ações por linha. */
  locked: boolean;
  autoEnroll?: WaitlistPlacement;
  onChanged: (detail: MatchDetail) => void;
  onRemove: (player: RegistrationPlayer) => void;
  onMove: (player: RegistrationPlayer) => void;
  /** Entrar na lista (ou abrir o motivo da entrada antecipada). */
  onJoin: () => void;
  /** Abrir a confirmação de saída com a prévia de multa. */
  onLeave: () => void;
}) {
  const match = detail.match;
  const zone = detail.groupTimeZoneId ?? "UTC";
  const allConfirmed = asList(detail.confirmed);
  const allWaitlist = asList(detail.waitlist);
  const allGoalkeeperConfirmed = asList(detail.goalkeeperConfirmed);
  const allGoalkeeperWaitlist = asList(detail.goalkeeperWaitlist);
  const confirmed = filterRegistrations(allConfirmed, query);
  const waitlist = filterRegistrations(allWaitlist, query);
  const goalkeeperConfirmed = filterRegistrations(allGoalkeeperConfirmed, query);
  const goalkeeperWaitlist = filterRegistrations(allGoalkeeperWaitlist, query);
  const goalkeeperLimit = match.goalkeeperLimit ?? 4;
  const lineConfirmedCount = Math.max(allConfirmed.length, match.confirmedCount ?? 0);
  const lineWaitlistCount = Math.max(allWaitlist.length, match.waitlistCount ?? 0);
  const goalkeeperConfirmedCount = Math.max(allGoalkeeperConfirmed.length, match.goalkeeperConfirmedCount ?? 0);
  const goalkeeperWaitlistCount = Math.max(allGoalkeeperWaitlist.length, match.goalkeeperWaitlistCount ?? 0);
  const totalConfirmed = lineConfirmedCount + goalkeeperConfirmedCount;
  const totalFree = Math.max(0, match.playerLimit - lineConfirmedCount) + Math.max(0, goalkeeperLimit - goalkeeperConfirmedCount);
  const totalWaitlist = lineWaitlistCount + goalkeeperWaitlistCount;
  const missingGoalkeepers = Math.max(0, 3 - goalkeeperConfirmedCount);
  const canDraw = totalConfirmed >= MIN_PLAYERS_TO_DRAW;
  const missing = Math.max(0, MIN_PLAYERS_TO_DRAW - totalConfirmed);
  const frozen = isLineupFrozen(match.status);
  const confirmedListHidden = draw !== null && frozen;
  const canJoin = !detail.myStatus || detail.myStatus === "Withdrawn" || detail.myStatus === "Removed";
  const windows = detail.registrationWindows;
  const canJoinNow = windows?.canJoinNow ?? match.status === "RegistrationOpen";
  const [tab, setTab] = useState<"Linha" | "Goleiros">("Linha");
  const [pending, setPending] = useState<{ kind: "move" | "remove"; player: RegistrationPlayer; slot: "Line" | "Goalkeeper" } | null>(null);
  const pendingName = pending ? playerDisplayName(pending.player.displayName) : "";
  const lineTabId = `tab-linha-${match.id}`;
  const gkTabId = `tab-goleiros-${match.id}`;
  const linePanelId = `panel-linha-${match.id}`;
  const gkPanelId = `panel-goleiros-${match.id}`;
  const rowMenu = (player: RegistrationPlayer, name: string, slot: "Line" | "Goalkeeper", canMove: boolean) =>
    locked ? null : (
      <RowMenu label={`Ações para ${name}`} disabled={busy} closeOnSelect>
        {canMove ? (
          <MenuAction icon="swap_vert" disabled={busy} onClick={() => setPending({ kind: "move", player, slot })}>
            Mover para a fila
          </MenuAction>
        ) : null}
        <MenuAction icon="delete" danger disabled={busy} onClick={() => setPending({ kind: "remove", player, slot })}>
          Remover
        </MenuAction>
      </RowMenu>
    );
  const confirmedSection = (
      <section aria-label={`Confirmados (${confirmed.length})`} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionTitle>Confirmados ({confirmed.length})</SectionTitle>
          <RegistrationControls
            key={`enroll-${match.id}`}
            detail={detail}
            ownId={meId}
            locked={locked}
            onChanged={onChanged}
            enrollOnly
            autoEnroll={autoEnroll}
          />
        </div>
        {confirmed.length === 0 ? (
          <EmptyState icon="group" title="Ninguém confirmado ainda.">
            A lista ainda está vazia.
          </EmptyState>
        ) : (
          <PersonList>
            {confirmed.map((player, index) => {
              const name = playerDisplayName(player.displayName);
              const position = allConfirmed.findIndex((x) => x.registrationId === player.registrationId) + 1 || index + 1;
              return (
                <PersonRow key={player.registrationId} name={name} position={`${position}.`} isMe={player.playerProfileId === meId} detail={registrationDetail(player)}>
                  {rowMenu(player, name, "Line", true)}
                </PersonRow>
              );
            })}
          </PersonList>
        )}
      </section>
  );

  return (
    <>
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Overline brand>ETAPA 1 DE 4 · LISTA E FILA</Overline>
          <StatusBadge tone={match.spotsRemaining === 0 ? "success" : "info"}>
            {match.confirmedCount}/{match.playerLimit} vagas
          </StatusBadge>
        </div>
        <ScreenTitle title="GERENCIAR" highlight="LISTA" highlightBrand />
        <p className="text-caption text-fg-muted">
          <span>{match.title || "Partida"}</span>
          {" · "}
          {formatWhen(match.startsAt, zone)} · {match.location}
        </p>
      </section>

      <Card tone="hero" className="flex flex-col gap-3">
        {/* Cada célula tem no mínimo a largura do rótulo; com fonte ampliada, a grade quebra a linha. */}
        <StatGrid className="!flex flex-wrap !rounded-control [&>*]:flex-1 [&&>*]:min-w-max">
          {/* 04a: só a fila usa o dourado; confirmados e vagas ficam no texto primário. */}
          <StatCard value={totalConfirmed} label="CONFIRMADOS" className="max-sm:!px-2" />
          <StatCard value={totalFree} label="LIVRES" className="max-sm:!px-2" />
          <StatCard value={totalWaitlist} label="NA FILA" brand className="max-sm:!px-2" />
        </StatGrid>

        {canDraw ? (
          <Link href="/admin/sorteio" className={buttonClass("primary", true)}>
            <span>Sortear 3 cores</span>
            <Icon name="arrow_forward" />
          </Link>
        ) : (
          <Button fullWidth disabled>Sortear 3 cores</Button>
        )}
        {!canDraw ? (
          <p role="status" className="text-caption text-warning">
            {missing === 1 ? "Falta 1 confirmado" : `Faltam ${missing} confirmados`} para o sorteio (mínimo {MIN_PLAYERS_TO_DRAW}).
          </p>
        ) : null}

        <ButtonPair>
          <Link href="/admin/aberturas" className={buttonClass("secondary-compact")}>
            <Icon name="schedule" size={18} />
            Aberturas
          </Link>
          <Link href="/admin/fila" className={buttonClass("secondary-compact")}>
            <Icon name="swap_vert" size={18} />
            Reordenar fila
          </Link>
        </ButtonPair>
      </Card>

      <TabRail
        label="Listas da partida"
        tabs={[
          { id: "Linha", label: `Linha ${lineConfirmedCount}/${match.playerLimit} · fila ${lineWaitlistCount}` },
          { id: "Goleiros", label: `Goleiros ${goalkeeperConfirmedCount}/${goalkeeperLimit} · fila ${goalkeeperWaitlistCount}` },
        ]}
        value={tab}
        onChange={setTab}
        idFor={(id) => (id === "Linha" ? lineTabId : gkTabId)}
        controls={(id) => (id === "Linha" ? linePanelId : gkPanelId)}
      />

      <AdminSearch
        label="Buscar na lista ou fila"
        placeholder="Nome ou apelido"
        value={query}
        onChange={onQueryChange}
        resultCount={(confirmedListHidden ? 0 : confirmed.length) + waitlist.length}
      />

      {msg ? (
        <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
          {msg}
        </p>
      ) : null}
      {notice ? <p role="status" className="text-body text-fg-secondary">{notice}</p> : null}

      <div id={linePanelId} role="tabpanel" aria-labelledby={lineTabId} hidden={tab !== "Linha"} className={tab === "Linha" ? "flex flex-col gap-4" : "hidden"}>
        {draw === null ? confirmedSection : confirmedListHidden ? null : (
          <details className="group">
            <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-2 text-label text-fg">
              Gerenciar lista geral de confirmados
              <Icon name="expand_more" className="text-fg-muted transition-transform duration-fast ease-standard group-open:rotate-180" />
            </summary>
            <div className="mt-2">{confirmedSection}</div>
          </details>
        )}

        <section aria-label={`Fila de espera (${waitlist.length})`} className="flex flex-col gap-2">
          <SectionTitle>Fila de espera ({waitlist.length})</SectionTitle>
          {waitlist.length === 0 ? (
            <EmptyState icon="hourglass_top" title="Fila vazia">
              Quem entrar agora fica no fim da fila.
            </EmptyState>
          ) : (
            <PersonList>
              {waitlist.map((player, index) => {
                const name = playerDisplayName(player.displayName);
                return (
                  <PersonRow
                    key={player.registrationId}
                    name={name}
                    position={`${player.waitlistPosition ?? index + 1}º`}
                    waiting
                    isMe={player.playerProfileId === meId}
                    detail={registrationDetail(player)}
                  >
                    {rowMenu(player, name, "Line", false)}
                  </PersonRow>
                );
              })}
            </PersonList>
          )}
        </section>
      </div>

      <div id={gkPanelId} role="tabpanel" aria-labelledby={gkTabId} hidden={tab !== "Goleiros"} className={tab === "Goleiros" ? "flex flex-col gap-4" : "hidden"}>
        {missingGoalkeepers > 0 ? (
          <div role="note" className="rounded-card border border-warning/30 bg-warning-bg p-3 flex items-start gap-2">
            <Icon name="warning" size={18} className="mt-0.5 shrink-0 text-warning" />
            <p className="text-caption text-warning text-pretty">
              {missingGoalkeepers === 1 ? "Falta 1 goleiro" : `Faltam ${missingGoalkeepers} goleiros`} para os 3 times. Se ninguém entrar, o sorteio avisa: sem goleiro apto.
            </p>
          </div>
        ) : null}

        <section aria-label={`Goleiros confirmados (${goalkeeperConfirmed.length})`} className="flex flex-col gap-2">
          <SectionTitle>Goleiros confirmados ({goalkeeperConfirmed.length})</SectionTitle>
          {goalkeeperConfirmed.length === 0 ? (
            <EmptyState icon="sports_handball" title="Nenhum goleiro confirmado ainda.">
              Só entra quem é apto para o gol.
            </EmptyState>
          ) : (
            <PersonList>
              {goalkeeperConfirmed.map((player, index) => {
                const name = playerDisplayName(player.displayName);
                const position = allGoalkeeperConfirmed.findIndex((x) => x.registrationId === player.registrationId) + 1 || index + 1;
                const roleLabel = player.primaryRole === "Goalkeeper" ? "Goleiro principal" : "Apto para o gol";
                return (
                  <PersonRow
                    key={player.registrationId}
                    name={name}
                    position={`${position}.`}
                    isMe={player.playerProfileId === meId}
                    detail={`${roleLabel}${player.goalkeeperRating !== null && player.goalkeeperRating !== undefined ? ` · Nota ${formatRating(player.goalkeeperRating)}` : ""}`}
                  >
                    {rowMenu(player, name, "Goalkeeper", true)}
                  </PersonRow>
                );
              })}
            </PersonList>
          )}
        </section>

        <section aria-label={`Fila de goleiros (${goalkeeperWaitlist.length})`} className="flex flex-col gap-2">
          <SectionTitle>Fila de goleiros ({goalkeeperWaitlist.length})</SectionTitle>
          {goalkeeperWaitlist.length === 0 ? (
            <Card className="!py-3 text-caption text-fg-muted">Fila de goleiros vazia.</Card>
          ) : (
            <PersonList>
              {goalkeeperWaitlist.map((player, index) => (
                <PersonRow
                  key={player.registrationId}
                  name={playerDisplayName(player.displayName)}
                  position={`${player.waitlistPosition ?? index + 1}º`}
                  waiting
                  isMe={player.playerProfileId === meId}
                  detail={
                    player.goalkeeperRating !== null && player.goalkeeperRating !== undefined
                      ? `Nota ${formatRating(player.goalkeeperRating)} · Apto para o gol`
                      : "Apto para o gol"
                  }
                />
              ))}
            </PersonList>
          )}
        </section>

        <RegistrationControls
          key={`enroll-gk-${match.id}`}
          detail={detail}
          ownId={meId}
          locked={locked}
          onChanged={onChanged}
          enrollOnly
          slot="Goalkeeper"
        />
      </div>

      {/* Card do app (não existe no 04a): fica depois das listas para o topo seguir o Stitch. */}
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-subtitle text-fg">Sua presença</h2>
          {detail.myStatus === "Confirmed" ? (
            <StatusBadge tone="success">
              <Icon name="check_circle" size={14} />
              Confirmado
            </StatusBadge>
          ) : detail.myStatus === "Waitlisted" ? (
            <StatusBadge tone="warning">
              Na fila{detail.myWaitlistPosition ? ` · ${detail.myWaitlistPosition}º` : ""}
            </StatusBadge>
          ) : (
            <StatusBadge tone="info">Fora da lista</StatusBadge>
          )}
        </div>
        {frozen ? (
          <p className="text-caption text-fg-muted">Elenco fechado após o início. Não vai jogar? Avise o admin.</p>
        ) : null}
        <div className="flex flex-col gap-2">
          {canJoin ? (
            <Button variant="secondary" fullWidth disabled={busy || !canJoinNow} onClick={onJoin}>
              {windows?.isAdminEarlyBypass ? "Entrar antes na fila" : "Entrar na lista"}
            </Button>
          ) : null}
          {!canJoin && !frozen ? (
            <Button variant="secondary" fullWidth disabled={busy} onClick={onLeave}>
              Sair da lista
            </Button>
          ) : null}
        </div>
      </Card>

      <RegistrationControls
        key={`admin-${match.id}`}
        detail={detail}
        ownId={meId}
        locked={locked}
        onChanged={onChanged}
        actions={["windows", "move", "status"]}
      />

      <ConfirmDialog
        open={pending !== null}
        tone={pending?.kind === "remove" ? "danger" : "primary"}
        title={pending?.kind === "remove" ? `Remover ${pendingName}?` : `Mover ${pendingName} para a fila?`}
        confirmLabel={pending?.kind === "remove" ? "Remover" : "Mover para a fila"}
        cancelLabel="Cancelar"
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (!pending) return;
          const { kind, player } = pending;
          setPending(null);
          if (kind === "remove") onRemove(player);
          else onMove(player);
        }}
      >
        <p>
          {pending?.kind === "remove"
            ? "A inscrição sai da lista e a vaga é liberada."
            : pending?.slot === "Goalkeeper"
              ? "A pessoa vai para o fim da fila de goleiros e o próximo da fila entra na vaga."
              : "A pessoa vai para o fim da fila e o próximo da fila entra na vaga."}
        </p>
      </ConfirmDialog>
    </>
  );
}

function CreateMatchForm({ groupId, onCreated }: { groupId: string; onCreated: (match: MatchSummary) => void }) {
  const [location, setLocation] = useState("Arena Central");
  const [openRegistrations, setOpenRegistrations] = useState(true);
  const [limit, setLimit] = useState("");
  const [goalkeeperLimit, setGoalkeeperLimit] = useState("");
  const [when, setWhen] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
    d.setHours(10, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setFormError(null);
        try {
          const trimmedPlayerLimit = limit.trim();
          const parsedPlayerLimit = trimmedPlayerLimit === "" ? undefined : Number(trimmedPlayerLimit);
          const validPlayerLimit = parsedPlayerLimit !== undefined
            && Number.isInteger(parsedPlayerLimit)
            && parsedPlayerLimit >= 2
            ? parsedPlayerLimit
            : undefined;
          const trimmedGoalkeeperLimit = goalkeeperLimit.trim();
          const parsedGoalkeeperLimit = trimmedGoalkeeperLimit === "" ? undefined : Number(trimmedGoalkeeperLimit);
          const validGoalkeeperLimit = parsedGoalkeeperLimit !== undefined
            && Number.isInteger(parsedGoalkeeperLimit)
            && parsedGoalkeeperLimit >= 1
            && parsedGoalkeeperLimit <= 20
            ? parsedGoalkeeperLimit
            : undefined;
          const created = await api.createMatch({
            groupId,
            title: "Pelada semanal",
            startsAt: new Date(when).toISOString(),
            location,
            ...(validPlayerLimit !== undefined ? { playerLimit: validPlayerLimit } : {}),
            ...(validGoalkeeperLimit !== undefined ? { goalkeeperLimit: validGoalkeeperLimit } : {}),
            openRegistrations,
          });
          onCreated(created);
        } catch (err) {
          setFormError(err instanceof Error ? err.message : "Erro ao criar partida");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="text-label text-fg-secondary">
        Data/hora
        <input type="datetime-local" className={`mt-1 w-full ${inputClass}`} value={when} onChange={(e) => setWhen(e.target.value)} />
      </label>
      <label className="text-label text-fg-secondary">
        Local
        <input className={`mt-1 w-full ${inputClass}`} value={location} onChange={(e) => setLocation(e.target.value)} />
      </label>
      <label className="text-label text-fg-secondary">
        Limite
        <input type="number" min={2} placeholder="Padrão do grupo" className={`mt-1 w-full ${inputClass}`} value={limit} onChange={(e) => setLimit(e.target.value)} />
      </label>
      <label className="text-label text-fg-secondary">
        Limite de goleiros
        <input type="number" min={1} max={20} placeholder="Padrão do grupo" className={`mt-1 w-full ${inputClass}`} value={goalkeeperLimit} onChange={(e) => setGoalkeeperLimit(e.target.value)} />
      </label>
      <label className="flex items-center gap-2 text-label text-fg-secondary">
        <input type="checkbox" checked={openRegistrations} onChange={(e) => setOpenRegistrations(e.target.checked)} /> Abrir a lista imediatamente
      </label>
      {formError ? (
        <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
          {formError}
        </p>
      ) : null}
      <Button type="submit" fullWidth loading={busy}>
        {openRegistrations ? "Criar partida e abrir lista" : "Criar rascunho para configurar aberturas"}
      </Button>
    </form>
  );
}

/** Status em que a súmula ao vivo é o lugar de trabalho do admin. */
const SHEET_STATUSES = ["Drawn", "InProgress", "AwaitingClose"];

/**
 * Partida admin enxuta: mesma tela do jogador + barra no fluxo com a etapa da rodada,
 * "Gerenciar rodada" (Central) e atalho direto para a súmula quando o jogo está sorteado/em andamento.
 * A barra não é fixa: ao rolar, ela sai naturalmente da viewport (header global e barra
 * inferior seguem sendo a moldura fixa da tela).
 */
function AdminRoundBar({ match, draw }: { match: MatchSummary; draw: Draw | null }) {
  const step = deriveRoundStep({ status: match.status, confirmedCount: match.confirmedCount, draw });
  const sheet = SHEET_STATUSES.includes(match.status);
  return (
    <nav aria-label="Atalhos do admin" className="flex items-center gap-2 rounded-control border border-line-subtle bg-subtle py-1 pl-3 pr-1">
      <p className="min-w-0 flex-1 text-caption text-fg-secondary">
        <span className="sr-only">Etapa {step.current} de 4 · </span>
        {step.headline}
        {step.blocker ? <span className="block text-danger">{step.blocker}</span> : null}
      </p>
      {sheet ? (
        <Link href="/admin/registro" className={buttonClass("secondary-compact")}>
          Súmula
        </Link>
      ) : null}
      <Link href="/admin" className={buttonClass("ghost", false, "!text-label !text-fg-brand")}>
        Gerenciar rodada
        <Icon name="chevron_right" size={18} />
      </Link>
    </nav>
  );
}
