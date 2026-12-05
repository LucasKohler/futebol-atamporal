"use client";

import { useEffect, useState } from "react";
import { api, type LiveDay } from "@/lib/api";
import { currentGame } from "@/lib/live";
import { Icon } from "@/components/icons/Icon";
import { TeamDot } from "@/components/ui";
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
    <section aria-labelledby="ao-vivo-publico" className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4">
      <div className="flex flex-col gap-1">
        <h2 id="ao-vivo-publico" className="text-subtitle text-fg">
          {day.matchStatus === "Completed" ? "Resultado do dia" : "Pelada ao vivo"}
        </h2>
        <p className="text-caption text-fg-muted">Vitória no tempo normal ou nos pênaltis vale 1.</p>
      </div>
      {now ? (
        <div role="status" aria-live="polite" className="rounded-control border border-line-subtle bg-subtle p-4 text-center">
          <p className="text-label text-fg-muted">Partida #{now.order} em andamento</p>
          <p className="sr-only">
            {colorOf(now.homeTeamId)} {now.homeScore} x {now.awayScore} {colorOf(now.awayTeamId)}
          </p>
          <div aria-hidden="true" className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {[now.homeTeamId, "x", now.awayTeamId].map((id, i) => {
              if (id === "x") {
                return (
                  <span key="x" className="font-display text-title text-fg-muted">
                    x
                  </span>
                );
              }
              const t = day.teams.find((x) => x.id === id);
              return (
                <div key={id} className="flex flex-col items-center gap-1">
                  <span className="flex items-center gap-1 text-body-strong text-fg">
                    {t ? <TeamDot team={t} /> : colorOf(id)}
                  </span>
                  <span className="font-display text-display-stat tabular-nums text-fg">
                    {i === 0 ? now.homeScore : now.awayScore}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
      <PublicStandings day={day} caption="Pelada ao vivo" />
      <details className="group">
        <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-2 text-label text-fg">
          Partidas do dia ({day.games.length})
          <Icon name="expand_more" className="text-fg-muted transition-transform duration-fast ease-standard group-open:rotate-180" />
        </summary>
        <div className="mt-2">
          <DayGamesList day={day} />
        </div>
      </details>
    </section>
  );
}
