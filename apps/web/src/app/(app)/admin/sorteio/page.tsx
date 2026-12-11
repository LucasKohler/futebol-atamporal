"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { focusRing, inputClass } from "@/components/admin/ui";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Button, ButtonPair, buttonClass, Card, ConfirmDialog, EmptyState, ScreenTitle, Skeleton, SkeletonScreen, StatusBadge, TeamDot, useToast } from "@/components/ui";
import { api, type Draw, type DrawTeam, type MatchDetail } from "@/lib/api";
import { buildWhatsAppSummary } from "@/lib/matchSummary";
import { cascadeDelays } from "@/lib/motion";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { deriveRoundStep, MIN_PLAYERS_TO_DRAW } from "@/lib/roundStep";
import {
  buildTeamsSummary,
  formatScore,
  isGoalkeeper,
  nextSwapSelection,
  orderedMembers,
  ratingBarPercent,
  swapPreview,
  teamStyle,
  type SwapPreview,
} from "@/lib/teams";
import { matchStatusLabel, useSession } from "@/lib/useSession";

type Selected = { playerProfileId: string; teamId: string; role: string; name: string; color: string } | null;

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
  const [msg, setMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async (groupId: string) => {
    const m = await api.upcomingMatch(groupId);
    setMatch(m);
    setDraw(m ? await api.getDraw(m.match.id) : null);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!group || !isAdmin) return;
    reload(group.id).catch((e) => {
      setMsg(e instanceof Error ? e.message : "Erro");
      setLoaded(true);
    });
  }, [group, isAdmin, reload]);

  // Esc cancela a seleção ou a troca proposta.
  useEffect(() => {
    if (!selected && !pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelected(null);
        setPending(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, pending]);

  async function run(action: () => Promise<Draw | null>, success: string) {
    setBusy(true);
    setMsg(null);
    setNotice(null);
    try {
      const result = await action();
      if (result) setDraw(result);
      if (match) setMatch(await api.getMatch(match.match.id));
      setNotice(success);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Erro");
      if (group) await reload(group.id).catch(() => undefined);
    } finally {
      setSelected(null);
      setPending(null);
      setBusy(false);
    }
  }

  const locked = draw?.isLocked ?? false;
  const confirmedCount = match?.confirmed.length ?? 0;
  const drawConfirmed = draw?.status === "Confirmed";
  const step = match
    ? deriveRoundStep({ status: match.match.status, confirmedCount: match.match.confirmedCount, draw })
    : deriveRoundStep({ status: null, confirmedCount: 0, draw: null });
  const startCta = step.cta?.kind === "transition" && step.cta.to === "InProgress" ? step.cta : null;

  function pick(team: DrawTeam, playerProfileId: string, role: string, name: string) {
    if (!draw || !match || locked || busy || pending) return;
    const next = nextSwapSelection(selected, { playerProfileId, teamId: team.id, role });
    setSelected(next.selected ? { ...next.selected, name, color: teamStyle(team).label } : null);
    // O segundo toque só propõe a troca; nada é gravado nem invalidado sem confirmação explícita.
    if (next.swap) setPending(swapPreview(draw, next.swap[0], next.swap[1]));
  }

  function confirmSwap() {
    if (!draw || !match || !pending) return;
    const { playerA, playerB, invalidatesConfirmation } = pending;
    run(
      () => api.swapPlayers(match.match.id, draw.id, playerA, playerB),
      invalidatesConfirmation
        ? "Troca feita. A escalação voltou a prévia: revise o equilíbrio e confirme de novo."
        : "Troca feita. Revise o equilíbrio antes de confirmar.",
    );
  }

  function redoDraw() {
    if (!match) return;
    setRedoOpen(false);
    run(() => api.createDraw(match.match.id, seed.trim() || undefined), "Sorteio gerado. Revise antes de confirmar.");
  }

  async function copyList() {
    if (!match) return;
    const text = buildWhatsAppSummary(match, {
      link: `${window.location.origin}/partida`,
      now: new Date(),
      timeZone: group?.timeZoneId ?? "America/Sao_Paulo",
      teams: draw ? buildTeamsSummary(draw) : null,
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
  if (match && !locked) {
    if (!draw) {
      primary = {
        label: "Sortear times",
        icon: "shuffle",
        disabled: busy || confirmedCount < MIN_PLAYERS_TO_DRAW,
        onClick: () => run(() => api.createDraw(match.match.id, seed.trim() || undefined), "Sorteio gerado. Revise antes de confirmar."),
      };
    } else if (!drawConfirmed) {
      primary = {
        label: "Confirmar escalação",
        icon: "check",
        disabled: busy || !draw.canConfirm || draw.rosterChanged,
        onClick: () => run(() => api.confirmDraw(match.match.id, draw.id), "Escalação confirmada."),
      };
    } else {
      primary = {
        label: "Iniciar partida",
        trailingIcon: "arrow_forward",
        disabled: busy || !startCta,
        onClick: () =>
          run(async () => {
            await api.transitionMatch(match.match.id, "InProgress");
            return null;
          }, "Partida iniciada. O elenco está congelado."),
      };
    }
  }

  const badge = draw ? (
    <StatusBadge tone={draw.rosterChanged ? "warning" : drawConfirmed ? "success" : "warning"}>
      {draw.rosterChanged ? "Escalação desatualizada" : drawConfirmed ? "Confirmado" : "Não confirmado"}
    </StatusBadge>
  ) : match ? (
    <StatusBadge tone="info">{matchStatusLabel(match.match.status)}</StatusBadge>
  ) : null;

  return (
    <AdminShell moduleId="sorteio" title="" stage={{ step: 2, label: "Sorteio", badge }}>
      <div className="flex flex-col gap-4">
        <header className="flex flex-col gap-2">
          <ScreenTitle title="SORTEIO" highlight="3 CORES" highlightBrand />
          <p className="text-caption text-fg-muted">
            {confirmedCount} confirmados · Primeiro equilibra a linha, depois os goleiros. Toque em dois jogadores para trocar.
          </p>
        </header>

        {msg ? <Notice tone="danger">{msg}</Notice> : null}
        {notice ? <Notice tone="success">{notice}</Notice> : null}

        {!loaded ? (
          <SorteioSkeleton />
        ) : (
          <>
            {!match ? (
              <EmptyState icon="calendar_month" title="Nenhuma partida disponível para sortear">
                <Link href="/partida" className={buttonClass("primary")}>
                  Criar partida
                </Link>
              </EmptyState>
            ) : (
              <>
                <Card className="flex flex-col gap-3">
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
                      {draw?.rosterChanged ? "Refaça o sorteio para liberar o início da partida." : step.blocker ?? "Confirme a escalação para liberar o início da partida."}
                    </p>
                  ) : null}
                  {draw ? (
                    <ButtonPair>
                      <Button variant="secondary-compact" icon="content_copy" disabled={busy} onClick={copyList}>
                        Copiar lista
                      </Button>
                      <Button variant="secondary-compact" icon="shuffle" disabled={busy || locked} onClick={() => setRedoOpen(true)}>
                        Refazer
                      </Button>
                    </ButtonPair>
                  ) : null}
                </Card>

                {!draw ? (
                  <EmptyState icon="shuffle" title="Nenhum sorteio ainda">
                    Toque em “Sortear times” para gerar a prévia dos três times.
                  </EmptyState>
                ) : (
                  <DrawReview draw={draw} selected={selected} locked={locked || busy} onPick={pick} onCancelSelection={() => setSelected(null)} />
                )}

                <SeedAudit draw={draw} seed={seed} onSeedChange={setSeed} />
              </>
            )}
          </>
        )}
      </div>

      <ConfirmDialog open={redoOpen} title="Refazer o sorteio?" confirmLabel="Refazer" busy={busy} onConfirm={redoDraw} onCancel={() => setRedoOpen(false)}>
        <p>
          {draw?.status === "Confirmed"
            ? "A escalação confirmada volta a prévia e precisa ser confirmada de novo antes de iniciar a partida."
            : "O sorteio atual será substituído por um novo."}
        </p>
        <p className="mt-2 text-caption text-fg-muted">Semente em uso: {draw?.seed ?? "gerada automaticamente"}.</p>
      </ConfirmDialog>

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

function DrawReview({
  draw,
  selected,
  locked,
  onPick,
  onCancelSelection,
}: {
  draw: Draw;
  selected: Selected;
  locked: boolean;
  onPick: (team: DrawTeam, playerProfileId: string, role: string, name: string) => void;
  onCancelSelection: () => void;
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

      {selected ? <SwapBanner selected={selected} onCancel={onCancelSelection} /> : null}

      <section aria-label="Times do sorteio" className="flex flex-col gap-3">
        {teams.map((team, index) => (
          <TeamCard key={team.id} team={team} delay={delays[index] ?? 0} selectedId={selected?.playerProfileId ?? null} locked={locked} onPick={onPick} />
        ))}
      </section>
    </div>
  );
}

/** Comparador de equilíbrio: média de linha por time (barra em escala fixa 0–10) e diferença das médias. */
function BalanceCard({ draw, teams }: { draw: Draw; teams: DrawTeam[] }) {
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-subtitle text-fg">Equilíbrio da linha</h2>
        <span className="text-caption text-success">Dif. médias: {formatScore(draw.lineAverageSpread, 2)}</span>
      </div>
      <ul className="flex flex-col gap-2">
        {teams.map((team) => {
          const style = teamStyle(team);
          return (
            <li key={team.id} className="flex items-center gap-3">
              <TeamDot team={team} size={10} className="w-16 shrink-0 text-label" />
              <div
                role="meter"
                aria-label={`Média de linha do ${style.label}`}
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
  onPick,
}: {
  team: DrawTeam;
  delay: number;
  selectedId: string | null;
  locked: boolean;
  onPick: (team: DrawTeam, playerProfileId: string, role: string, name: string) => void;
}) {
  const style = teamStyle(team);
  // O Preto usa a borda sutil do card; Laranja e Verde ganham a borda na cor do time.
  const border = team.color === "Preto" ? "" : style.border;
  return (
    <Card as="article" aria-label={`Time ${style.label}`} className={`fa-cascade-item flex flex-col gap-3 ${border}`} style={{ animationDelay: `${delay}ms` }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-subtitle text-fg">
          <TeamDot team={team} size={12} showLabel={false} />
          {style.label}
        </h3>
        <span className="text-caption text-fg-muted tabular-nums">
          {team.lineCount} na linha · média {formatScore(team.lineAverage, 2)}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {orderedMembers(team).map((m) => {
          const isSelected = selectedId === m.playerProfileId;
          const name = playerDisplayName(m.displayName);
          return (
            <button
              key={m.playerProfileId}
              type="button"
              disabled={locked}
              aria-pressed={isSelected}
              aria-label={`${name}, ${isGoalkeeper(m) ? "goleiro" : "linha"} do ${style.label}${isSelected ? ", selecionado para troca" : ""}`}
              onClick={() => onPick(team, m.playerProfileId, m.role, m.displayName)}
              className={`flex min-h-touch w-full items-center justify-between gap-2 rounded-control border px-3 py-2 text-left transition-colors duration-fast ease-standard disabled:cursor-default disabled:opacity-60 ${
                isSelected ? "border-action bg-selected" : "border-line-subtle bg-subtle hover:bg-raised"
              } ${focusRing}`}
            >
              <span className="min-w-0 text-body-strong text-fg">{name}</span>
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
    <details className="rounded-card border border-line-subtle bg-subtle px-4 py-3">
      <summary className={`flex min-h-touch cursor-pointer list-none items-center justify-between gap-2 text-label text-fg-secondary ${focusRing}`}>
        <span>Semente do sorteio ({draw?.seed ?? "opcional"})</span>
        <Icon name="expand_more" className="text-fg-muted" />
      </summary>
      <div className="flex flex-col gap-2 pt-3">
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
