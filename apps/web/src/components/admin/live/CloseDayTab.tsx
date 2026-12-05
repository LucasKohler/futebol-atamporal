"use client";

import { useEffect, useState } from "react";
import { asList } from "@/components/admin/collections";
import { focusRing, inputClass } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { colorResolver, DayStandings } from "@/components/live/DayBoard";
import { Button, Card, ConfirmDialog, EmptyState, Overline, ScreenTitle, StatusBadge } from "@/components/ui";
import { formatMoney } from "@/lib/adminFilters";
import { api, type LiveDay, type LivePlayer, type RoundResult } from "@/lib/api";
import { feeLaunchSummary, presenceSummary } from "@/lib/closeDay";
import { closeDayIssue } from "@/lib/live";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { useSession } from "@/lib/useSession";
import type { Mutate } from "./LiveTab";

export type CloseDayBody = Parameters<typeof api.closeLiveDay>[1];

function statLine(p: LivePlayer) {
  const parts = [`${p.goals} gol${p.goals === 1 ? "" : "s"}`, `${p.gamesWon} vitória${p.gamesWon === 1 ? "" : "s"}${p.gamesWonOnPenalties ? ` (${p.gamesWonOnPenalties} pên.)` : ""}`];
  if (p.playedGoalkeeper) parts.push(`${p.penaltySaves} defesas pên.`);
  if (p.playedGoalkeeper && p.soleGoalkeeperForTeam && p.teamGoalsConceded !== null) parts.push(`${p.teamGoalsConceded} sofridos`);
  return parts.join(" · ");
}

const PREVIEW_ROWS = 3;

/**
 * Aba 3 · Fim e melhores (18b): tabela final, conferência de presença, Melhor Jogador e Melhor Goleiro e conclusão do dia,
 * que lança as diárias dos avulsos presentes. A conclusão é celebrada (480 ms) — fora da súmula, como manda o ui-motion.
 */
export function CloseDayTab({
  day,
  round,
  busy,
  mutate,
  onClose,
}: {
  day: LiveDay;
  round: RoundResult | null;
  busy: boolean;
  mutate: Mutate;
  onClose: (body: CloseDayBody) => Promise<boolean>;
}) {
  const { group } = useSession();
  const groupId = group?.id;
  const colorOf = colorResolver(day);
  const completed = day.matchStatus === "Completed";
  const [best, setBest] = useState("");
  const [bestGk, setBestGk] = useState("");
  const [notes, setNotes] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [launched, setLaunched] = useState<number | null>(null);
  const [monthlyIds, setMonthlyIds] = useState<Set<string> | null>(null);
  const [fee, setFee] = useState<number | null>(null);

  // Vínculo e valor da diária só para o resumo; se falhar, o resumo fica sem número (a API decide no fechamento).
  useEffect(() => {
    if (!groupId) return;
    api.listPlayers(groupId).then(
      (ps) => setMonthlyIds(new Set(asList(ps).filter((x) => x.isMonthlyMember).map((x) => x.playerProfileId))),
      () => setMonthlyIds(null),
    );
    api.paymentSettings(groupId).then(
      (s) => setFee(s.defaultMatchDayFee),
      () => setFee(null),
    );
  }, [groupId]);

  const issue = closeDayIssue(day);
  const ranked = [...day.players].sort((a, b) => Number(b.present) - Number(a.present) || b.gamesWon - a.gamesWon || b.goals - a.goals || b.penaltySaves - a.penaltySaves);
  const presentPlayers = day.players.filter((p) => p.present);
  const presentKeepers = presentPlayers.filter((p) => p.playedGoalkeeper);
  const bestOk = !best || presentPlayers.some((p) => p.playerProfileId === best);
  const bestGkOk = !bestGk || presentKeepers.some((p) => p.playerProfileId === bestGk);
  const summary = feeLaunchSummary(day.players, monthlyIds, fee);
  const feeText = summary.fee !== null ? formatMoney(summary.fee) : "valor configurado";
  const localDay = day.localDate.split("-").reverse().join("/");

  function presence(patch: (p: LivePlayer) => Partial<LivePlayer>) {
    return day.players.map((p) => {
      const n = { ...p, ...patch(p) };
      return { playerProfileId: n.playerProfileId, present: n.present, playedGoalkeeper: n.playedGoalkeeper };
    });
  }
  function setPresence(id: string, patch: Partial<Pick<LivePlayer, "present" | "playedGoalkeeper">>, msg: string) {
    mutate((v) => api.updateLivePresence(day.matchId, { expectedVersion: v, presence: presence((p) => (p.playerProfileId === id ? patch : {})) }), msg);
  }

  async function conclude() {
    const ok = await onClose({
      expectedLiveVersion: day.version,
      presence: day.players.map((p) => ({ playerProfileId: p.playerProfileId, present: p.present, playedGoalkeeper: p.playedGoalkeeper })),
      bestPlayerProfileId: best || null,
      bestGoalkeeperProfileId: bestGk || null,
      notes: notes.trim() || null,
    });
    setConfirm(false);
    if (ok) setLaunched(summary.casual);
  }

  const rows = showAll || completed ? ranked : ranked.slice(0, PREVIEW_ROWS);
  return (
    <section aria-labelledby="fim-titulo" className="flex flex-col gap-5">
      <div>
        <ScreenTitle title="FECHAR RODADA" overline={localDay} />
        <h2 id="fim-titulo" className="mt-1 font-display text-display-card uppercase italic text-fg">
          Fim da pelada & <span className="text-fg-brand">melhores</span>
        </h2>
        <p className="mt-1 text-caption text-fg-muted">Vitória no tempo normal ou nos pênaltis (VP) vale 1.</p>
      </div>

      <DayStandings day={day} />

      {completed || launched !== null ? (
        <Card tone="hero" className="flex flex-col items-center gap-2 text-center" role="status" aria-live="polite">
          <span className="relative grid h-16 w-16 place-items-center">
            <span aria-hidden="true" className="fa-celebrate-ring absolute inset-0 rounded-full border-4 border-action" />
            <span className="fa-celebrate grid h-14 w-14 place-items-center rounded-full bg-selected text-fg-brand">
              <Icon name="emoji_events" size={32} />
            </span>
          </span>
          <StatusBadge tone="success">
            Rodada concluída{launched !== null && launched !== undefined ? ` · ${launched} ${launched === 1 ? "diária lançada" : "diárias lançadas"}` : ""}
          </StatusBadge>
          <p className="text-body text-fg-secondary">Melhor Jogador: {round?.bestPlayerName ? playerDisplayName(round.bestPlayerName) : best ? playerDisplayName(day.players.find((p) => p.playerProfileId === best)?.displayName) : "sem prêmio"}</p>
          <p className="text-body text-fg-secondary">
            Melhor Goleiro: {round?.bestGoalkeeperName ? playerDisplayName(round.bestGoalkeeperName) : bestGk ? playerDisplayName(day.players.find((p) => p.playerProfileId === bestGk)?.displayName) : "sem prêmio"}
          </p>
        </Card>
      ) : null}

      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-subtitle text-fg">Conferir presença</h3>
          <StatusBadge tone="info">{presenceSummary(day.players)}</StatusBadge>
        </div>
        <ul className="flex flex-col gap-2">
          {rows.map((p) => {
            const name = playerDisplayName(p.displayName);
            return (
              <li key={p.playerProfileId} className={`flex flex-wrap items-center gap-2 rounded-control bg-subtle px-3 py-2 ${p.present ? "" : "opacity-60"}`}>
                <span className="min-w-0 flex-1">
                  <span className={`block break-words text-body-strong ${p.present ? "text-fg" : "text-fg-muted line-through"}`}>
                    {name} <span className="text-caption text-fg-muted">· {colorOf(p.teamId)}</span>
                  </span>
                  <span className="block text-caption text-fg-muted">{statLine(p)}</span>
                </span>
                {!completed ? (
                  <span className="flex gap-2">
                    <button
                      type="button"
                      aria-pressed={p.present}
                      aria-label={`${name} presente`}
                      disabled={busy}
                      onClick={() => setPresence(p.playerProfileId, { present: !p.present }, `${name}: ${!p.present ? "presente" : "ausente"}.`)}
                      className={`press min-h-touch rounded-full border px-3 text-label ${p.present ? "border-success bg-success-bg text-success" : "border-line-control text-fg-muted"} ${focusRing}`}
                    >
                      Veio
                    </button>
                    <button
                      type="button"
                      aria-pressed={p.playedGoalkeeper}
                      aria-label={`${name} atuou no gol`}
                      disabled={busy || !p.present}
                      onClick={() => setPresence(p.playerProfileId, { playedGoalkeeper: !p.playedGoalkeeper }, `${name}: ${!p.playedGoalkeeper ? "atuou no gol" : "não atuou no gol"}.`)}
                      className={`press min-h-touch rounded-full border px-3 text-label disabled:opacity-40 ${p.playedGoalkeeper ? "border-action bg-selected text-fg-brand" : "border-line-control text-fg-muted"} ${focusRing}`}
                    >
                      Gol
                    </button>
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
        {!completed && ranked.length > PREVIEW_ROWS ? (
          <Button variant="ghost" onClick={() => setShowAll((v) => !v)} className="self-center">
            {showAll ? "Mostrar menos" : `Ver todos os ${ranked.length} jogadores`}
          </Button>
        ) : null}
      </Card>

      {!completed && launched === null ? (
        <>
          <AwardChips legend="Melhor Jogador da Pelada" name="best-player" candidates={presentPlayers} value={best} onChange={setBest} colorOf={colorOf} />
          <AwardChips
            legend="Melhor Goleiro da Pelada"
            name="best-gk"
            candidates={presentKeepers}
            value={bestGk}
            onChange={setBestGk}
            colorOf={colorOf}
            empty="Ninguém marcado como goleiro: use o botão “Gol” na presença."
          />
          <label className="flex flex-col gap-1 text-label text-fg-secondary">
            Observações (opcional, só admins veem)
            <textarea className={inputClass} rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>

          <Card tone="subtle" className="flex gap-3">
            <Icon name="payments" className="mt-0.5 text-fg-brand" />
            <div>
              <Overline brand>Lançamento de diárias ao concluir</Overline>
              <p className="mt-1 text-body text-fg-secondary">
                {summary.casual !== null
                  ? `${summary.casual} ${summary.casual === 1 ? "avulso presente receberá" : "avulsos presentes receberão"} diária de ${feeText} (vencimento hoje às 23:59).`
                  : `Cada presente que não é mensalista ativo recebe a diária de ${feeText} (vencimento hoje às 23:59).`}{" "}
                Mensalistas ativos não pagam diária.
              </p>
            </div>
          </Card>

          {issue ? (
            <p role="status" className="text-body text-warning">
              {issue}
            </p>
          ) : null}
          <Button fullWidth icon="emoji_events" disabled={busy || !!issue || !bestOk || !bestGkOk} onClick={() => setConfirm(true)}>
            Concluir dia e lançar diárias
          </Button>
        </>
      ) : null}

      <ConfirmDialog open={confirm} title="Concluir a pelada?" confirmLabel="Confirmar e lançar diárias" busy={busy} onConfirm={conclude} onCancel={() => setConfirm(false)}>
        {summary.casual !== null
          ? `As diárias de ${summary.casual} ${summary.casual === 1 ? "avulso" : "avulsos"} (${feeText}) serão lançadas agora com vencimento hoje às 23:59.`
          : `As diárias dos avulsos presentes (${feeText}) serão lançadas agora com vencimento hoje às 23:59.`}{" "}
        Depois disso, qualquer correção de presença exige motivo.
      </ConfirmDialog>
    </section>
  );
}

function AwardChips({
  legend,
  name,
  candidates,
  value,
  onChange,
  colorOf,
  empty = "Ninguém presente.",
}: {
  legend: string;
  name: string;
  candidates: LivePlayer[];
  value: string;
  onChange: (v: string) => void;
  colorOf: (id: string) => string;
  empty?: string;
}) {
  const options = [{ id: "", label: "Sem prêmio", sub: "" }, ...candidates.map((p) => ({ id: p.playerProfileId, label: playerDisplayName(p.displayName), sub: `${colorOf(p.teamId)} (${statLine(p)})` }))];
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-subtitle text-fg">{legend}</legend>
      {candidates.length === 0 ? <EmptyState icon="sports_handball" title={empty} /> : null}
      <div className="flex flex-col gap-2">
        {options.map((o) => {
          const checked = value === o.id;
          return (
            <label
              key={o.id || "none"}
              className={`press flex min-h-touch cursor-pointer items-center gap-3 rounded-card border px-4 py-2 transition-colors duration-fast ease-standard has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${
                checked ? "border-action bg-selected" : "border-line-subtle bg-card"
              }`}
            >
              <input type="radio" className="sr-only" name={name} checked={checked} onChange={() => onChange(o.id)} />
              <Icon name={checked ? "check_circle" : "star"} filled={checked} className={checked ? "text-fg-brand" : "text-fg-muted"} />
              <span className="min-w-0">
                <span className="block break-words text-body-strong text-fg">{o.label}</span>
                {o.sub ? <span className="block text-caption text-fg-muted">{o.sub}</span> : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
