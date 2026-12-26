import type { Draw } from "@/lib/api";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { goalkeeperPairsText, isGoalkeeper, orderedMembers, teamStyle } from "@/lib/teams";
import { Card, TeamDot } from "@/components/ui";

/**
 * Times da rodada (04s): um card por cor, com a borda e o nome na cor do time.
 * O goleiro aparece primeiro e, sem goleiro no sorteio, o card avisa do rodízio.
 */
export function ConfirmedTeams({ draw }: { draw: Draw }) {
  const teams = (Array.isArray(draw.teams) ? [...draw.teams] : []).sort((a, b) => a.sortOrder - b.sortOrder);
  const pairs = goalkeeperPairsText(draw);
  return (
    <section aria-labelledby="times-titulo" className="flex flex-col gap-3">
      <h2 id="times-titulo" className="text-subtitle text-fg">
        Times da rodada
      </h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {teams.map((team) => {
          const style = teamStyle(team);
          const members = Array.isArray(team.members) ? team.members : [];
          return (
            <Card key={team.id} className={`flex flex-col gap-2 border ${style.border}`}>
              <h3 className="text-subtitle text-fg">
                <TeamDot team={team} size={12} />
              </h3>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-body text-fg">
                {orderedMembers({ ...team, members }).map((m) => (
                  <li key={m.playerProfileId} className="break-words">
                    {playerDisplayName(m.displayName)}
                    {isGoalkeeper(m) ? <span className="text-caption text-fg-muted"> · gol</span> : null}
                  </li>
                ))}
              </ul>
              {!draw.isLegacy && !pairs && !members.some(isGoalkeeper) ? (
                <p className="text-caption text-fg-muted">Gol em rodízio</p>
              ) : null}
            </Card>
          );
        })}
      </div>
      {pairs ? <p className="text-body text-fg-secondary">Goleiros em rodízio, uma dupla por partida: {pairs}</p> : null}
    </section>
  );
}
