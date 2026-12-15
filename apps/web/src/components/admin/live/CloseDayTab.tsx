"use client";

import { useEffect, useState } from "react";
import { asList } from "@/components/admin/collections";
import { focusRing, inputClass } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { colorResolver, standingColumns } from "@/components/live/DayBoard";
import { Button, Card, ConfirmDialog, StatusBadge, StickyTable } from "@/components/ui";
import { formatMoney } from "@/lib/adminFilters";
import { api, type LiveDay, type LivePlayer, type RoundResult } from "@/lib/api";
import { feeLaunchSummary, presenceSummary } from "@/lib/closeDay";
import { closeDayIssue, sortedStandings } from "@/lib/live";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { teamStyle } from "@/lib/teams";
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
  onBackToLive,
}: {
  day: LiveDay;
  round: RoundResult | null;
  busy: boolean;
  mutate: Mutate;
  onClose: (body: CloseDayBody) => Promise<boolean>;
  /** Volta para a aba "Ao vivo" (o Stitch 18b tem "Voltar para a súmula"). */
  onBackToLive?: () => void;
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

  const swatchOf = (teamId: string) => {
    const team = day.teams.find((t) => t.id === teamId);
    return team ? teamStyle(team).swatch : "bg-raised";
  };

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
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 id="fim-titulo" className="font-display text-display-card uppercase tracking-wide text-fg">
            Fim da pelada & <span className="text-fg-brand">melhores</span>
          </h1>
          <span className="text-caption text-fg-muted">{localDay}</span>
        </div>
        <p className="mt-1 text-caption text-fg-muted">Vitória no tempo normal ou nos pênaltis (VP) vale 1.</p>
      </div>

      <Card className="flex flex-col gap-3">
        <StickyTable caption="Classificação do dia" columns={standingColumns(day)} rows={sortedStandings(day)} rowKey={(s) => s.teamId} />
      </Card>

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

      <section aria-labelledby="presenca-titulo" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 id="presenca-titulo" className="text-subtitle text-fg">Conferir presença</h2>
          <span className="text-caption text-fg-muted">{presenceSummary(day.players)}</span>
        </div>

        <div className="divide-y divide-line-subtle rounded-card border border-line-subtle bg-card">
          {rows.map((p) => {
            const name = playerDisplayName(p.displayName);
            return (
              <div key={p.playerProfileId} className={`flex items-center justify-between gap-2 px-4 py-3 ${p.present ? "" : "opacity-60"}`}>
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span aria-hidden="true" className={`inline-block h-2 w-2 shrink-0 rounded-full ${swatchOf(p.teamId)}`} />
                    <span className={`min-w-0 break-words text-body-strong ${p.present ? "text-fg" : "text-fg-muted line-through"}`}>{name}</span>
                    <span className="shrink-0 text-caption text-fg-muted">· {colorOf(p.teamId)}</span>
                  </div>
                  <p className="text-caption text-fg-muted">{statLine(p)}</p>
                </div>
                {!completed ? (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={p.present}
                      aria-label={`${name} presente`}
                      disabled={busy}
                      onClick={() => setPresence(p.playerProfileId, { present: !p.present }, `${name}: ${!p.present ? "presente" : "ausente"}.`)}
                      className={`press inline-flex min-h-9 items-center rounded-badge border px-2.5 text-caption font-label transition-colors duration-fast ease-standard ${
                        p.present ? "border-[color:var(--brand-deep)] bg-selected text-fg-brand" : "border-line-subtle bg-subtle text-fg-muted"
                      } ${focusRing}`}
                    >
                      Veio
                    </button>
                    <button
                      type="button"
                      aria-pressed={p.playedGoalkeeper}
                      aria-label={`${name} atuou no gol`}
                      disabled={busy || !p.present}
                      onClick={() => setPresence(p.playerProfileId, { playedGoalkeeper: !p.playedGoalkeeper }, `${name}: ${!p.playedGoalkeeper ? "atuou no gol" : "não atuou no gol"}.`)}
                      className={`press inline-flex min-h-9 items-center rounded-badge border px-2.5 text-caption font-label transition-colors duration-fast ease-standard disabled:cursor-not-allowed disabled:opacity-40 ${
                        p.playedGoalkeeper ? "border-[color:var(--brand-deep)] bg-selected text-fg-brand" : "border-line-subtle bg-subtle text-fg-muted"
                      } ${focusRing}`}
                    >
                      Gol
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
          {!completed && ranked.length > PREVIEW_ROWS ? (
            <button
              type="button"
              className={`min-h-11 w-full px-4 py-3 text-center text-label text-fg-secondary transition-colors duration-instant ease-standard hover:bg-raised hover:text-fg ${focusRing}`}
              onClick={() => setShowAll((v) => !v)}
            >
              {showAll ? "Mostrar menos" : `Ver todos os ${ranked.length} jogadores`}
            </button>
          ) : null}
        </div>
      </section>

      {!completed && launched === null ? (
        <>
          <Card className="flex flex-col gap-4">
            <AwardSelect
              id="best-player"
              label="Melhor Jogador da Pelada"
              candidates={presentPlayers}
              value={best}
              onChange={setBest}
              colorOf={colorOf}
            />
            <AwardSelect
              id="best-gk"
              label="Melhor Goleiro da Pelada"
              candidates={presentKeepers}
              value={bestGk}
              onChange={setBestGk}
              colorOf={colorOf}
              empty="Ninguém marcado como goleiro: use o botão “Gol” na presença."
            />
            <label className="flex flex-col gap-2 text-body-strong text-fg">
              Observações (opcional, só admins veem)
              <textarea className={inputClass} rows={2} maxLength={1000} placeholder="Ex.: jogo encerrado mais cedo por chuva..." value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
          </Card>

          <section className="flex flex-col gap-3 rounded-card border border-warning/40 bg-warning-bg p-4">
            <div className="flex items-start gap-2">
              <Icon name="payments" size={20} className="mt-0.5 shrink-0 text-warning" />
              <div>
                <p className="text-body-strong text-fg">Lançamento de diárias ao concluir</p>
                <p className="mt-1 text-caption text-fg-secondary">
                  {summary.casual !== null
                    ? `${summary.casual} ${summary.casual === 1 ? "diarista presente receberá" : "diaristas presentes receberão"} diária de ${feeText} (vencimento hoje às 23:59).`
                    : `Cada presente que não é mensalista ativo recebe a diária de ${feeText} (vencimento hoje às 23:59).`}{" "}
                  Mensalistas ativos não pagam diária.
                </p>
              </div>
            </div>

            {issue ? (
              <p role="status" className="text-body text-warning">
                {issue}
              </p>
            ) : null}

            <Button fullWidth icon="emoji_events" disabled={busy || !!issue || !bestOk || !bestGkOk} onClick={() => setConfirm(true)}>
              Concluir dia e lançar diárias
            </Button>
            {onBackToLive ? (
              <button
                type="button"
                onClick={onBackToLive}
                className={`min-h-11 w-full rounded-full px-4 py-2 text-button text-fg-secondary transition-colors duration-instant ease-standard hover:bg-raised hover:text-fg ${focusRing}`}
              >
                Voltar para a súmula
              </button>
            ) : null}
          </section>
        </>
      ) : null}

      <ConfirmDialog open={confirm} title="Concluir a pelada?" confirmLabel="Confirmar e lançar diárias" busy={busy} onConfirm={conclude} onCancel={() => setConfirm(false)}>
        {summary.casual !== null
          ? `As diárias de ${summary.casual} ${summary.casual === 1 ? "diarista" : "diaristas"} (${feeText}) serão lançadas agora com vencimento hoje às 23:59.`
          : `As diárias dos diaristas presentes (${feeText}) serão lançadas agora com vencimento hoje às 23:59.`}{" "}
        Depois disso, qualquer correção de presença exige motivo.
      </ConfirmDialog>
    </section>
  );
}

/** Melhor Jogador/Goleiro no padrão do Stitch 18b: select nativo com "Sem prêmio" e o resumo de cada candidato. */
function AwardSelect({
  id,
  label,
  candidates,
  value,
  onChange,
  colorOf,
  empty,
}: {
  id: string;
  label: string;
  candidates: LivePlayer[];
  value: string;
  onChange: (v: string) => void;
  colorOf: (id: string) => string;
  empty?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-body-strong text-fg">
        {label}
      </label>
      <select id={id} className={`${inputClass} w-full`} value={value} disabled={candidates.length === 0} onChange={(e) => onChange(e.target.value)}>
        <option value="">Sem prêmio</option>
        {candidates.map((p) => (
          <option key={p.playerProfileId} value={p.playerProfileId}>
            {`${playerDisplayName(p.displayName)} · ${colorOf(p.teamId)} (${statLine(p)})`}
          </option>
        ))}
      </select>
      {candidates.length === 0 && empty ? <p className="text-caption text-fg-muted">{empty}</p> : null}
    </div>
  );
}
