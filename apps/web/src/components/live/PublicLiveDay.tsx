"use client";

import { useEffect, useState } from "react";
import { api, type LiveDay } from "@/lib/api";
import { currentGame } from "@/lib/live";
import { Icon } from "@/components/icons/Icon";
import { Card, SectionTitle, TeamDot } from "@/components/ui";
import { colorResolver, DayGamesList, normalizeLiveDay, PublicStandings } from "./DayBoard";

const POLL_MS = 15_000;
const LIVE_STATUSES = ["Drawn", "InProgress", "AwaitingClose"];

/** Leitura pública do dia (membro ativo): jogo em andamento, partidas com pênaltis e defesas, classificação. */
export function PublicLiveDay({ matchId, matchStatus }: { matchId: string; matchStatus: string }) {
  const [day, setDay] = useState<LiveDay | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .getLive(matchId)
        .then((d) => {
          if (!cancelled) {
            setDay(d ? normalizeLiveDay(d) : null);
            setError(null);
          }
        })
        .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Erro"));
    load();
    // Atualiza sozinho enquanto a pelada está rolando e a aba está visível.
    const live = matchStatus === "InProgress" || matchStatus === "AwaitingClose" || matchStatus === "Drawn";
    const t = live
      ? window.setInterval(() => {
          if (document.visibilityState !== "hidden") load();
        }, POLL_MS)
      : undefined;
    return () => {
      cancelled = true;
      if (t) window.clearInterval(t);
    };
  }, [matchId, matchStatus]);

  if (error) return null; // sem partidas lançadas ou dia sem sorteio: a tela da lista segue normal
  if (!day) return null;
  if (day.games.length === 0 && !LIVE_STATUSES.includes(day.matchStatus)) return null;

  const colorOf = colorResolver(day);
  const now = currentGame(day);
  return (
    <section aria-labelledby="ao-vivo-publico" className="flex flex-col gap-3">
      <SectionTitle
        id="ao-vivo-publico"
        aside={
          now ? (
            <span className="inline-flex items-center gap-1.5 text-overline uppercase text-success">
              <span aria-hidden="true" className="fa-verify-dot h-2 w-2 rounded-full bg-team-green" />
              Ao vivo
            </span>
          ) : null
        }
      >
        {day.matchStatus === "Completed" ? "Resultado do dia" : "Pelada ao vivo"}
      </SectionTitle>
      {now ? (
        <Card as="div" role="status" aria-live="polite" className="!border-team-green text-center">
          <p className="text-caption text-fg-muted">Partida #{now.order} em andamento</p>
          <p className="sr-only">
            {colorOf(now.homeTeamId)} {now.homeScore} x {now.awayScore} {colorOf(now.awayTeamId)}
          </p>
          <div aria-hidden="true" className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <LiveTeam day={day} teamId={now.homeTeamId} />
            <p className="flex items-center gap-3 font-display text-display-score tabular-nums text-fg">
              {now.homeScore}
              <span className="text-display-card text-fg-muted">x</span>
              {now.awayScore}
            </p>
            <LiveTeam day={day} teamId={now.awayTeamId} />
          </div>
        </Card>
      ) : null}
      <Card as="div" className="flex flex-col gap-2 !pb-1">
        <PublicStandings day={day} caption="Pelada ao vivo" />
        <p className="text-caption text-fg-muted">Vitória no tempo normal ou nos pênaltis vale 1.</p>
        <details className="group border-t border-line-subtle">
          <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-2 text-label text-fg">
            Partidas do dia ({day.games.length})
            <Icon name="expand_more" className="text-fg-muted transition-transform duration-fast ease-standard group-open:rotate-180" />
          </summary>
          <div className="pb-3">
            <DayGamesList day={day} />
          </div>
        </details>
      </Card>
    </section>
  );
}

/** Ponto da cor + nome do time em Barlow, ao lado do placar. */
function LiveTeam({ day, teamId }: { day: LiveDay; teamId: string }) {
  const team = day.teams.find((t) => t.id === teamId);
  return (
    <span className="flex min-w-0 flex-col items-center gap-2">
      {team ? <TeamDot team={team} size={14} showLabel={false} /> : null}
      <span className="break-words font-display text-display-card uppercase italic text-fg">{colorResolver(day)(teamId)}</span>
    </span>
  );
}
