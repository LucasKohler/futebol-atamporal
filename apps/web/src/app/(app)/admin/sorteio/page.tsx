"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { focusRing, inputClass } from "@/components/admin/ui";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Avatar, Button, ButtonPair, buttonClass, Card, ConfirmDialog, EmptyState, ScreenTitle, Select, Skeleton, SkeletonScreen, StatusBadge, TeamDot, useToast } from "@/components/ui";
import { api, type Draw, type DrawTeam, type GoalkeeperPair, type MatchDetail } from "@/lib/api";
import { buildWhatsAppSummary } from "@/lib/matchSummary";
import { cascadeDelays } from "@/lib/motion";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { deriveRoundStep, MIN_PLAYERS_TO_DRAW } from "@/lib/roundStep";
import {
  buildTeamsSummary,
  formatScore,
  hasGoalkeeperRotation,
  isGoalkeeper,
  nextSwapSelection,
  orderedMembers,
  ratingBarPercent,
  swapPreview,
  teamCandidates,
  teamStyle,
  TEAM_COLORS,
  type SwapPreview,
} from "@/lib/teams";
import { matchStatusLabel, useSession } from "@/lib/useSession";

type Selected = { playerProfileId: string; teamId: string; role: string; name: string; color: string } | null;
type ManualRole = "Goalkeeper" | "Line";
type ManualDraftTeam = { teamId?: string; name: string };
type ManualDraftPlayer = { playerProfileId: string; displayName: string; teamIndex: number | null; role: ManualRole };
type ManualDraft = { matchId: string; mode: "create" | "edit"; drawId: string | null; teams: ManualDraftTeam[]; players: ManualDraftPlayer[] };

const DIALOG_FOCUSABLE = 'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

function canRestoreFocus(el: HTMLElement | null): el is HTMLElement {
  if (!el || el === document.body || el === document.documentElement || !el.isConnected) return false;
  if (el instanceof HTMLButtonElement || el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
    return !el.disabled;
  }
  return true;
}

function syncManualDraft(draft: ManualDraft, match: MatchDetail): ManualDraft {
  const confirmed = teamCandidates(match);
  const rotation = hasGoalkeeperRotation(match);
  const confirmedById = new Map(confirmed.map((player) => [player.playerProfileId, player]));
  const kept = draft.players
    .filter((player) => confirmedById.has(player.playerProfileId))
    .map((player) => ({ ...player, displayName: confirmedById.get(player.playerProfileId)!.displayName, role: rotation ? "Line" : player.role }));
  const keptIds = new Set(kept.map((player) => player.playerProfileId));
  const added = confirmed
    .filter((player) => !keptIds.has(player.playerProfileId))
    .map((player): ManualDraftPlayer => ({
      playerProfileId: player.playerProfileId,
      displayName: player.displayName,
      teamIndex: null,
      role: player.slot ?? "Line",
    }));
  return { ...draft, players: [...kept, ...added] };
}

/** Sorteio 3 cores: equilíbrio da linha, troca em dois toques e revelação em cascata dos três times. */
export default function SorteioPage() {
  const { group, isAdmin } = useSession();
  const toast = useToast();
  const [match, setMatch] = useState<MatchDetail | null>(null);
  const [draw, setDraw] = useState<Draw | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [seed, setSeed] = useState("");
  const [selected, setSelected] = useState<Selected>(null);
  /** Troca proposta pelo segundo toque: só grava após "Confirmar troca". */
  const [pending, setPending] = useState<SwapPreview | null>(null);
  const [redoOpen, setRedoOpen] = useState(false);
  const [manual, setManual] = useState<ManualDraft | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [availableColors, setAvailableColors] = useState<string[]>([...TEAM_COLORS]);
  const [savedActiveColors, setSavedActiveColors] = useState<string[]>([]);
  const [draftActiveColors, setDraftActiveColors] = useState<string[]>([]);
  const [colorsLoading, setColorsLoading] = useState(true);
  const [colorsSaving, setColorsSaving] = useState(false);
  const [drawLoading, setDrawLoading] = useState(true);
  const [drawError, setDrawError] = useState<string | null>(null);
  const loadRequest = useRef(0);
  const currentMatchId = useRef<string | null>(null);
  const pageFocusRef = useRef<HTMLDivElement>(null);

  const reload = useCallback(async (groupId: string): Promise<MatchDetail | null> => {
    const request = ++loadRequest.current;
    setDrawLoading(true);
    setRedoOpen(false);
    try {
      let m: MatchDetail | null;
      try {
        m = await api.upcomingMatch(groupId, { awaitRevalidation: true });
      } catch (e) {
        if (request !== loadRequest.current) return null;
        setDraw(null);
        const message = e instanceof Error ? e.message.trim() : "";
        setDrawError(message || "Não foi possível carregar o sorteio. Verifique a conexão e tente novamente.");
        setLoaded(true);
        return null;
      }
      if (request !== loadRequest.current) return null;
      const previousMatchId = currentMatchId.current;
      const nextMatchId = m?.match.id ?? null;
      const matchChanged = previousMatchId !== nextMatchId;
      currentMatchId.current = nextMatchId;
      setMatch(m);
      if (matchChanged) {
        setManual(null);
        setSelected(null);
        setPending(null);
      } else if (m) {
        setManual((prev) => (prev && prev.matchId === m.match.id ? syncManualDraft(prev, m) : prev));
      }
      if (!m) {
        setDraw(null);
        setDrawError(null);
        setLoaded(true);
        return null;
      }
      try {
        const nextDraw = await api.getDraw(m.match.id, { awaitRevalidation: true });
        if (request !== loadRequest.current) return null;
        setDraw(nextDraw && nextDraw.matchId === m.match.id ? nextDraw : null);
        setDrawError(null);
      } catch (e) {
        if (request !== loadRequest.current) return null;
        setDraw(null);
        const message = e instanceof Error ? e.message.trim() : "";
        setDrawError(message || "Não foi possível carregar o sorteio. Verifique a conexão e tente novamente.");
      }
      setLoaded(true);
      return m;
    } finally {
      if (request === loadRequest.current) setDrawLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!group || !isAdmin) return;
    reload(group.id).catch((e) => {
      setMsg(e instanceof Error ? e.message : "Erro");
      setLoaded(true);
    });
  }, [group, isAdmin, reload]);

  useEffect(() => {
    if (!group || !isAdmin) return;
    if (typeof api.getTeamColors !== "function") {
      setColorsLoading(false);
      return;
    }
    let cancelled = false;
    setColorsLoading(true);
    api
      .getTeamColors(group.id)
      .then((result) => {
        if (cancelled) return;
        setAvailableColors(result.availableColors.length > 0 ? result.availableColors : [...TEAM_COLORS]);
        setSavedActiveColors(result.activeColors);
        setDraftActiveColors(result.activeColors);
      })
      .catch((e) => {
        if (!cancelled) setMsg(e instanceof Error ? e.message : "Erro ao carregar as cores do grupo.");
      })
      .finally(() => {
        if (!cancelled) setColorsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [group, isAdmin]);

  // Esc cancela a seleção ou a troca proposta; o diálogo de refazer cuida do próprio Esc e foco.
  useEffect(() => {
    if (!selected && !pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setSelected(null);
      setPending(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, pending]);

  async function run(action: () => Promise<Draw | null>, success: string | ((result: Draw | null) => string)): Promise<boolean> {
    const request = loadRequest.current;
    const matchId = match?.match.id ?? null;
    const stillCurrent = () => request === loadRequest.current && currentMatchId.current === matchId;
    setBusy(true);
    setMsg(null);
    setNotice(null);
    try {
      const result = await action();
      if (!stillCurrent()) return false;
      if (result) {
        setDraw(result);
        setDrawError(null);
      }
      if (matchId) {
        const refreshed = await api.getMatch(matchId);
        if (!stillCurrent()) return false;
        setMatch(refreshed);
      }
      setNotice(typeof success === "function" ? success(result) : success);
      return true;
    } catch (e) {
      if (stillCurrent()) {
        setMsg(e instanceof Error ? e.message : "Erro");
        if (group) await reload(group.id).catch(() => undefined);
      }
      return false;
    } finally {
      setSelected(null);
      setPending(null);
      setBusy(false);
    }
  }

  const activeDraw = draw && match && draw.matchId === match.match.id ? draw : null;
  const activeManual = manual && match && manual.matchId === match.match.id ? manual : null;
  const locked = activeDraw?.isLocked ?? false;
  const canEditColors = !!match && match.match.status !== "Completed" && match.match.status !== "Cancelled";
  const confirmedCount = match?.confirmed.length ?? 0;
  const rotation = match ? hasGoalkeeperRotation(match) : false;
  const drawConfirmed = activeDraw?.status === "Confirmed";
  const step = match
    ? deriveRoundStep({ status: match.match.status, confirmedCount: match.match.confirmedCount, draw: activeDraw })
    : deriveRoundStep({ status: null, confirmedCount: 0, draw: null });
  const startCta = step.cta?.kind === "transition" && step.cta.to === "InProgress" ? step.cta : null;

  function pick(team: DrawTeam, playerProfileId: string, role: string, name: string) {
    if (!activeDraw || !match || locked || busy || pending) return;
    const next = nextSwapSelection(selected, { playerProfileId, teamId: team.id, role });
    const selectedColor = team.color ? `${teamName(team)} · ${team.color}` : teamName(team);
    setSelected(next.selected ? { ...next.selected, name, color: selectedColor } : null);
    // O segundo toque só propõe a troca; nada é gravado nem invalidado sem confirmação explícita.
    if (next.swap) setPending(swapPreview(activeDraw, next.swap[0], next.swap[1]));
  }

  function confirmSwap() {
    if (!activeDraw || !match || !pending) return;
    const { playerA, playerB, invalidatesConfirmation } = pending;
    void run(
      () => api.swapPlayers(match.match.id, activeDraw.id, playerA, playerB),
      invalidatesConfirmation
        ? "Troca feita. A escalação voltou a prévia: revise o equilíbrio e confirme de novo."
        : "Troca feita. Revise o equilíbrio antes de confirmar.",
    );
  }

  function openRedoDialog() {
    if (!match || !activeDraw || locked || busy || drawLoading || drawError) return;
    setRedoOpen(true);
  }

  function redoDraw() {
    if (!match || busy || drawLoading || drawError) return;
    setRedoOpen(false);
    void run(() => api.createDraw(match.match.id, seed.trim() || undefined), "Sorteio gerado. Revise antes de confirmar.");
  }

  function openManualCreate() {
    if (!match || busy || drawLoading || drawError) return;
    setMsg(null);
    setNotice(null);
    setRedoOpen(false);
    setManual({
      matchId: match.match.id,
      mode: "create",
      drawId: null,
      teams: [{ name: "Time 1" }, { name: "Time 2" }, { name: "Time 3" }],
      players: teamCandidates(match).map((player) => ({
        playerProfileId: player.playerProfileId,
        displayName: player.displayName,
        teamIndex: null,
        role: (player.slot ?? "Line") as ManualRole,
      })),
    });
  }

  function openManualEdit() {
    if (!activeDraw || !match || locked || busy || drawLoading || drawError) return;
    const ordered = [...activeDraw.teams].sort((a, b) => a.sortOrder - b.sortOrder);
    const confirmedById = new Map(teamCandidates(match).map((player) => [player.playerProfileId, player]));
    const players = ordered.flatMap((team, teamIndex): ManualDraftPlayer[] =>
      orderedMembers(team)
        .filter((member) => confirmedById.has(member.playerProfileId))
        .map((member) => ({
          playerProfileId: member.playerProfileId,
          displayName: member.displayName,
          teamIndex,
          // No rodízio os times só têm linha: quem estava no gol de um sorteio anterior volta para a linha.
          role: member.role === "Goalkeeper" && !hasGoalkeeperRotation(match) ? "Goalkeeper" : "Line",
        })),
    );
    const assignedIds = new Set(players.map((player) => player.playerProfileId));
    const newcomers = teamCandidates(match)
      .filter((player) => !assignedIds.has(player.playerProfileId))
      .map((player): ManualDraftPlayer => ({
        playerProfileId: player.playerProfileId,
        displayName: player.displayName,
        teamIndex: null,
        role: player.slot ?? "Line",
      }));
    setMsg(null);
    setNotice(null);
    setManual({
      matchId: match.match.id,
      mode: "edit",
      drawId: activeDraw.id,
      teams: ordered.map((team) => ({ teamId: team.id, name: teamName(team) })),
      players: [...players, ...newcomers],
    });
  }

  function updateManualPlayer(index: number, patch: Partial<Pick<ManualDraftPlayer, "teamIndex" | "role">>) {
    if (busy) return;
    setManual((prev) =>
      prev ? { ...prev, players: prev.players.map((player, i) => (i === index ? { ...player, ...patch } : player)) } : prev,
    );
    setMsg(null);
  }

  async function saveManual() {
    if (!manual || !match || busy || drawLoading || drawError !== null) return;
    if (manual.matchId !== match.match.id) {
      setManual(null);
      return;
    }
    if (manual.players.some((player) => player.teamIndex === null)) {
      setNotice(null);
      setMsg("Aloque todos os jogadores confirmados nos times antes de salvar.");
      return;
    }
    const mode = manual.mode;
    const drawId = manual.drawId;
    if (mode === "edit" && !drawId) return;
    const request = loadRequest.current;
    const matchId = match.match.id;
    const stillCurrent = () => request === loadRequest.current && currentMatchId.current === matchId;
    const teamPayload = (teamIndex: number) => {
      const team = manual.teams[teamIndex];
      const members = manual.players
        .filter((player) => player.teamIndex === teamIndex)
        .map((player) => ({ playerProfileId: player.playerProfileId, role: player.role }));
      return team.teamId ? { teamId: team.teamId, name: team.name, members } : { name: team.name, members };
    };

    setBusy(true);
    setMsg(null);
    setNotice(null);
    try {
      const saved =
        mode === "create"
          ? await api.createManualDraw(match.match.id, {
              teams: [teamPayload(0), teamPayload(1), teamPayload(2)],
            })
          : await api.updateDrawRoster(match.match.id, drawId!, {
              teams: [teamPayload(0), teamPayload(1), teamPayload(2)],
            });
      if (!stillCurrent()) return;
      setDraw(saved);
      setDrawError(null);
      setManual(null);
      setNotice(
        mode === "create"
          ? "Times montados manualmente. Revise o equilíbrio antes de confirmar."
          : "Escalação atualizada. Revise o equilíbrio antes de confirmar.",
      );
      try {
        const refreshed = await api.getMatch(matchId);
        if (stillCurrent()) setMatch(refreshed);
      } catch {
        // A gravação já foi confirmada pelo Draw retornado; a leitura complementar é só refresco.
      }
    } catch (e) {
      if (stillCurrent()) {
        setMsg(e instanceof Error ? e.message : "Erro");
        if (group) {
          const refreshed = await reload(group.id).catch(() => null);
          if (refreshed) {
            setManual((prev) => {
              if (!prev) return prev;
              if (prev.matchId !== refreshed.match.id) return null;
              return syncManualDraft(prev, refreshed);
            });
          }
        }
      }
    } finally {
      setSelected(null);
      setPending(null);
      setBusy(false);
    }
  }

  function changeTeamColor(team: DrawTeam, color: string | null) {
    if (!activeDraw || !match || busy || !canEditColors) return;
    if ((team.color ?? null) === color) return;
    if (color) {
      const usedBy = activeDraw.teams.find((other) => other.id !== team.id && other.color === color);
      if (usedBy) {
        setNotice(null);
        setMsg(`A cor ${color} já está no ${teamName(usedBy)}. Cada cor só pode ficar em um time.`);
        return;
      }
    }
    void run(
      () => api.updateDrawColors(match.match.id, activeDraw.id, { teams: [{ teamId: team.id, color }] }),
      (result) => {
        if (color) return `Cor ${color} aplicada ao ${teamName(team)}.`;
        const updatedTeam = result?.teams.find((t) => t.id === team.id);
        if (updatedTeam?.color) return `O ${teamName(team)} mantém a cor ${updatedTeam.color} pelo nome legado.`;
        if (updatedTeam) return `Cor removida do ${teamName(team)}.`;
        return `Cor do ${teamName(team)} atualizada.`;
      },
    );
  }

  function changeGoalkeeperPairs(pairs: string[][]) {
    if (!activeDraw || !match || busy || !canEditColors) return;
    void run(() => api.updateGoalkeeperPairs(match.match.id, activeDraw.id, pairs), "Duplas de goleiros atualizadas.");
  }

  function applyDefaultColors() {
    if (!activeDraw || !match || busy || !canEditColors) return;
    if (savedActiveColors.length !== 3 || new Set(savedActiveColors).size !== 3) {
      setNotice(null);
      setMsg("Escolha exatamente 3 cores ativas do grupo antes de aplicar.");
      return;
    }
    const ordered = [...activeDraw.teams].sort((a, b) => a.sortOrder - b.sortOrder);
    const assignments = ordered.slice(0, 3).map((team, index) => ({ teamId: team.id, color: savedActiveColors[index] }));
    void run(
      () => api.updateDrawColors(match.match.id, activeDraw.id, { teams: assignments }),
      "Cores padrão do grupo aplicadas aos times.",
    );
  }

  function toggleActiveColor(color: string) {
    setNotice(null);
    if (draftActiveColors.includes(color)) {
      setMsg(null);
      setDraftActiveColors(draftActiveColors.filter((c) => c !== color));
      return;
    }
    if (draftActiveColors.length >= 3) {
      setMsg("Escolha exatamente 3 cores ativas. Desmarque uma cor antes de marcar outra.");
      return;
    }
    setMsg(null);
    const next = availableColors.includes(color)
      ? availableColors.filter((c) => draftActiveColors.includes(c) || c === color)
      : [...draftActiveColors, color];
    setDraftActiveColors(next);
  }

  async function saveTeamColors() {
    if (!group) return;
    if (draftActiveColors.length !== 3 || new Set(draftActiveColors).size !== 3) {
      setNotice(null);
      setMsg("Selecione exatamente 3 cores ativas para salvar.");
      return;
    }
    setColorsSaving(true);
    setMsg(null);
    setNotice(null);
    try {
      const result = await api.updateTeamColors(group.id, draftActiveColors);
      setAvailableColors(result.availableColors.length > 0 ? result.availableColors : availableColors);
      const nextActive = result.activeColors ?? draftActiveColors;
      setSavedActiveColors(nextActive);
      setDraftActiveColors(nextActive);
      setNotice("Cores ativas do grupo atualizadas.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Erro");
    } finally {
      setColorsSaving(false);
    }
  }

  function retryReload() {
    if (!group || busy) return;
    void reload(group.id).catch((e) => {
      setMsg(e instanceof Error ? e.message : "Erro");
      setLoaded(true);
    });
  }

  async function copyList() {
    if (!match) return;
    const text = buildWhatsAppSummary(match, {
      link: `${window.location.origin}/partida`,
      now: new Date(),
      timeZone: group?.timeZoneId ?? "America/Sao_Paulo",
      teams: activeDraw ? buildTeamsSummary(activeDraw) : null,
    });
    try {
      await navigator.clipboard.writeText(text);
      toast.show("Lista copiada. Cole no grupo do WhatsApp.", "success");
    } catch {
      toast.show("Não foi possível copiar automaticamente. Selecione o texto no resumo.", "error");
    }
  }

  type PrimaryAction = { label: string; disabled: boolean; icon?: IconName; trailingIcon?: IconName; onClick: () => void };
  let primary: PrimaryAction | null = null;
  if (match && !locked && !drawLoading && !drawError) {
    if (!activeDraw) {
      primary = {
        label: "Sortear times",
        icon: "shuffle",
        disabled: busy || confirmedCount < MIN_PLAYERS_TO_DRAW,
        onClick: () => void run(() => api.createDraw(match.match.id, seed.trim() || undefined), "Sorteio gerado. Revise antes de confirmar."),
      };
    } else if (!drawConfirmed) {
      primary = {
        label: "Confirmar escalação",
        icon: "check",
        disabled: busy || !activeDraw.canConfirm || activeDraw.rosterChanged,
        onClick: () => void run(() => api.confirmDraw(match.match.id, activeDraw.id), "Escalação confirmada."),
      };
    } else {
      primary = {
        label: "Iniciar partida",
        trailingIcon: "arrow_forward",
        disabled: busy || !startCta,
        onClick: () =>
          void run(async () => {
            await api.transitionMatch(match.match.id, "InProgress");
            return null;
          }, "Partida iniciada. O elenco está congelado."),
      };
    }
  }

  const badge = activeDraw ? (
    <StatusBadge tone={activeDraw.rosterChanged ? "warning" : drawConfirmed ? "success" : "warning"}>
      {activeDraw.rosterChanged ? "Escalação desatualizada" : drawConfirmed ? "Confirmado" : "Não confirmado"}
    </StatusBadge>
  ) : match ? (
    <StatusBadge tone="info">{matchStatusLabel(match.match.status)}</StatusBadge>
  ) : null;

  const orderedTeams = activeDraw ? [...activeDraw.teams].sort((a, b) => a.sortOrder - b.sortOrder) : [];

  return (
    <AdminShell moduleId="sorteio" title="" stage={{ step: 2, label: "Sorteio", badge }}>
      <div ref={pageFocusRef} tabIndex={-1} className="flex flex-col gap-4 outline-none">
        <header className="flex flex-col gap-2">
          <ScreenTitle title="SORTEIO" highlight="3 CORES" highlightBrand />
          <p className="text-caption text-fg-muted">
            {rotation
              ? `${confirmedCount} na linha · Os 4 goleiros ficam fora dos times e revezam em duplas. Toque em dois jogadores para trocar.`
              : `${confirmedCount} confirmados · Primeiro equilibra a linha, depois os goleiros. Toque em dois jogadores para trocar.`}
          </p>
        </header>

        {msg ? <Notice tone="danger">{msg}</Notice> : null}
        {notice ? <Notice tone="success">{notice}</Notice> : null}

        {!loaded ? (
          <SorteioSkeleton />
        ) : (
          <>
            {!match ? (
              drawError !== null ? (
                <div role="alert" className="flex flex-col gap-3 rounded-control border border-danger/40 bg-danger-bg p-3 text-danger">
                  <p className="flex items-start gap-2 text-body">
                    <Icon name="warning" className="mt-0.5 shrink-0" />
                    <span>Não foi possível carregar o sorteio: {drawError}</span>
                  </p>
                  <Button variant="secondary" icon="sync" disabled={busy} onClick={retryReload}>
                    Tentar novamente
                  </Button>
                </div>
              ) : (
                <EmptyState icon="calendar_month" title="Nenhuma partida disponível para sortear">
                  <Link href="/partida" className={buttonClass("primary")}>
                    Criar partida
                  </Link>
                </EmptyState>
              )
            ) : activeManual ? (
              <div className="flex flex-col gap-4">
                {drawLoading ? (
                  <p role="status" className="text-body text-fg-secondary">
                    Carregando sorteio…
                  </p>
                ) : null}
                {drawError !== null ? (
                  <div role="alert" className="flex flex-col gap-3 rounded-control border border-danger/40 bg-danger-bg p-3 text-danger">
                    <p className="flex items-start gap-2 text-body">
                      <Icon name="warning" className="mt-0.5 shrink-0" />
                      <span>Não foi possível carregar o sorteio: {drawError}</span>
                    </p>
                    <Button variant="secondary" icon="sync" disabled={busy} onClick={retryReload}>
                      Tentar novamente
                    </Button>
                  </div>
                ) : null}
                {activeDraw ? <BalanceCard draw={activeDraw} teams={orderedTeams} /> : null}
                <ManualEditor
                  draft={activeManual}
                  rotation={rotation}
                  busy={busy}
                  saveDisabled={busy || drawLoading || drawError !== null}
                  onChangePlayer={updateManualPlayer}
                  onCancel={() => {
                    setManual(null);
                    setMsg(null);
                  }}
                  onSave={() => void saveManual()}
                />
              </div>
            ) : (
              <>
                <Card className="flex flex-col gap-3">
                  {drawLoading ? (
                    <p role="status" className="text-body text-fg-secondary">
                      Carregando sorteio…
                    </p>
                  ) : drawError !== null ? (
                    <div role="alert" className="flex flex-col gap-3 rounded-control border border-danger/40 bg-danger-bg p-3 text-danger">
                      <p className="flex items-start gap-2 text-body">
                        <Icon name="warning" className="mt-0.5 shrink-0" />
                        <span>Não foi possível carregar o sorteio: {drawError}</span>
                      </p>
                      <Button variant="secondary" icon="sync" disabled={busy} onClick={retryReload}>
                        Tentar novamente
                      </Button>
                    </div>
                  ) : (
                    <>
                      {locked ? (
                        <p className="flex items-start gap-2 text-body text-fg-secondary">
                          <Icon name="lock" className="mt-0.5 shrink-0 text-fg-muted" />
                          Partida em andamento ou encerrada: o elenco sorteado está preservado e não pode mais ser alterado.
                        </p>
                      ) : null}
                      {primary ? (
                        <Button fullWidth variant="primary" icon={primary.icon} trailingIcon={primary.trailingIcon} disabled={primary.disabled} loading={busy} onClick={primary.onClick}>
                          {primary.label}
                        </Button>
                      ) : null}
                      {primary?.label === "Iniciar partida" && primary.disabled && !busy && !locked ? (
                        <p className="text-caption text-fg-muted">
                          {activeDraw?.rosterChanged ? "Refaça o sorteio para liberar o início da partida." : step.blocker ?? "Confirme a escalação para liberar o início da partida."}
                        </p>
                      ) : null}
                      {activeDraw ? (
                        <ButtonPair className="[&>*:last-child:nth-child(odd)]:col-span-2">
                          <Button variant="secondary-compact" icon="content_copy" disabled={busy} onClick={copyList}>
                            Copiar lista
                          </Button>
                          <Button variant="secondary-compact" icon="shuffle" disabled={busy || locked || drawLoading || drawError !== null} onClick={openRedoDialog}>
                            Refazer
                          </Button>
                          {!locked ? (
                            <Button variant="secondary-compact" icon="edit" disabled={busy} onClick={openManualEdit}>
                              Editar escalação
                            </Button>
                          ) : null}
                          <Button
                            variant="secondary-compact"
                            icon="sync"
                            aria-label="Aplicar cores padrão"
                            disabled={busy || !canEditColors || savedActiveColors.length !== 3}
                            onClick={applyDefaultColors}
                          >
                            Cores padrão
                          </Button>
                        </ButtonPair>
                      ) : (
                        <Button variant="secondary" fullWidth icon="groups" disabled={busy || drawError !== null || confirmedCount < MIN_PLAYERS_TO_DRAW} onClick={openManualCreate}>
                          Montar times manualmente
                        </Button>
                      )}
                    </>
                  )}
                </Card>

                {drawLoading || drawError !== null ? null : !activeDraw ? (
                  <EmptyState icon="shuffle" title="Nenhum sorteio ainda">
                    Toque em “Sortear times” para gerar a prévia dos três times ou em “Montar times manualmente” para escolher os times.
                  </EmptyState>
                ) : (
                  <DrawReview
                    draw={activeDraw}
                    selected={selected}
                    locked={locked || busy}
                    canEditColors={canEditColors}
                    busy={busy}
                    onPick={pick}
                    onCancelSelection={() => setSelected(null)}
                    onColorChange={changeTeamColor}
                    onPairsChange={changeGoalkeeperPairs}
                  />
                )}

                {drawLoading || drawError !== null ? null : <SeedAudit draw={activeDraw} seed={seed} onSeedChange={setSeed} />}
              </>
            )}

            <TeamColorsCard
              loading={colorsLoading}
              colors={availableColors}
              activeColors={draftActiveColors}
              saving={colorsSaving}
              onToggle={toggleActiveColor}
              onSave={() => void saveTeamColors()}
            />
          </>
        )}
      </div>

      <RedoDialog
        open={redoOpen && !drawLoading && drawError === null}
        draw={activeDraw}
        busy={busy}
        fallbackFocusRef={pageFocusRef}
        onAuto={redoDraw}
        onManual={openManualCreate}
        onCancel={() => setRedoOpen(false)}
      />

      <ConfirmDialog open={pending !== null} title="Prévia da troca" confirmLabel="Confirmar troca" busy={busy} onConfirm={confirmSwap} onCancel={() => setPending(null)}>
        {pending ? (
          <ul className="list-disc pl-5">
            {pending.moves.map((m) => (
              <li key={m}>{m}.</li>
            ))}
          </ul>
        ) : null}
        {pending?.invalidatesConfirmation ? (
          <p role="alert" className="mt-2 rounded-control bg-warning-bg p-2 text-caption text-warning">
            A escalação está confirmada. Ao trocar, ela volta a prévia e precisa ser confirmada de novo antes de iniciar a partida.
          </p>
        ) : null}
      </ConfirmDialog>
    </AdminShell>
  );
}

function teamName(team: Pick<DrawTeam, "name">): string {
  return team.name.trim() || "Time";
}

function DrawReview({
  draw,
  selected,
  locked,
  canEditColors,
  busy,
  onPick,
  onCancelSelection,
  onColorChange,
  onPairsChange,
}: {
  draw: Draw;
  selected: Selected;
  locked: boolean;
  canEditColors: boolean;
  busy: boolean;
  onPick: (team: DrawTeam, playerProfileId: string, role: string, name: string) => void;
  onCancelSelection: () => void;
  onColorChange: (team: DrawTeam, color: string | null) => void;
  onPairsChange: (pairs: string[][]) => void;
}) {
  const teams = [...draw.teams].sort((a, b) => a.sortOrder - b.sortOrder);
  const delays = cascadeDelays(teams.length);

  return (
    <div className="flex flex-col gap-4">
      {draw.rosterChanged ? (
        <div role="alert" className="rounded-card border border-danger/40 bg-danger-bg p-3 text-danger">
          <p className="flex items-center gap-2 text-body-strong">
            <Icon name="warning" />
            A lista mudou depois do sorteio. Refaça o sorteio antes de confirmar.
          </p>
          <ul className="mt-1 list-disc pl-5 text-body">
            {draw.rosterChanges.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {draw.blockers.length > 0 ? (
        <div role="alert" className="rounded-card border border-danger/40 bg-danger-bg p-3 text-danger">
          <p className="flex items-center gap-2 text-body-strong">
            <Icon name="warning" />
            Não é possível confirmar:
          </p>
          <ul className="mt-1 list-disc pl-5 text-body">
            {draw.blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {draw.warnings.length > 0 ? (
        <ul className="rounded-card border border-warning/40 bg-warning-bg p-3 text-body text-warning">
          {draw.warnings.map((w) => (
            <li key={w}>Atenção: {w}</li>
          ))}
        </ul>
      ) : null}

      <BalanceCard draw={draw} teams={teams} />

      {draw.goalkeeperPairs?.length ? (
        <GoalkeeperPairsCard pairs={draw.goalkeeperPairs} disabled={!canEditColors || busy} onChange={onPairsChange} />
      ) : null}

      {selected ? <SwapBanner selected={selected} onCancel={onCancelSelection} /> : null}

      <section aria-label="Times do sorteio" className="flex flex-col gap-3">
        {teams.map((team, index) => (
          <TeamCard
            key={team.id}
            team={team}
            delay={delays[index] ?? 0}
            selectedId={selected?.playerProfileId ?? null}
            locked={locked}
            colorDisabled={!canEditColors || busy}
            usedColors={teams.filter((other) => other.id !== team.id && other.color).map((other) => other.color as string)}
            onPick={onPick}
            onColorChange={onColorChange}
          />
        ))}
      </section>
    </div>
  );
}

/** Rodízio de 4 goleiros: escolher alguém da outra dupla troca os dois de lugar, então cada um fica sempre em uma só. */
function GoalkeeperPairsCard({
  pairs,
  disabled,
  onChange,
}: {
  pairs: GoalkeeperPair[];
  disabled: boolean;
  onChange: (pairs: string[][]) => void;
}) {
  const ids = pairs.map((pair) => pair.members.map((m) => m.playerProfileId));
  const keepers = pairs.flatMap((pair) => pair.members);
  const replace = (current: string, chosen: string) =>
    onChange(ids.map((pair) => pair.map((id) => (id === current ? chosen : id === chosen ? current : id))));
  return (
    <Card as="section" aria-label="Duplas de goleiros" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Icon name="sports_handball" className="text-fg-brand" />
        <h2 className="text-subtitle text-fg">Duplas de goleiros</h2>
      </div>
      <p className="text-caption text-fg-muted">São só a sugestão para cada partida, começando pela Dupla 1. Na preparação da partida você escolhe qualquer goleiro presente.</p>
      {pairs.map((pair) => (
        <div key={pair.id} role="group" aria-label={pair.name} className="flex flex-col gap-2">
          <h3 className="text-label text-fg-secondary">{pair.name}</h3>
          <div className="grid grid-cols-2 gap-2">
            {pair.members.map((member, index) => (
              <Select
                key={member.playerProfileId}
                aria-label={`Goleiro ${index + 1} da ${pair.name}`}
                value={member.playerProfileId}
                disabled={disabled}
                onChange={(e) => replace(member.playerProfileId, e.target.value)}
              >
                {keepers
                  .filter((k) => k === member || !pair.members.includes(k))
                  .map((k) => (
                    <option key={k.playerProfileId} value={k.playerProfileId}>
                      {playerDisplayName(k.displayName)}
                    </option>
                  ))}
              </Select>
            ))}
          </div>
        </div>
      ))}
    </Card>
  );
}

/** Comparador de equilíbrio: média de linha por time (barra em escala fixa 0–10) e diferença das médias. */
function BalanceCard({ draw, teams }: { draw: Draw; teams: DrawTeam[] }) {
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-display-section uppercase italic text-fg">Equilíbrio da linha</h2>
        <span className="text-caption text-success">Dif. médias: {formatScore(draw.lineAverageSpread, 2)}</span>
      </div>
      <ul className="flex flex-col gap-2">
        {teams.map((team) => {
          const style = teamStyle(team);
          const name = teamName(team);
          return (
            <li key={team.id} className="flex items-center gap-3">
              <span aria-hidden="true" data-team-dot className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${style.swatch}`} />
              <span className="w-16 shrink-0 text-label text-fg">{team.color ? style.label : name}</span>
              <div
                role="meter"
                aria-label={`Média de linha do ${name}`}
                aria-valuemin={0}
                aria-valuemax={10}
                aria-valuenow={team.lineAverage ?? 0}
                className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-subtle"
              >
                <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${ratingBarPercent(team.lineAverage)}%` }} />
              </div>
              <span className="w-10 shrink-0 text-right font-display text-subtitle tabular-nums text-fg">{formatScore(team.lineAverage, 2)}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function TeamCard({
  team,
  delay,
  selectedId,
  locked,
  colorDisabled,
  usedColors,
  onPick,
  onColorChange,
}: {
  team: DrawTeam;
  delay: number;
  selectedId: string | null;
  locked: boolean;
  colorDisabled: boolean;
  usedColors: string[];
  onPick: (team: DrawTeam, playerProfileId: string, role: string, name: string) => void;
  onColorChange: (team: DrawTeam, color: string | null) => void;
}) {
  const style = teamStyle(team);
  const name = teamName(team);
  // O Preto usa a borda sutil do card; as demais cores ganham a borda na cor do time.
  const border = team.color && team.color !== "Preto" ? style.border : "";
  return (
    <Card as="article" aria-label={name} className={`fa-cascade-item overflow-hidden !p-0 ${border}`} style={{ animationDelay: `${delay}ms` }}>
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-subtitle text-fg">
            <span aria-hidden="true">
              <TeamDot team={team} size={12} showLabel={false} />
            </span>
            {name}
          </h3>
          <span className="text-caption text-fg-muted tabular-nums">
            {team.lineCount} na linha · média {formatScore(team.lineAverage, 2)}
          </span>
        </div>
        <Select
          aria-label={`Cor do ${name}`}
          className="shrink-0"
          value={team.color ?? ""}
          disabled={colorDisabled}
          onChange={(e) => onColorChange(team, e.target.value || null)}
        >
          <option value="">Sem cor</option>
          {TEAM_COLORS.map((color) => (
            <option key={color} value={color} disabled={usedColors.includes(color)}>
              {color}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col divide-y divide-line-subtle border-t border-line-subtle">
        {orderedMembers(team).map((m) => {
          const isSelected = selectedId === m.playerProfileId;
          const playerName = playerDisplayName(m.displayName);
          return (
            <button
              key={m.playerProfileId}
              type="button"
              disabled={locked}
              aria-pressed={isSelected}
              aria-label={`${playerName}, ${isGoalkeeper(m) ? "goleiro" : "linha"} do ${name}${isSelected ? ", selecionado para troca" : ""}`}
              onClick={() => onPick(team, m.playerProfileId, m.role, m.displayName)}
              className={`flex min-h-12 w-full items-center gap-3 px-4 py-1.5 text-left transition-colors duration-fast ease-standard disabled:cursor-default ${
                isSelected ? "bg-selected" : "hover:bg-raised"
              } ${focusRing} focus-visible:-outline-offset-2`}
            >
              <Avatar name={playerName} size="sm" />
              <span className={`min-w-0 flex-1 break-words text-body-strong ${isSelected ? "text-fg-brand" : "text-fg"}`}>{playerName}</span>
              <span className={`shrink-0 tabular-nums ${isGoalkeeper(m) ? "text-overline uppercase text-fg-brand" : "text-caption text-fg-muted"}`}>
                {isGoalkeeper(m) ? `GOL ${formatScore(m.goalkeeperRating)}` : formatScore(m.skillRating)}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function ManualEditor({
  draft,
  rotation,
  busy,
  saveDisabled,
  onChangePlayer,
  onCancel,
  onSave,
}: {
  draft: ManualDraft;
  /** Com 4 goleiros em rodízio, os times têm só jogadores de linha. */
  rotation: boolean;
  busy: boolean;
  saveDisabled: boolean;
  onChangePlayer: (index: number, patch: Partial<Pick<ManualDraftPlayer, "teamIndex" | "role">>) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const title = draft.mode === "create" ? "Montar times manualmente" : "Editar escalação";
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  return (
    <Card as="section" aria-label={title} className="flex flex-col gap-3">
      <h2 ref={headingRef} tabIndex={-1} className="text-subtitle text-fg outline-none">{title}</h2>
      <p className="text-caption text-fg-muted">
        {rotation ? "Os 4 goleiros ficam no rodízio, fora desta lista. " : ""}
        {draft.mode === "create"
          ? `Aloque cada jogador confirmado em Time 1, Time 2 ou Time 3${rotation ? "" : " e marque os goleiros"}.`
          : "Mova jogadores entre os times ou altere a função de cada um. As cores atuais são preservadas."}
      </p>
      <ul className="flex flex-col gap-2">
        {draft.players.map((player, index) => {
          const name = playerDisplayName(player.displayName);
          return (
            <li key={player.playerProfileId} className="flex flex-wrap items-center gap-2 rounded-control border border-line-subtle bg-subtle p-2">
              <span className="min-w-0 flex-1 text-body-strong text-fg">{name}</span>
              <div className="flex items-center gap-2 text-caption text-fg-secondary">
                <span>Time</span>
                <Select
                  aria-label={`Time de ${name}`}
                  value={player.teamIndex === null ? "" : String(player.teamIndex)}
                  disabled={busy}
                  onChange={(e) => onChangePlayer(index, { teamIndex: e.target.value === "" ? null : Number(e.target.value) })}
                >
                  <option value="">Sem time</option>
                  {draft.teams.map((team, teamIndex) => (
                    <option key={teamIndex} value={String(teamIndex)}>
                      {team.name}
                    </option>
                  ))}
                </Select>
              </div>
              {rotation ? null : <label className="inline-flex min-h-touch items-center gap-1.5 text-caption text-fg-secondary">
                <input
                  type="checkbox"
                  aria-label={`${name} como goleiro`}
                  checked={player.role === "Goalkeeper"}
                  disabled={busy}
                  onChange={(e) => onChangePlayer(index, { role: e.target.checked ? "Goalkeeper" : "Line" })}
                />
                Goleiro
              </label>}
            </li>
          );
        })}
      </ul>
      <ButtonPair>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
        <Button variant="primary" loading={busy} disabled={saveDisabled} onClick={onSave}>
          {draft.mode === "create" ? "Salvar times" : "Salvar alterações"}
        </Button>
      </ButtonPair>
    </Card>
  );
}

function TeamColorsCard({
  loading,
  colors,
  activeColors,
  saving,
  onToggle,
  onSave,
}: {
  loading: boolean;
  colors: string[];
  activeColors: string[];
  saving: boolean;
  onToggle: (color: string) => void;
  onSave: () => void;
}) {
  const options = colors.length > 0 ? colors : [...TEAM_COLORS];
  return (
    <Card as="section" aria-label="Cores ativas do grupo" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Icon name="tune" className="text-fg-muted" />
        <h2 className="text-subtitle text-fg">Cores ativas do grupo</h2>
      </div>
      <p className="text-caption text-fg-muted">Escolha exatamente 3 das 4 cores para serem as padrão do grupo.</p>
      {loading ? (
        <p role="status" className="text-body text-fg-secondary">
          Carregando cores do grupo…
        </p>
      ) : (
        <>
          <div role="group" aria-label="Cores ativas do grupo" className="grid grid-cols-2 gap-2">
            {options.map((color) => {
              const style = teamStyle({ color, name: color });
              return (
                <label
                  key={color}
                  className={`flex min-h-touch cursor-pointer items-center gap-2 rounded-control border border-line-subtle bg-subtle px-3 py-2 text-body text-fg ${focusRing}`}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={activeColors.includes(color)}
                    onChange={() => onToggle(color)}
                  />
                  <span aria-hidden="true" className={`inline-block h-3 w-3 shrink-0 rounded-full ${style.swatch}`} />
                  {color}
                </label>
              );
            })}
          </div>
          <Button variant="secondary" fullWidth icon="check" disabled={saving} loading={saving} onClick={onSave}>
            Salvar cores ativas
          </Button>
        </>
      )}
    </Card>
  );
}

function RedoDialog({
  open,
  draw,
  busy,
  fallbackFocusRef,
  onAuto,
  onManual,
  onCancel,
}: {
  open: boolean;
  draw: Draw | null;
  busy: boolean;
  fallbackFocusRef: RefObject<HTMLElement | null>;
  onAuto: () => void;
  onManual: () => void;
  onCancel: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const fallback = fallbackFocusRef.current;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (busyRef.current) return;
        e.preventDefault();
        onCancelRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE));
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!panel.current.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const target = canRestoreFocus(previous) ? previous : fallback;
      target?.focus();
    };
  }, [open, fallbackFocusRef]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-scrim"
        onClick={() => {
          if (!busy) onCancel();
        }}
      />
      <div
        ref={panel}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="redo-draw-title"
        className="relative w-full max-w-sm rounded-card border border-line-subtle bg-card p-5 shadow-elevation-3"
      >
        <h2 id="redo-draw-title" className="text-title text-fg">
          Refazer o sorteio?
        </h2>
        <div className="mt-2 text-body text-fg-secondary">
          <p>
            {draw?.status === "Confirmed"
              ? "A escalação confirmada volta a prévia e precisa ser confirmada de novo antes de iniciar a partida."
              : "O sorteio atual será substituído por um novo."}
          </p>
          <p className="mt-2 text-caption text-fg-muted">Semente em uso: {draw?.seed ?? "gerada automaticamente"}.</p>
        </div>
        <div className="mt-5 flex flex-col gap-2">
          <Button fullWidth loading={busy} onClick={onAuto}>
            Refazer
          </Button>
          <Button variant="secondary" fullWidth icon="groups" disabled={busy} onClick={onManual}>
            Montar times manualmente
          </Button>
          <Button ref={cancelRef} variant="secondary" fullWidth disabled={busy} onClick={onCancel}>
            Cancelar
          </Button>
        </div>
      </div>
    </div>
  );
}

function SwapBanner({ selected, onCancel }: { selected: NonNullable<Selected>; onCancel: () => void }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-action/50 bg-selected px-3 py-2">
      <div className="flex min-w-0 flex-col">
        <span className="text-caption text-fg-brand">Selecione outro jogador para trocar</span>
        <span className="text-label text-fg-secondary">
          Trocando {playerDisplayName(selected.name)} ({selected.color})
        </span>
      </div>
      <button type="button" onClick={onCancel} className={`min-h-touch rounded-full px-3 text-label text-fg hover:bg-raised ${focusRing}`}>
        Cancelar
      </button>
    </div>
  );
}

function SeedAudit({ draw, seed, onSeedChange }: { draw: Draw | null; seed: string; onSeedChange: (value: string) => void }) {
  return (
    <details className="group rounded-control border border-line-subtle bg-subtle px-4">
      <summary className={`flex min-h-touch cursor-pointer list-none items-center justify-between gap-2 text-label text-fg-secondary ${focusRing}`}>
        <span>Semente do sorteio ({draw?.seed ?? "opcional"})</span>
        <Icon name="expand_more" className="text-fg-muted" />
      </summary>
      <div className="flex flex-col gap-2 pb-4">
        <label className="flex flex-col gap-1 text-label text-fg-secondary">
          Semente (opcional, para repetir um sorteio)
          <input
            className={inputClass}
            value={seed}
            maxLength={80}
            onChange={(e) => onSeedChange(e.target.value)}
            placeholder="gerada automaticamente"
          />
        </label>
        <p className="text-caption text-fg-muted">
          {draw ? `Algoritmo ${draw.algorithmVersion ?? "sorteio antigo"}. A semente fica registrada para auditoria.` : "A semente fica registrada para auditoria do sorteio."}
        </p>
      </div>
    </details>
  );
}

function Notice({ tone, children }: { tone: "danger" | "warning" | "success"; children: ReactNode }) {
  const style =
    tone === "danger" ? "border-danger/40 bg-danger-bg text-danger" : tone === "warning" ? "border-warning/40 bg-warning-bg text-warning" : "border-success/40 bg-success-bg text-success";
  return (
    <div role={tone === "success" ? "status" : "alert"} className={`flex items-start gap-2 rounded-card border p-3 text-body ${style}`}>
      <Icon name={tone === "success" ? "check_circle" : "warning"} className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Sorteio carregando: card de ação e blocos dos três times no formato final. */
function SorteioSkeleton() {
  return (
    <SkeletonScreen label="Carregando sorteio" className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4">
        <Skeleton className="h-11 w-full" rounded="rounded-control" />
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-11 w-32" rounded="rounded-control" />
          <Skeleton className="h-11 w-28" rounded="rounded-control" />
        </div>
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-6 w-20" rounded="rounded-badge" />
          </div>
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex items-center gap-3 border-t border-line-subtle pt-3 first:border-t-0 first:pt-0">
              <Skeleton className="h-8 w-8 shrink-0" rounded="rounded-full" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-10 shrink-0" />
            </div>
          ))}
        </div>
      ))}
    </SkeletonScreen>
  );
}
