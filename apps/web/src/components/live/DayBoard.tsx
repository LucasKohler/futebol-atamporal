"use client";

import type { ReactNode } from "react";
import type { LiveDay, LiveGame, LiveStanding } from "@/lib/api";
import { gameKeepersText, gameResultText, sortedStandings } from "@/lib/live";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { teamStyle } from "@/lib/teams";
import { Icon } from "@/components/icons/Icon";
import { StickyTable, TeamDot, type Column } from "@/components/ui";

/**
 * A API pode devolver coleção nula ou objeto no lugar de lista. Normaliza o dia na entrada
 * da tela para que classificações, jogos e jogadores vazios caiam no estado vazio previsto.
 */
export function normalizeLiveDay(day: LiveDay): LiveDay {
  return {
    ...day,
    teams: Array.isArray(day.teams) ? day.teams : [],
    games: Array.isArray(day.games)
      ? day.games.map((game) => ({
          ...game,
          goals: Array.isArray(game.goals) ? game.goals : [],
          penaltySaves: Array.isArray(game.penaltySaves) ? game.penaltySaves : [],
        }))
      : [],
    standings: Array.isArray(day.standings) ? day.standings : [],
    players: Array.isArray(day.players) ? day.players : [],
  };
}

/** teamId dos goleiros do rodízio na API: não são de nenhuma cor. */
const NO_TEAM_ID = "00000000-0000-0000-0000-000000000000";

export function colorResolver(day: LiveDay) {
  return (teamId: string) => {
    const t = day.teams.find((x) => x.id === teamId);
    if (t) return teamStyle(t).label;
    return teamId === NO_TEAM_ID ? "Rodízio" : "?";
  };
}

/** Colunas da classificação do dia (regra A): vitórias totais com pênaltis, saldo e gols. */
export function standingColumns(day: LiveDay): Column<LiveStanding>[] {
  const colorOf = colorResolver(day);
  return [
    {
      key: "cor",
      header: "Cor",
      cell: (s) => {
        const team = day.teams.find((t) => t.id === s.teamId);
        const style = team ? teamStyle(team) : null;
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              aria-hidden="true"
              data-team-dot
              className={["inline-block h-2.5 w-2.5 shrink-0 rounded-full", style?.swatch ?? "bg-raised"].join(" ")}
            />
            <span>{style?.label ?? colorOf(s.teamId)}</span>
            {s.isDayLeader && s.played > 0 ? (
              <Icon name="emoji_events" size={14} label="Líder do dia" className="text-fg-brand" />
            ) : null}
          </span>
        );
      },
    },
    // 04s: colunas curtas centralizadas; V em texto primário forte e G dourado para o líder do dia.
    { key: "j", header: "J", numeric: true, cell: (s) => <span className="text-fg-secondary">{s.played}</span> },
    { key: "v", header: "V", numeric: true, cell: (s) => <span className="font-semibold text-fg">{s.wins}</span> },
    { key: "vp", header: "VP", numeric: true, cell: (s) => <span className="text-fg-secondary">{s.winsPenalties}</span> },
    { key: "d", header: "D", numeric: true, cell: (s) => <span className="text-fg-secondary">{s.losses}</span> },
    {
      key: "sg",
      header: "SG",
      numeric: true,
      cell: (s) => <span className="text-fg-secondary">{s.goalsFor - s.goalsAgainst}</span>,
    },
    {
      key: "g",
      header: "G",
      numeric: true,
      cell: (s) => <span className={s.isDayLeader && s.played > 0 ? "font-semibold text-fg-brand" : "text-fg"}>{s.goalsFor}</span>,
    },
  ];
}

/**
 * Classificação do dia para as telas do admin (tabela inline com a primeira coluna fixa).
 * A versão do jogador usa `PublicStandings`, que monta a mesma tabela com `StickyTable`.
 */
export function DayStandings({
  day,
  caption = "Classificação do dia",
  surface = "page",
}: {
  day: LiveDay;
  caption?: string;
  /** Fundo onde a tabela está: a coluna fixa usa a mesma cor. */
  surface?: "page" | "subtle";
}) {
  const columns = standingColumns(day);
  const rows = sortedStandings(day);
  const bg = surface === "subtle" ? "bg-subtle" : "bg-page";
  // Primeira coluna fixa; o troféu fica na mesma linha do nome (concatenado pela célula "Cor").
  const sticky = `sticky left-0 z-[1] ${bg}`;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-caption text-fg-secondary">
        {caption}: vitória no tempo normal ou nos pênaltis vale 1.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[18rem] table-fixed border-collapse text-left text-body [&_td]:px-1 [&_td]:text-center [&_td]:tabular-nums [&_thead_th]:px-1 [&_thead_th:not(:first-child)]:text-center">
          <caption className="sr-only">{caption}: vitória no tempo normal ou nos pênaltis vale 1.</caption>
          <colgroup>
            <col className="w-[34%]" />
            <col span={6} />
          </colgroup>
          <thead className="text-label text-fg-secondary">
            <tr>
              {columns.map((c, i) => (
                <th key={c.key} scope="col" className={i === 0 ? `py-1 ${sticky}` : "py-1"}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.teamId} className={`border-t border-line-subtle ${s.isDayLeader ? "font-semibold" : ""}`}>
                {columns.map((c, i) =>
                  i === 0 ? (
                    <th key={c.key} scope="row" className={`whitespace-nowrap py-2 ${sticky}`}>
                      {c.cell(s)}
                    </th>
                  ) : (
                    <td key={c.key}>{c.cell(s)}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Tabela "Pelada ao vivo" do jogador: `StickyTable` com a primeira coluna fixa e rolagem horizontal. */
export function PublicStandings({ day, caption = "Pelada ao vivo" }: { day: LiveDay; caption?: string }) {
  return (
    // 04s: J, V, VP, D e SG centralizados, G alinhado à direita.
    <div className="[&_td]:text-center [&_td:last-child]:text-right [&_thead_th:not(:first-child)]:text-center">
      <StickyTable caption={caption} columns={standingColumns(day)} rows={sortedStandings(day)} rowKey={(s) => s.teamId} />
    </div>
  );
}

/** Lista das partidas do dia: placar, vencedor nos pênaltis, defesas e autores. `action` adiciona botões (admin). */
export function DayGamesList({ day, action }: { day: LiveDay; action?: (game: LiveGame) => ReactNode }) {
  const colorOf = colorResolver(day);
  const games = [...day.games].sort((a, b) => a.order - b.order);
  if (games.length === 0) return <p className="text-body text-fg-muted">Nenhuma partida lançada ainda.</p>;
  return (
    <ol className="flex flex-col divide-y divide-line-subtle">
      {games.map((g) => {
        const scorers = g.goals.map((x) => `${playerDisplayName(x.displayName)}${x.ownGoal ? " (contra)" : ""}`);
        const saves = g.penaltySaves
          .filter((s) => s.count > 0)
          .map((s) => `${playerDisplayName(s.displayName)} (${s.count})`)
          .join(", ");
        const keepers = gameKeepersText(day, g, colorOf, playerDisplayName);
        const home = day.teams.find((t) => t.id === g.homeTeamId);
        return (
          <li key={g.id} className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-label uppercase text-fg-muted">
                Partida #{g.order}
                {g.status === "InProgress" ? " · em andamento" : ""}
              </p>
              <p className="flex flex-wrap items-center gap-1.5 text-body-strong text-fg">
                {home ? <TeamDot team={home} showLabel={false} /> : null}
                {gameResultText(g, colorOf)}
              </p>
              {g.status === "Finished" && g.winnerTeamId ? (
                <p className="text-caption text-fg-muted">
                  Vencedor: {colorOf(g.winnerTeamId)}
                  {g.decidedByPenalties ? " (pênaltis alternados)" : ""}
                </p>
              ) : null}
              {keepers ? <p className="text-body text-fg-secondary">{keepers}</p> : null}
              {scorers.length > 0 ? <p className="text-body text-fg-secondary">Gols: {scorers.join(", ")}</p> : null}
              {saves ? <p className="text-body text-fg-secondary">Defesas de pênalti: {saves}</p> : null}
            </div>
            {action ? <div className="flex flex-wrap gap-2">{action(g)}</div> : null}
          </li>
        );
      })}
    </ol>
  );
}
