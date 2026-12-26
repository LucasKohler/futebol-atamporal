"use client";

import { useState } from "react";
import { RowMenu } from "@/components/admin/RowMenu";
import { inputClass } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { colorResolver } from "@/components/live/DayBoard";
import {
  Button,
  Card,
  ConfirmDialog,
  Overline,
  Select,
  StatusBadge,
  StickyTable,
  TeamDot,
  type Column,
} from "@/components/ui";
import { api, type LiveDay, type LiveGame, type LiveStanding, type RoundResult } from "@/lib/api";
import {
  buildCorrectionSheet,
  defaultMatchup,
  draftFromGame,
  finishedGames,
  gameKeepersText,
  gameResultText,
  penaltyWinnerFor,
  savesToInput,
  scoreFromGoals,
  sortedStandings,
  teamLookup,
  type GameDraft,
} from "@/lib/live";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { GameEditor } from "./GameEditor";
import type { Mutate } from "./LiveTab";

function scorersText(game: LiveGame) {
  if (game.goals.length === 0) return "—";
  return game.goals.map((g) => `${playerDisplayName(g.displayName)}${g.ownGoal ? " (contra)" : ""}`).join(", ");
}

function scoreText(game: LiveGame, colorOf: (teamId: string) => string) {
  return gameResultText(game, colorOf).replace(" x ", " × ");
}

/**
 * Aba 2 · Checagem do dia inteiro: classificação das cores, lista das partidas e edição manual.
 * Dia em andamento: cada edição grava na hora (PUT/DELETE /live). Dia concluído: as edições viram uma correção
 * auditada (nova revisão com motivo), enviada de uma vez.
 */
export function DayCheckTab({
  day,
  round,
  busy,
  mutate,
  onCorrect,
  onGoToClose,
}: {
  day: LiveDay;
  round: RoundResult | null;
  busy: boolean;
  mutate: Mutate;
  onCorrect: (sheet: ReturnType<typeof buildCorrectionSheet>) => Promise<boolean>;
  /** Leva à aba "Fim & melhores". Sem callback, ativa a aba do trilho atual. */
  onGoToClose?: () => void;
}) {
  const colorOf = colorResolver(day);
  const completed = day.matchStatus === "Completed";
  const [editing, setEditing] = useState<string | null>(null);
  const [insertAt, setInsertAt] = useState<number>(finishedGames(day).length + 1);
  const [edits, setEdits] = useState<Record<string, GameDraft | "deleted">>({});
  const [reason, setReason] = useState("");
  const [deleting, setDeleting] = useState<LiveGame | null>(null);
  const pending = Object.keys(edits).length;
  const games = [...day.games].sort((a, b) => a.order - b.order);
  const rows = sortedStandings(day);
  const dateLabel = new Date(`${day.localDate}T12:00:00`).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  async function saveLive(gameId: string, d: GameDraft) {
    const { home, away } = scoreFromGoals(d.goals, d.homeTeamId, d.awayTeamId, teamLookup(day, d));
    const ok = await mutate(
      (v) =>
        api.updateLiveGame(day.matchId, gameId, {
          homeTeamId: d.homeTeamId,
          awayTeamId: d.awayTeamId,
          status: "Finished",
          goals: d.goals,
          penaltyWinnerTeamId: penaltyWinnerFor(home, away, d.penaltyWinnerTeamId),
          penaltySaves: savesToInput(d.saves),
          homeGoalkeeperId: d.homeGoalkeeperId,
          awayGoalkeeperId: d.awayGoalkeeperId,
          expectedVersion: v,
        }),
      "Partida corrigida.",
    );
    if (ok) setEditing(null);
  }

  async function insertLive(d: GameDraft) {
    const { home, away } = scoreFromGoals(d.goals, d.homeTeamId, d.awayTeamId, teamLookup(day, d));
    const ok = await mutate(
      (v) =>
        api.startLiveGame(day.matchId, {
          homeTeamId: d.homeTeamId,
          awayTeamId: d.awayTeamId,
          insertAt,
          goals: d.goals,
          penaltyWinnerTeamId: penaltyWinnerFor(home, away, d.penaltyWinnerTeamId),
          penaltySaves: savesToInput(d.saves),
          homeGoalkeeperId: d.homeGoalkeeperId,
          awayGoalkeeperId: d.awayGoalkeeperId,
          expectedVersion: v,
        }),
      `Partida inserida na posição #${insertAt}.`,
    );
    if (ok) setEditing(null);
  }

  function undoDelete(id: string) {
    setEdits((e) => {
      const next = { ...e };
      delete next[id];
      return next;
    });
  }

  function goToClose() {
    if (onGoToClose) {
      onGoToClose();
      return;
    }
    // Enquanto a tela não injeta o callback, ativa a aba "Fim" do trilho existente.
    const tabs = document.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    [...tabs].find((tab) => tab.textContent?.trim() === "Fim")?.click();
  }

  const editingGame = day.games.find((g) => g.id === editing);
  const blankDraft = (): GameDraft => ({ ...defaultMatchup(day), goals: [], penaltyWinnerTeamId: null, saves: {} });

  const columns: Column<LiveStanding>[] = [
    {
      key: "cor",
      header: "Cor",
      cell: (s) => {
        const team = day.teams.find((t) => t.id === s.teamId);
        return (
          <span className="flex flex-wrap items-center gap-1.5">
            {team ? <TeamDot team={team} /> : colorOf(s.teamId)}
            {s.isDayLeader && s.played > 0 ? (
              <Icon name="emoji_events" size={16} label="líder do dia" className="text-podium-gold" />
            ) : null}
          </span>
        );
      },
    },
    { key: "j", header: "J", numeric: true, cell: (s) => <span className="font-display">{s.played}</span> },
    { key: "v", header: "V", numeric: true, cell: (s) => <span className="font-display">{s.wins}</span> },
    { key: "vp", header: "VP", numeric: true, cell: (s) => <span className="font-display">{s.winsPenalties}</span> },
    { key: "d", header: "D", numeric: true, cell: (s) => <span className="font-display">{s.losses}</span> },
    { key: "sg", header: "SG", numeric: true, cell: (s) => <span className="font-display">{s.goalsFor - s.goalsAgainst}</span> },
    { key: "g", header: "G", numeric: true, cell: (s) => <span className="font-display text-fg-brand">{s.goalsFor}</span> },
  ];

  return (
    <section className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-display-card uppercase italic text-fg">DIA {dateLabel}</h2>
          <StatusBadge tone={completed ? "success" : "warning"}>{completed ? "Dia concluído" : "Dia em andamento"}</StatusBadge>
        </div>
        <StickyTable caption="Tabela do dia" columns={columns} rows={rows} rowKey={(s) => s.teamId} />
      </Card>

      {completed ? (
        <p className="rounded-card border border-warning/40 bg-warning-bg p-4 text-body text-warning">
          Dia concluído: as edições abaixo ficam pendentes e viram uma nova revisão quando você salvar a correção com motivo. A revisão anterior fica guardada.
        </p>
      ) : null}

      {editing === "new" ? (
        <div className="flex flex-col gap-3">
          <div className="sm:max-w-xs">
            <Select label="Posição da partida esquecida" value={insertAt} onChange={(e) => setInsertAt(Number(e.target.value))}>
              {Array.from({ length: finishedGames(day).length + 1 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  #{n}
                </option>
              ))}
            </Select>
          </div>
          <GameEditor
            day={day}
            initial={blankDraft()}
            title="Nova partida (já jogada)"
            saveLabel="Inserir partida"
            busy={busy}
            onSave={insertLive}
            onCancel={() => setEditing(null)}
          />
        </div>
      ) : editingGame ? (
        <GameEditor
          key={editingGame.id}
          day={day}
          initial={edits[editingGame.id] && edits[editingGame.id] !== "deleted" ? (edits[editingGame.id] as GameDraft) : draftFromGame(editingGame)}
          title={`Editar Partida #${editingGame.order}`}
          saveLabel={completed ? "Guardar na correção" : "Salvar partida"}
          busy={busy}
          onSave={(d) => {
            if (completed) {
              setEdits((e) => ({ ...e, [editingGame.id]: d }));
              setEditing(null);
            } else saveLive(editingGame.id, d);
          }}
          onCancel={() => setEditing(null)}
        />
      ) : null}

      <div className="flex flex-col gap-3">
        {games.map((g) => {
          const pendingEdit = edits[g.id];
          return (
            <Card as="article" key={g.id} aria-label={`Partida #${g.order}`} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Overline>PARTIDA #{g.order}</Overline>
                <div className="flex flex-wrap items-center gap-2">
                  {g.status !== "Finished" ? <StatusBadge tone="warning">Em andamento</StatusBadge> : null}
                  {g.status === "Finished" && pendingEdit === "deleted" ? (
                    <>
                      <StatusBadge tone="danger">Será removida</StatusBadge>
                      <Button variant="secondary" onClick={() => undoDelete(g.id)}>
                        Desfazer
                      </Button>
                    </>
                  ) : g.status === "Finished" ? (
                    <>
                      {pendingEdit ? <StatusBadge tone="info">Alterada</StatusBadge> : null}
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() => setEditing(g.id)}
                        aria-label={`Editar partida ${g.order}: ${colorOf(g.homeTeamId)} x ${colorOf(g.awayTeamId)}`}
                      >
                        Editar
                      </Button>
                      {/* Ação destrutiva fora da vista: menu "⋯" com confirmação em diálogo. */}
                      <RowMenu label={`Mais ações da partida ${g.order}`} disabled={busy}>
                        <Button variant="ghost" disabled={busy} onClick={() => setDeleting(g)}>
                          Excluir partida
                        </Button>
                      </RowMenu>
                    </>
                  ) : null}
                </div>
              </div>

              <p className="text-subtitle text-fg">{scoreText(g, colorOf)}</p>
              <p className="flex flex-wrap items-baseline gap-x-2 text-caption text-fg-secondary">
                {g.status === "Finished" && g.winnerTeamId ? <span>Vencedor: {colorOf(g.winnerTeamId)}</span> : null}
                {g.status === "Finished" && g.winnerTeamId ? <span aria-hidden="true">·</span> : null}
                <span>Gols: {scorersText(g)}</span>
              </p>
              {g.homeGoalkeeperId || g.awayGoalkeeperId ? (
                <p className="text-caption text-fg-secondary">{gameKeepersText(day, g, colorOf, playerDisplayName)}</p>
              ) : null}
            </Card>
          );
        })}
      </div>

      {editing === null ? (
        <div className="flex flex-col gap-2">
          {!completed ? (
            <Button
              variant="secondary"
              fullWidth
              disabled={busy}
              onClick={() => {
                setInsertAt(finishedGames(day).length + 1);
                setEditing("new");
              }}
            >
              + Adicionar partida esquecida
            </Button>
          ) : null}
          <Button variant="primary" fullWidth trailingIcon="arrow_forward" onClick={goToClose}>
            Ir para Fim & melhores
          </Button>
        </div>
      ) : null}

      {completed ? (
        <Card tone="subtle">
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!round) return;
              const ok = await onCorrect(buildCorrectionSheet(day, edits, round, reason));
              if (ok) {
                setEdits({});
                setReason("");
              }
            }}
          >
            <p className="text-body text-fg-secondary">
              {pending === 0 ? "Nenhuma alteração pendente." : `${pending} partida(s) com alteração pendente.`} Revisão vigente: {round?.revision ?? "—"}.
            </p>
            {!round ? (
              <p role="alert" className="rounded-card border border-warning/40 bg-warning-bg p-4 text-body text-warning">
                Súmula da rodada indisponível. Recarregue a página antes de salvar a correção.
              </p>
            ) : null}
            <label className="flex flex-col gap-1 text-label text-fg-secondary">
              Motivo da correção (obrigatório)
              <input
                className={inputClass}
                required
                minLength={5}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex.: gol da partida #3 lançado para o autor errado"
              />
            </label>
            <Button type="submit" variant="secondary" className="self-start" disabled={busy || !round || pending === 0 || reason.trim().length < 5}>
              Salvar correção (nova revisão)
            </Button>
          </form>
        </Card>
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        title={deleting ? `Excluir a partida #${deleting.order}?` : "Excluir partida?"}
        confirmLabel="Excluir"
        tone="danger"
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const game = deleting;
          if (!game) return;
          setDeleting(null);
          if (completed) setEdits((e) => ({ ...e, [game.id]: "deleted" }));
          else mutate((v) => api.deleteLiveGame(day.matchId, game.id, v), `Partida #${game.order} excluída; as seguintes foram renumeradas.`);
        }}
      >
        {completed
          ? "A partida sai da correção e as seguintes são renumeradas quando você salvar a nova revisão."
          : "A partida sai da súmula e as seguintes são renumeradas."}
      </ConfirmDialog>
    </section>
  );
}
