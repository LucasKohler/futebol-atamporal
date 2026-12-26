"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AdminEmpty } from "@/components/admin/AdminCard";
import { focusRing, gameButton, primaryButton, secondaryButton } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect, TeamDot, useToast, type CustomSelectOption } from "@/components/ui";
import { colorResolver, DayStandings } from "@/components/live/DayBoard";
import { api, type LiveDay } from "@/lib/api";
import {
  applySaveDelta,
  clampSaves,
  currentGame,
  inProgressSavesBody,
  savesAfterKeeperChange,
  savesFromGame,
  defaultMatchup,
  finishIssue,
  goalkeepersForGame,
  playersInGame,
  rotatingKeepers,
  lastGoalForSide,
  newGoalId,
  penaltyWinnerFor,
  savesToInput,
  waitingTeamId,
  type GameSides,
} from "@/lib/live";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { vibrateGoal } from "@/lib/motion";
import { teamStyle } from "@/lib/teams";
import { AnimatedScore, useScoreChange } from "@/components/live/AnimatedScore";
import { KeeperSelects } from "./KeeperSelects";
import { SavesCounter } from "./SavesCounter";

/**
 * Grava uma alteração com a versão lida. `fn` recebe também a súmula atual (ou a recarregada, na repetição após
 * conflito), para calcular a mudança sobre o estado mais novo do servidor.
 */
export type Mutate = (fn: (version: number, day: LiveDay) => Promise<LiveDay>, success?: string, opts?: { retryOnConflict?: boolean }) => Promise<boolean>;

const LIVE_STATUSES = ["Drawn", "InProgress", "AwaitingClose"];

/**
 * Aba 1 · Súmula ao vivo (16b, beira de campo): iniciar, gol com 1 toque em quem marcou (alvo de 56 px, flash na cor
 * do time), Desfazer sempre visível, pênaltis, defesas e finalizar. Nada aqui passa de 300 ms (ui-motion).
 */
export function LiveTab({
  day,
  busy,
  mutate,
  onGoToCheck,
  matchLabel,
}: {
  day: LiveDay;
  busy: boolean;
  mutate: Mutate;
  onGoToCheck: () => void;
  /** Data e nome do dia ("10/12 · Pelada de quinta"), como a legenda do Stitch 16b. */
  matchLabel?: string;
}) {
  const toast = useToast();
  const [flash, setFlash] = useState<{ id: string; tick: number } | null>(null);
  const colorOf = colorResolver(day);
  const game = currentGame(day);
  const nextOrder = day.games.length + 1;
  const suggested = defaultMatchup(day);
  const teamOptions: CustomSelectOption[] = day.teams.map((t) => {
    const style = teamStyle(t);
    return { id: t.id, label: style.label, teamColor: t.color, teamName: style.label };
  });
  const [home, setHome] = useState(suggested.homeTeamId);
  const [away, setAway] = useState(suggested.awayTeamId);
  // Rodízio de 4 goleiros: começa na dupla da vez e o admin troca antes de iniciar.
  const [starters, setStarters] = useState<Pick<GameSides, "homeGoalkeeperId" | "awayGoalkeeperId">>({ homeGoalkeeperId: suggested.homeGoalkeeperId, awayGoalkeeperId: suggested.awayGoalkeeperId });
  // "Gol contra" fica armado na cor escolhida: o próximo toque no autor do time lança o gol contra (credita a outra cor).
  const [ownGoalTeam, setOwnGoalTeam] = useState<string | null>(null);
  // Só o vencedor nos pênaltis fica no aparelho até finalizar (a API o aceita apenas no encerramento).
  // As defesas 🧤 vêm da súmula salva no servidor: cada toque grava na hora e sobrevive a recarga.
  const [penWinner, setPenWinner] = useState<string | null>(null);

  // Nova sugestão a cada partida encerrada ("quem ganha fica").
  useEffect(() => {
    setHome(suggested.homeTeamId);
    setAway(suggested.awayTeamId);
    setStarters({ homeGoalkeeperId: suggested.homeGoalkeeperId, awayGoalkeeperId: suggested.awayGoalkeeperId });
  }, [suggested.homeTeamId, suggested.awayTeamId, suggested.homeGoalkeeperId, suggested.awayGoalkeeperId, day.games.length]);

  // Estado local de pênaltis/🧤 vale só para o jogo em andamento.
  useEffect(() => {
    setPenWinner(null);
    setOwnGoalTeam(null);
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
        <h1 id="iniciar-titulo" className="font-display text-display-card uppercase tracking-wide text-fg">
          Partida #{nextOrder}
        </h1>
        {lastWinner ? (
          <p className="text-body text-fg-secondary">
            Quem ganha fica: {colorOf(lastWinner)} venceu a anterior{waiting ? ` e enfrenta quem estava fora.` : "."}
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-sm">
          <CustomSelect mode="single" label="Cor 1" options={teamOptions} value={home} onChange={setHome} />
          <CustomSelect mode="single" label="Cor 2" options={teamOptions} value={away} onChange={setAway} />
        </div>
        {waiting ? <p className="text-body text-fg-secondary">Fica de fora: {colorOf(waiting)}</p> : null}
        <KeeperSelects day={day} game={{ homeTeamId: home, awayTeamId: away, ...starters }} disabled={busy} onChange={setStarters} />
        {rotatingKeepers(day).length > 0 ? (
          <p className="text-caption text-fg-muted">
            Os goleiros são só a sugestão do rodízio: toque para escolher outro. Se alguém faltou, desmarque “Veio” na aba Fim para o app não sugerir mais.
          </p>
        ) : null}
        <button
          type="button"
          disabled={busy || !home || !away || home === away}
          className={`${primaryButton} min-h-14 text-body-lg`}
          onClick={() =>
            mutate((v) => api.startLiveGame(day.matchId, { homeTeamId: home, awayTeamId: away, ...starters, expectedVersion: v }), `Partida #${nextOrder} iniciada.`)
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
  const onField = playersInGame(day, game).filter((p) => p.present);
  const other = (teamId: string) => (teamId === game.homeTeamId ? game.awayTeamId : game.homeTeamId);
  // Desfazer global do Stitch (16b): remove o evento mais recente, qualquer que seja a cor.
  const lastGoal = game.goals.length > 0 ? game.goals[game.goals.length - 1] : null;
  const dateLabel = matchLabel ?? new Date(`${day.localDate}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

  function addGoal(playerProfileId: string, name: string, playerTeam: string, goalId = newGoalId(), asOwnGoal = ownGoalTeam === playerTeam) {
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
    setOwnGoalTeam(null);
  }

  return (
    <section aria-labelledby="ao-vivo-titulo" className="flex flex-col gap-md">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 id="ao-vivo-titulo" className="font-display text-display-card uppercase tracking-wide text-fg">
          Partida #{game.order} · <span className="text-fg-brand">ao vivo</span>
        </h1>
        <span className="text-caption text-fg-muted">{dateLabel}</span>
      </div>

      {/* Placar em dois cards de time, um ao lado do outro, cada um com a borda da cor. */}
      <div className="grid grid-cols-2 items-stretch gap-3">
        {sides.map((teamId) => {
          const team = day.teams.find((x) => x.id === teamId);
          if (!team) return null;
          const last = lastGoalForSide(game, teamId);
          return <ScoreSide key={teamId} team={team} score={score[teamId]} last={last} />;
        })}
      </div>

      {/* Desfazer em linha própria, como no 16b: mostra o último evento e o autor do gol a remover. */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line-subtle bg-subtle px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon name="sports_soccer" size={18} className="shrink-0 text-fg-brand" />
          <span className="min-w-0 text-caption text-fg-secondary">
            {lastGoal ? `Último: ${playerDisplayName(lastGoal.displayName)} (${colorOf(lastGoal.teamCreditedId)})` : "Nenhum gol nesta partida"}
          </span>
        </div>
        <button
          type="button"
          disabled={busy || !lastGoal}
          aria-label={lastGoal ? `Desfazer o último gol de ${playerDisplayName(lastGoal.displayName)}` : "Sem gol para desfazer"}
          onClick={() =>
            lastGoal &&
            mutate(
              (v) => api.removeLiveGoal(day.matchId, game.id, lastGoal.id, v),
              `Gol de ${playerDisplayName(lastGoal.displayName)} desfeito: placar e artilharia corrigidos.`,
            ).then((ok) => {
              if (ok) toast.show("Gol desfeito", "info");
            })
          }
          className={`press inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-line-control bg-card px-3 py-2 text-label text-fg transition-colors duration-instant ease-standard hover:bg-raised disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
        >
          <Icon name="undo" size={18} />
          Desfazer{lastGoal ? ` · ${playerDisplayName(lastGoal.displayName)}` : ""}
        </button>
      </div>

      {/* Gol com 1 toque, separado por cor: cabeçalho na cor do time e "Gol contra" à direita. */}
      <div className="flex flex-col gap-4">
        {sides.map((teamId) => {
          const players = onField.filter((p) => p.teamId === teamId);
          const team = day.teams.find((x) => x.id === teamId);
          const style = team ? teamStyle(team) : null;
          const armed = ownGoalTeam === teamId;
          const headerText = team?.color === "Preto" ? "text-fg-secondary" : style?.text ?? "text-fg-secondary";
          const chipTone =
            team?.color === "Verde" ? "border-team-green bg-success-bg" : team?.color === "Preto" ? "border-line-control bg-card" : "border-team-orange bg-warning-bg";
          return (
            <section key={teamId} aria-label={`Marcar gol para o time ${colorOf(teamId)}`} className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className={`inline-block h-4 w-1 shrink-0 rounded-full ${style?.swatch ?? "bg-raised"}`} />
                  <h2 className={`text-overline uppercase tracking-wider ${headerText}`}>{colorOf(teamId).toUpperCase()} · TOQUE EM QUEM MARCOU</h2>
                </div>
                <button
                  type="button"
                  aria-pressed={armed}
                  aria-label={`+ Gol contra (${colorOf(teamId)})`}
                  onClick={() => setOwnGoalTeam((v) => (v === teamId ? null : teamId))}
                  className={`press min-h-8 shrink-0 rounded-full border px-2.5 py-1 text-caption transition-colors duration-instant ease-standard ${
                    armed ? "border-danger bg-danger-bg text-danger" : "border-line-subtle bg-subtle text-fg-muted hover:text-fg"
                  } ${focusRing}`}
                >
                  + Gol contra
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {players.map((p) => {
                  const name = playerDisplayName(p.displayName);
                  return (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => addGoal(p.playerProfileId, name, teamId)}
                      aria-label={`${armed ? "Gol contra de" : "Gol de"} ${name} (${colorOf(teamId)})`}
                      key={flash?.id === p.playerProfileId ? `${p.playerProfileId}-${flash.tick}` : p.playerProfileId}
                      style={{ ["--team-flash" as string]: style?.cssColor }}
                      className={`${gameButton} min-w-0 justify-between gap-2 border text-fg ${
                        armed ? "border-danger bg-danger-bg" : chipTone
                      } ${flash?.id === p.playerProfileId ? "fa-team-flash" : ""}`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${style?.swatch ?? "bg-raised"}`} />
                        <span className="min-w-0 break-words text-left text-body-strong">{name}</span>
                      </span>
                      <Icon name="add" size={20} className={armed ? "text-danger" : team?.color === "Preto" ? "text-fg-secondary" : style?.text ?? "text-fg-secondary"} />
                    </button>
                  );
                })}
                {players.length === 0 ? <span className="col-span-2 text-label text-fg-muted">Ninguém presente.</span> : null}
              </div>
              {armed ? (
                <p className="text-caption text-danger">
                  Toque no autor do gol contra do {colorOf(teamId)}: o gol conta para {colorOf(other(teamId))}.
                </p>
              ) : null}
            </section>
          );
        })}
      </div>

      {tied ? (
        <fieldset aria-label="Empate · disputa de pênaltis" className="fa-stage-in flex flex-col gap-3 rounded-card border border-action/50 bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Icon name="sports" size={18} className="text-fg-brand" />
              <span className="text-overline uppercase tracking-wider text-fg-brand">Empate · disputa de pênaltis</span>
            </div>
            <span className="text-caption text-fg-muted">Toque para marcar</span>
          </div>
          <p className="text-body text-fg-secondary">Quem ganhou nos pênaltis? Não conta no placar nem na artilharia.</p>
          <div className="grid grid-cols-2 gap-3">
            {sides.map((id) => (
              <label
                key={id}
                className={`press flex min-h-touch-game cursor-pointer items-center justify-center gap-2 rounded-full border px-3 text-button transition-colors duration-instant ease-standard has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${
                  penWinner === id ? "border-action bg-action text-fg-on-brand shadow-glow-active" : "border-line-control bg-subtle text-fg"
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
        swatchOf={(teamId) => {
          const team = day.teams.find((t) => t.id === teamId);
          return team ? teamStyle(team).swatch : undefined;
        }}
        clamp={clampSaves}
      />

      <KeeperSelects
        day={day}
        game={game}
        disabled={busy}
        onChange={(next) =>
          mutate((v, latest) => {
            const fresh = latest.games.find((g) => g.id === game.id);
            if (!fresh || fresh.status !== "InProgress") throw new Error(`A Partida #${game.order} não está mais em andamento.`);
            const saves = savesToInput(savesAfterKeeperChange(savesFromGame(fresh), fresh, next));
            return api.updateLiveGame(day.matchId, game.id, { ...inProgressSavesBody(fresh, saves, v), ...next });
          }, "Goleiros da partida atualizados.")
        }
      />

      {issue ? (
        <p role="status" className="text-body text-warning">
          {issue}
        </p>
      ) : null}

      {/* Único CTA dourado da tela, no fluxo normal ao fim da página (não cobre os cards). */}
      <div className="pt-1">
        <button
          type="button"
          disabled={busy || !!issue}
          className={`${primaryButton} min-h-12 w-full text-button`}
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
      </div>
    </section>
  );
}

/** Um lado do placar: cor, número animado (≤ 300 ms) e último gol da cor. */
function ScoreSide({
  team,
  score,
  last,
}: {
  team: LiveDay["teams"][number];
  score: number;
  last: ReturnType<typeof lastGoalForSide>;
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
    <article ref={cardRef} className={`flex flex-col items-center justify-between gap-2 rounded-card border ${style.border} bg-card p-4 text-center shadow-elevation-1`}>
      <TeamDot team={team} size={12} className="text-subtitle" />
      <AnimatedScore value={score} dir={change.dir} tick={change.tick} label={`${style.label} ${score} gols`} />
      <p className="min-h-4 text-caption text-fg-muted">
        {last ? `Último: ${playerDisplayName(last.displayName)}${last.ownGoal ? " (contra)" : ""}` : "Sem gols"}
      </p>
    </article>
  );
}
