"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AdminEmpty } from "@/components/admin/AdminCard";
import { focusRing, gameButton, inputClass, primaryButton, secondaryButton } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { Overline, StatusBadge, TeamDot, useToast } from "@/components/ui";
import { colorResolver, DayStandings } from "@/components/live/DayBoard";
import { api, type LiveDay } from "@/lib/api";
import {
  applySaveDelta,
  clampSaves,
  currentGame,
  inProgressSavesBody,
  savesFromGame,
  defaultMatchup,
  finishIssue,
  goalkeepersForGame,
  lastGoalForSide,
  newGoalId,
  penaltyWinnerFor,
  savesToInput,
  waitingTeamId,
} from "@/lib/live";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { vibrateGoal } from "@/lib/motion";
import { teamStyle } from "@/lib/teams";
import { AnimatedScore, useScoreChange } from "@/components/live/AnimatedScore";
import { SavesCounter } from "./SavesCounter";

/**
 * Grava uma alteração com a versão lida. `fn` recebe também a súmula atual (ou a recarregada, na repetição após
 * conflito), para calcular a mudança sobre o estado mais novo do servidor.
 */
export type Mutate = (fn: (version: number, day: LiveDay) => Promise<LiveDay>, success?: string, opts?: { retryOnConflict?: boolean }) => Promise<boolean>;

const LIVE_STATUSES = ["Drawn", "InProgress", "AwaitingClose"];

/**
 * Aba 1 · Súmula ao vivo (16b, beira de campo): iniciar, gol com 1 toque em quem marcou (alvo de 56 px, flash na cor
 * do time), desfazer sempre visível, pênaltis, defesas e finalizar. Nada aqui passa de 300 ms (ui-motion).
 */
export function LiveTab({ day, busy, mutate, onGoToCheck }: { day: LiveDay; busy: boolean; mutate: Mutate; onGoToCheck: () => void }) {
  const toast = useToast();
  const [flash, setFlash] = useState<{ id: string; tick: number } | null>(null);
  const colorOf = colorResolver(day);
  const game = currentGame(day);
  const nextOrder = day.games.length + 1;
  const suggested = defaultMatchup(day);
  const [home, setHome] = useState(suggested.homeTeamId);
  const [away, setAway] = useState(suggested.awayTeamId);
  const [ownGoal, setOwnGoal] = useState(false);
  // Só o vencedor nos pênaltis fica no aparelho até finalizar (a API o aceita apenas no encerramento).
  // As defesas 🧤 vêm da súmula salva no servidor: cada toque grava na hora e sobrevive a recarga.
  const [penWinner, setPenWinner] = useState<string | null>(null);

  // Nova sugestão a cada partida encerrada ("quem ganha fica").
  useEffect(() => {
    setHome(suggested.homeTeamId);
    setAway(suggested.awayTeamId);
  }, [suggested.homeTeamId, suggested.awayTeamId, day.games.length]);

  // Estado local de pênaltis/🧤 vale só para o jogo em andamento.
  useEffect(() => {
    setPenWinner(null);
    setOwnGoal(false);
  }, [game?.id]);

  if (day.matchStatus === "Completed") {
    return (
      <AdminEmpty action={<button type="button" className={secondaryButton} onClick={onGoToCheck}>Abrir checagem do dia</button>}>
        Este dia já foi concluído. Correções ficam na Checagem do Dia, com motivo.
      </AdminEmpty>
    );
  }
  if (!LIVE_STATUSES.includes(day.matchStatus)) {
    return (
      <AdminEmpty action={<Link href="/admin/sorteio" className={primaryButton}>Ir para o sorteio</Link>}>
        Confirme o sorteio de Laranja, Preto e Verde para começar as partidas do dia.
      </AdminEmpty>
    );
  }

  if (!game) {
    const waiting = home && away && home !== away ? waitingTeamId(day, home, away) : null;
    const lastWinner = [...day.games].sort((a, b) => b.order - a.order)[0]?.winnerTeamId;
    return (
      <section aria-labelledby="iniciar-titulo" className="flex flex-col gap-md">
        <h2 id="iniciar-titulo" className="font-display text-display-card uppercase italic text-fg">
          Partida #{nextOrder}
        </h2>
        {lastWinner ? (
          <p className="text-body text-fg-secondary">
            Quem ganha fica: {colorOf(lastWinner)} venceu a anterior{waiting ? ` e enfrenta quem estava fora.` : "."}
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-sm">
          <label className="flex flex-col gap-1 text-label text-fg-secondary">
            Cor 1
            <select className={inputClass} value={home} onChange={(e) => setHome(e.target.value)}>
              {day.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {teamStyle(t).label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-label text-fg-secondary">
            Cor 2
            <select className={inputClass} value={away} onChange={(e) => setAway(e.target.value)}>
              {day.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {teamStyle(t).label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {waiting ? <p className="text-body text-fg-secondary">Fica de fora: {colorOf(waiting)}</p> : null}
        <button
          type="button"
          disabled={busy || !home || !away || home === away}
          className={`${primaryButton} min-h-14 text-body-lg`}
          onClick={() =>
            mutate((v) => api.startLiveGame(day.matchId, { homeTeamId: home, awayTeamId: away, expectedVersion: v }), `Partida #${nextOrder} iniciada.`)
          }
        >
          Iniciar Partida #{nextOrder}
        </button>
        {home === away ? <p role="alert" className="text-body text-danger">Escolha duas cores diferentes.</p> : null}
        {day.games.length > 0 ? <DayStandings day={day} caption="Até agora" /> : null}
      </section>
    );
  }

  const sides = [game.homeTeamId, game.awayTeamId];
  const score: Record<string, number> = { [game.homeTeamId]: game.homeScore, [game.awayTeamId]: game.awayScore };
  const tied = game.homeScore === game.awayScore;
  const issue = finishIssue(game.homeScore, game.awayScore, game, penWinner);
  const keepers = goalkeepersForGame(day, game);
  const other = (teamId: string) => (teamId === game.homeTeamId ? game.awayTeamId : game.homeTeamId);

  function addGoal(playerProfileId: string, name: string, playerTeam: string, goalId = newGoalId(), asOwnGoal = ownGoal) {
    const credited = asOwnGoal ? other(playerTeam) : playerTeam;
    // Flash imediato no botão tocado (o placar muda quando o servidor confirma; nunca há gol "fantasma").
    setFlash((f) => ({ id: playerProfileId, tick: (f?.tick ?? 0) + 1 }));
    // Mesmo goalId na repetição (conflito ou "Tentar de novo"): sem gol em dobro.
    mutate(
      (v) => api.addLiveGoal(day.matchId, game!.id, { goalId, playerProfileId, ownGoal: asOwnGoal, expectedVersion: v }),
      `${asOwnGoal ? "Gol contra de" : "Gol de"} ${name}: ${colorOf(credited)} marcou.`,
      { retryOnConflict: true },
    ).then((ok) => {
      if (!ok) toast.show(`Gol de ${name} não foi salvo.`, "error", { label: "Tentar de novo", onClick: () => addGoal(playerProfileId, name, playerTeam, goalId, asOwnGoal) });
    });
    vibrateGoal(); // opcional: o aviso "Gol de X" continua sendo a confirmação
    setOwnGoal(false);
  }

  return (
    <section aria-labelledby="ao-vivo-titulo" className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ao-vivo-titulo" className="flex items-center gap-2 font-display text-display-card uppercase italic text-fg">
          Partida #{game.order}
          <StatusBadge tone="danger" dot>
            ao vivo
          </StatusBadge>
        </h2>
        <span className="text-label text-fg-muted">Fora: {colorOf(waitingTeamId(day, game.homeTeamId, game.awayTeamId) ?? "")}</span>
      </div>

      {/* Placar: um único elevation-2 na tela (decisão 27/11); cada cor mantém a borda do time. */}
      <div className="grid grid-cols-2 gap-sm rounded-card border border-line-subtle bg-card p-sm shadow-elevation-2">
        {sides.map((teamId) => {
          const t = day.teams.find((x) => x.id === teamId)!;
          const last = lastGoalForSide(game, teamId);
          return (
            <ScoreSide
              key={teamId}
              team={t}
              score={score[teamId]}
              last={last}
              busy={busy}
              onUndo={() =>
                last &&
                mutate(
                  (v) => api.removeLiveGoal(day.matchId, game.id, last.id, v),
                  `Gol de ${playerDisplayName(last.displayName)} desfeito: placar e artilharia corrigidos.`,
                ).then((ok) => {
                  if (ok) toast.show("Gol desfeito", "info");
                })
              }
            />
          );
        })}
      </div>

      <div className="flex flex-col gap-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Overline brand>Toque em quem marcou</Overline>
          <button
            type="button"
            aria-pressed={ownGoal}
            onClick={() => setOwnGoal((v) => !v)}
            className={`press min-h-touch-game rounded-full border px-4 text-button ${ownGoal ? "border-danger bg-danger-bg text-danger" : "border-line-control bg-transparent text-fg"} ${focusRing}`}
          >
            {ownGoal ? "Próximo toque: gol contra" : "+ Gol contra"}
          </button>
        </div>
        {sides.map((teamId) => {
          const players = day.players.filter((p) => p.teamId === teamId && p.present);
          const team = day.teams.find((x) => x.id === teamId);
          const style = team ? teamStyle(team) : null;
          return (
            <div key={teamId} role="group" aria-label={`Jogadores do ${colorOf(teamId)}`} className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <span className="col-span-2 flex w-full items-center gap-1 text-overline uppercase text-fg-muted">
                {team ? <TeamDot team={team} showLabel={false} /> : null}
                {colorOf(teamId)} · toque em quem marcou
              </span>
              {players.map((p) => {
                const name = playerDisplayName(p.displayName);
                return (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => addGoal(p.playerProfileId, name, teamId)}
                    aria-label={`${ownGoal ? "Gol contra de" : "Gol de"} ${name} (${colorOf(teamId)})`}
                    key={flash?.id === p.playerProfileId ? `${p.playerProfileId}-${flash.tick}` : p.playerProfileId}
                    style={{ ["--team-flash" as string]: style?.cssColor }}
                    className={`${gameButton} min-w-0 border ${ownGoal ? "border-danger bg-card" : "border-line-control bg-subtle"} text-fg ${flash?.id === p.playerProfileId ? "fa-team-flash" : ""}`}
                  >
                    {/* Ponto da cor do time (10 px): dá para saber o time de qualquer botão sem olhar o título. */}
                    <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${style?.swatch ?? "bg-raised"}`} />
                    <span className="min-w-0 break-words text-left">
                      {ownGoal ? "GC " : ""}
                      {name}
                    </span>
                  </button>
                );
              })}
              {players.length === 0 ? <span className="col-span-2 text-label text-fg-muted">Ninguém presente.</span> : null}
            </div>
          );
        })}
      </div>

      {tied ? (
        <fieldset className="fa-stage-in rounded-card border border-warning/50 bg-warning-bg p-4">
          <legend className="px-1 text-overline uppercase text-warning">Empate · disputa de pênaltis</legend>
          <p className="text-body text-fg-secondary">Quem ganhou nos pênaltis? Não conta no placar nem na artilharia.</p>
          <div className="mt-sm grid grid-cols-2 gap-2">
            {sides.map((id) => (
              <label
                key={id}
                className={`press flex min-h-touch-game cursor-pointer items-center justify-center gap-2 rounded-full border-2 px-3 text-button transition-colors duration-instant ease-standard has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${
                  penWinner === id ? "border-action bg-action text-fg-on-brand shadow-glow-active" : "border-line-control bg-card text-fg"
                }`}
              >
                <input type="radio" name={`pen-${game.id}`} className="sr-only" checked={penWinner === id} onChange={() => setPenWinner(id)} />
                {penWinner === id ? <Icon name="check" size={18} /> : null}
                {colorOf(id)}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <SavesCounter
        keepers={keepers}
        saves={savesFromGame(game)}
        disabled={busy}
        onAdjust={(goalkeeperProfileId, delta) => {
          const keeper = keepers.find((k) => k.playerProfileId === goalkeeperProfileId);
          const name = keeper ? playerDisplayName(keeper.displayName) : "goleiro";
          mutate(
            (v, latest) => {
              // Recalcula sobre a súmula mais nova (inclusive após conflito com outro aparelho).
              const fresh = latest.games.find((g) => g.id === game.id);
              if (!fresh || fresh.status !== "InProgress") throw new Error(`A Partida #${game.order} não está mais em andamento.`);
              return api.updateLiveGame(day.matchId, game.id, inProgressSavesBody(fresh, applySaveDelta(fresh, goalkeeperProfileId, delta), v));
            },
            delta > 0 ? `Defesa de pênalti de ${name} salva.` : `Defesa de pênalti de ${name} removida.`,
            { retryOnConflict: true },
          );
        }}
        colorOf={colorOf}
        clamp={clampSaves}
      />

      {issue ? (
        <p role="status" className="text-body text-warning">
          {issue}
        </p>
      ) : null}
      <button
        type="button"
        disabled={busy || !!issue}
        className={`${primaryButton} min-h-14 text-body-lg`}
        onClick={() =>
          mutate(
            (v) =>
              api.finishLiveGame(day.matchId, game.id, {
                penaltyWinnerTeamId: penaltyWinnerFor(game.homeScore, game.awayScore, penWinner),
                // Defesas já gravadas ao vivo: reenvia o valor salvo para o fechamento ficar igual ao servidor.
                penaltySaves: savesToInput(savesFromGame(game)),
                expectedVersion: v,
              }),
            `Partida #${game.order} encerrada. Prepare a #${game.order + 1}.`,
          )
        }
      >
        Finalizar Partida #{game.order} e preparar #{game.order + 1}
      </button>
    </section>
  );
}

/** Um lado do placar: cor, número animado (≤ 300 ms), último gol e "Desfazer gol". */
function ScoreSide({
  team,
  score,
  last,
  busy,
  onUndo,
}: {
  team: LiveDay["teams"][number];
  score: number;
  last: ReturnType<typeof lastGoalForSide>;
  busy: boolean;
  onUndo: () => void;
}) {
  const style = teamStyle(team);
  const change = useScoreChange(score);
  const cardRef = useRef<HTMLDivElement>(null);

  // Gol: a borda do time pulsa uma vez (280 ms). Gol desfeito: sem pulso. Menos movimento: sem pulso.
  useEffect(() => {
    if (change.dir !== "up" || change.tick === 0) return;
    const el = cardRef.current;
    if (!el || typeof el.animate !== "function") return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    el.animate(
      [{ boxShadow: `0 0 0 0 ${style.cssColor}` }, { boxShadow: `0 0 0 4px ${style.cssColor}` }, { boxShadow: `0 0 0 0 ${style.cssColor}` }],
      { duration: 280, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    );
  }, [change.dir, change.tick, style.cssColor]);

  return (
    <div ref={cardRef} className={`flex flex-col items-center gap-1 rounded-xl border-2 ${style.border} bg-card p-sm`}>
      <TeamDot team={team} size={12} className="text-body-strong" />
      <AnimatedScore value={score} dir={change.dir} tick={change.tick} label={`${style.label} ${score} gols`} />
      <p className="min-h-4 text-caption text-fg-muted">
        {last ? `Último: ${playerDisplayName(last.displayName)}${last.ownGoal ? " (contra)" : ""}` : "Sem gols"}
      </p>
      {/* Desfazer explícito: remove o último gol da cor e a autoria juntos (placar + artilharia). */}
      <button
        type="button"
        disabled={busy || !last}
        className={`${gameButton} w-full border border-line-control bg-transparent text-button text-fg hover:bg-raised`}
        aria-label={last ? `Desfazer o último gol do ${style.label}, de ${playerDisplayName(last.displayName)}` : `Sem gol do ${style.label} para desfazer`}
        onClick={onUndo}
      >
        <Icon name="undo" size={18} />
        {last ? `Desfazer · ${playerDisplayName(last.displayName)}` : "Desfazer"}
      </button>
    </div>
  );
}
