"use client";

import { colorResolver } from "@/components/live/DayBoard";
import { CustomSelect } from "@/components/ui";
import type { LiveDay } from "@/lib/api";
import { rotatingKeepers, type GameSides } from "@/lib/live";
import { playerDisplayName } from "@/lib/playerDisplayName";

/** Rodízio de 4 goleiros: quem defende cada cor nesta partida. Some quando o dia não tem rodízio. */
export function KeeperSelects({
  day,
  game,
  disabled,
  onChange,
}: {
  day: LiveDay;
  game: GameSides;
  disabled?: boolean;
  /** Lado sem goleiro (faltou gente) é null, nunca "". */
  onChange: (keepers: { homeGoalkeeperId: string | null; awayGoalkeeperId: string | null }) => void;
}) {
  const keepers = rotatingKeepers(day);
  if (keepers.length === 0) return null;
  const colorOf = colorResolver(day);
  const options = keepers.map((k) => ({ id: k.playerProfileId, label: playerDisplayName(k.displayName) }));
  const home = game.homeGoalkeeperId ?? null;
  const away = game.awayGoalkeeperId ?? null;
  // Escolher quem está do outro lado troca os dois de lado: nunca fica o mesmo goleiro nas duas cores.
  return (
    <div className="grid grid-cols-2 gap-sm">
      <CustomSelect
        mode="single"
        label={`Goleiro do ${colorOf(game.homeTeamId)}`}
        options={options}
        value={home ?? ""}
        disabled={disabled}
        onChange={(id) => id !== home && onChange({ homeGoalkeeperId: id, awayGoalkeeperId: id === away ? home : away })}
      />
      <CustomSelect
        mode="single"
        label={`Goleiro do ${colorOf(game.awayTeamId)}`}
        options={options}
        value={away ?? ""}
        disabled={disabled}
        onChange={(id) => id !== away && onChange({ homeGoalkeeperId: id === home ? away : home, awayGoalkeeperId: id })}
      />
    </div>
  );
}
