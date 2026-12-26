"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Button, CustomSelect, PlayerSelect, type CustomSelectOption, type PlayerOption } from "@/components/ui";
import type { LiveDay } from "@/lib/api";
import { clampSaves, draftIssues, goalkeepersForGame, newGoalId, playersInGame, scoreFromGoals, teamLookup, type GameDraft } from "@/lib/live";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { teamStyle } from "@/lib/teams";
import { KeeperSelects } from "./KeeperSelects";
import { SavesCounter } from "./SavesCounter";

/** Edição completa de uma partida encerrada: cores, gols (autor/gol contra), vencedor nos pênaltis e 🧤. */
export function GameEditor({
  day,
  initial,
  title,
  saveLabel,
  busy,
  onSave,
  onCancel,
}: {
  day: LiveDay;
  initial: GameDraft;
  title: string;
  saveLabel: string;
  busy: boolean;
  onSave: (draft: GameDraft) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<GameDraft>(initial);
  const rootRef = useRef<HTMLFieldSetElement>(null);
  useEffect(() => rootRef.current?.focus(), []);

  const teamOf = teamLookup(day, draft);
  const colorOf = (id: string) => {
    const t = day.teams.find((x) => x.id === id);
    return t ? teamStyle(t).label : "?";
  };
  const { home, away } = scoreFromGoals(draft.goals, draft.homeTeamId, draft.awayTeamId, teamOf);
  const tied = home === away;
  const issues = draftIssues(draft, day);
  const authors = playersInGame(day, draft);
  const teamOptions: CustomSelectOption[] = day.teams.map((t) => {
    const style = teamStyle(t);
    return { id: t.id, label: style.label, teamColor: t.color, teamName: style.label };
  });
  const authorOptions: PlayerOption[] = authors.map((p) => {
    const team = day.teams.find((t) => t.id === p.teamId);
    return {
      id: p.playerProfileId,
      name: playerDisplayName(p.displayName),
      photoUrl: p.photoUrl ?? null,
      teamColor: team?.color ?? colorOf(p.teamId),
      teamName: team?.name ?? colorOf(p.teamId),
    };
  });
  const keepers = goalkeepersForGame(day, draft);
  const set = (patch: Partial<GameDraft>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <fieldset
      ref={rootRef}
      tabIndex={-1}
      className="flex flex-col gap-4 rounded-card border border-line-control bg-card p-4 shadow-elevation-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <legend className="px-1 text-title text-fg">{title}</legend>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(["homeTeamId", "awayTeamId"] as const).map((side) => (
          <CustomSelect
            key={side}
            mode="single"
            label={side === "homeTeamId" ? "Cor 1" : "Cor 2"}
            options={teamOptions}
            value={draft[side]}
            onChange={(value) => set({ [side]: value } as Partial<GameDraft>)}
          />
        ))}
      </div>

      <KeeperSelects
        day={day}
        game={draft}
        onChange={(next) =>
          setDraft((d) => {
            // Quem saiu do gol leva junto as defesas: elas não valem para quem não jogou a partida.
            const left = [d.homeGoalkeeperId, d.awayGoalkeeperId].filter((id) => id !== next.homeGoalkeeperId && id !== next.awayGoalkeeperId);
            return { ...d, ...next, saves: Object.fromEntries(Object.entries(d.saves).filter(([id]) => !left.includes(id))) };
          })
        }
      />

      <div className="rounded-control bg-subtle p-3">
        <p className="font-display text-display-card text-fg" aria-live="polite">
          Placar: {colorOf(draft.homeTeamId)} {home} × {away} {colorOf(draft.awayTeamId)}
        </p>
        <p className="text-caption text-fg-muted">O placar sai dos gols lançados abaixo.</p>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-label uppercase text-fg-muted">Gols ({draft.goals.length})</p>
        {draft.goals.map((g, i) => {
          const selectedAuthor = authorOptions.find((o) => o.id === g.playerProfileId);
          const authorTeam = selectedAuthor?.teamColor ?? selectedAuthor?.teamName;
          return (
            <div key={g.goalId} className="flex flex-wrap items-center gap-2 rounded-control border border-line-subtle bg-subtle p-2">
              <div className="min-w-0 flex-1">
                <PlayerSelect
                  mode="single"
                  groupByTeam
                  ariaLabel={`Autor do gol ${i + 1}: ${selectedAuthor ? `${selectedAuthor.name}${authorTeam ? ` (${authorTeam})` : ""}` : "Autor…"}`}
                  placeholder="Autor…"
                  emptyLabel="Autor…"
                  options={authorOptions}
                  value={g.playerProfileId}
                  onChange={(value) => set({ goals: draft.goals.map((x, j) => (j === i ? { ...x, playerProfileId: value } : x)) })}
                />
              </div>
              <label className="flex min-h-touch items-center gap-2 text-label text-fg-secondary">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-action"
                  checked={g.ownGoal}
                  onChange={(e) => set({ goals: draft.goals.map((x, j) => (j === i ? { ...x, ownGoal: e.target.checked } : x)) })}
                />
                gol contra
              </label>
              <Button variant="ghost" aria-label={`Remover gol ${i + 1}`} onClick={() => set({ goals: draft.goals.filter((_, j) => j !== i) })}>
                Remover
              </Button>
            </div>
          );
        })}
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => set({ goals: [...draft.goals, { goalId: newGoalId(), playerProfileId: "", ownGoal: false }] })}
        >
          Adicionar gol
        </Button>
      </div>

      {tied ? (
        <fieldset className="rounded-control border border-warning/40 bg-warning-bg p-3">
          <legend className="px-1 text-label text-warning">Empate: quem ganhou nos pênaltis alternados?</legend>
          <div className="flex flex-wrap gap-2">
            {[draft.homeTeamId, draft.awayTeamId].map((id) => {
              const checked = draft.penaltyWinnerTeamId === id;
              return (
                <label
                  key={id}
                  className={`flex min-h-touch cursor-pointer items-center gap-2 rounded-full border px-3 text-body focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus ${
                    checked ? "border-action bg-selected text-fg-brand" : "border-line-control bg-subtle text-fg"
                  }`}
                >
                  <input type="radio" name="pen-editor" className="sr-only" checked={checked} onChange={() => set({ penaltyWinnerTeamId: id })} />
                  {checked ? <Icon name="check" size={16} /> : null}
                  {colorOf(id)}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      <SavesCounter
        keepers={keepers}
        saves={draft.saves}
        onChange={(update) => setDraft((d) => ({ ...d, saves: update(d.saves) }))}
        colorOf={colorOf}
        swatchOf={(teamId) => {
          const team = day.teams.find((t) => t.id === teamId);
          return team ? teamStyle(team).swatch : undefined;
        }}
        clamp={clampSaves}
      />

      {issues.length > 0 ? (
        <ul role="alert" className="flex flex-col gap-1 rounded-control bg-danger-bg p-3 text-label text-danger">
          {issues.map((m) => (
            <li key={m}>! {m}</li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || issues.length > 0} onClick={() => onSave(draft)}>
          {saveLabel}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </fieldset>
  );
}
