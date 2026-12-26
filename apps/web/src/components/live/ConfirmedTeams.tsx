import type { Draw } from "@/lib/api";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { goalkeeperPairsText, isGoalkeeper, orderedMembers, teamStyle } from "@/lib/teams";
import { Card, SectionTitle, TeamDot } from "@/components/ui";

/**
 * Times da rodada (04s): um card só, com uma faixa e o nome na cor de cada time.
 * O goleiro aparece primeiro e, sem goleiro no sorteio, o card avisa do rodízio.
 */
export function ConfirmedTeams({ draw, meId }: { draw: Draw; meId?: string }) {
  const teams = (Array.isArray(draw.teams) ? [...draw.teams] : []).sort((a, b) => a.sortOrder - b.sortOrder);
  const pairs = goalkeeperPairsText(draw);
  return (
    <section aria-labelledby="times-titulo" className="flex flex-col gap-3">
      <SectionTitle id="times-titulo" aside={`${teams.length} times`}>
        Times da rodada
      </SectionTitle>
      <Card className="flex flex-col divide-y divide-line-subtle !p-0">
        {teams.map((team) => {
          const style = teamStyle(team);
          const members = Array.isArray(team.members) ? team.members : [];
          return (
            <div key={team.id} data-team={style.label} className="relative flex flex-col gap-2 px-4 py-3">
              <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${style.bar}`} />
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-subtitle text-fg">
                  <TeamDot team={team} size={12} />
                </h3>
                <span className="text-caption tabular-nums text-fg-muted">{members.length} jogadores</span>
              </div>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-body text-fg-secondary">
                {orderedMembers({ ...team, members }).map((m) => (
                  <li key={m.playerProfileId} className={`break-words ${m.playerProfileId === meId ? "font-semibold text-fg-brand" : ""}`}>
                    {playerDisplayName(m.displayName)}
                    {isGoalkeeper(m) ? <span className="text-caption text-fg-muted"> · gol</span> : null}
                  </li>
                ))}
              </ul>
              {!draw.isLegacy && !pairs && !members.some(isGoalkeeper) ? (
                <p className="text-caption text-fg-muted">Gol em rodízio</p>
              ) : null}
            </div>
          );
        })}
      </Card>
      {pairs ? <p className="text-body text-fg-secondary">Goleiros em rodízio, uma dupla por partida: {pairs}</p> : null}
    </section>
  );
}
