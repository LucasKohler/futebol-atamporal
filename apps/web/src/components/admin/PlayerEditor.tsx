"use client";

import { useState } from "react";
import { PasswordField } from "@/components/PasswordField";
import { Button, ConfirmDialog, Overline, StatusBadge } from "@/components/ui";
import { api, GroupPlayer, MonthlyMember, type PlayerRole } from "@/lib/api";
import { passwordProblem, registerErrorMessage } from "@/lib/password";
import { formatRating, validateRatings } from "@/lib/ratings";
import { PlayerAccess } from "./PlayerAccess";
import { focusRing, inputClass } from "./ui";

type Status = { error: boolean; text: string } | null;

function StatusLine({ status }: { status: Status }) {
  if (!status) return null;
  return (
    <p role={status.error ? "alert" : "status"} className={`text-body ${status.error ? "text-danger" : "text-success"}`}>
      {status.text}
    </p>
  );
}

/**
 * Edição de um jogador (aberta sob demanda): apelido, notas de linha/goleiro e vínculo de mensalista.
 * Rascunhos ficam locais: "Cancelar" fecha sem salvar e descarta as alterações.
 */
export function PlayerEditor({
  groupId,
  player,
  membership,
  onPlayerSaved,
  onMembershipChanged,
  onClose,
}: {
  groupId: string;
  player: GroupPlayer;
  membership: MonthlyMember | undefined;
  onPlayerSaved: (updated: GroupPlayer) => void;
  onMembershipChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const id = player.playerProfileId;
  const [nick, setNick] = useState(player.nickname ?? "");
  const [line, setLine] = useState(String(player.lineRating));
  const [canGk, setCanGk] = useState(player.canPlayGoalkeeper);
  const [gk, setGk] = useState(player.goalkeeperRating === null ? "" : String(player.goalkeeperRating));
  const [role, setRole] = useState<PlayerRole>(player.primaryRole ?? "Line");
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  const nickChanged = (nick.trim() || null) !== (player.nickname ?? null);
  const roleChanged = role !== (player.primaryRole ?? "Line");
  const ratingsChanged =
    line !== String(player.lineRating) ||
    canGk !== player.canPlayGoalkeeper ||
    gk !== (player.goalkeeperRating === null ? "" : String(player.goalkeeperRating)) ||
    roleChanged;

  async function save() {
    const ratings = validateRatings({
      lineRating: line,
      canPlayGoalkeeper: canGk,
      goalkeeperRating: gk,
      ...(roleChanged || (canGk !== player.canPlayGoalkeeper && !canGk) ? { primaryRole: role } : {}),
    });
    if (!ratings.ok) {
      setStatus({ error: true, text: ratings.error });
      return;
    }
    if (!nickChanged && !ratingsChanged) {
      setStatus({ error: false, text: "Nada para salvar." });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      let updated = player;
      if (nickChanged) updated = await api.setNickname(groupId, id, nick.trim() || null);
      if (ratingsChanged) updated = await api.setRatings(groupId, id, ratings.value);
      onPlayerSaved(updated);
      setStatus({
        error: false,
        text: `Salvo: linha ${formatRating(updated.lineRating)}, goleiro ${formatRating(updated.goalkeeperRating)}${updated.nickname ? `, apelido "${updated.nickname}"` : ""}.`,
      });
    } catch (e) {
      setStatus({ error: true, text: e instanceof Error ? e.message : "Erro ao salvar." });
    } finally {
      setBusy(false);
    }
  }

  async function membershipAction(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setStatus(null);
    try {
      await action();
      await onMembershipChanged();
      setStatus({ error: false, text: success });
    } catch (e) {
      setStatus({ error: true, text: e instanceof Error ? e.message : "Erro ao atualizar o vínculo." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {player.awaitingFirstAccess ? <PlayerAccess groupId={groupId} player={player} onPlayerSaved={onPlayerSaved} /> : null}

      <form
        aria-label={`Editar ${player.registeredName}`}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="flex flex-col gap-1 text-label text-fg-secondary" htmlFor={`apelido-${id}`}>
          Apelido fixo (opcional)
          <input
            id={`apelido-${id}`}
            className={inputClass}
            placeholder="Sem apelido: usa o nome cadastrado"
            maxLength={40}
            value={nick}
            onChange={(e) => setNick(e.target.value)}
          />
        </label>

        <fieldset className="flex flex-col gap-3 rounded-control border border-line-subtle bg-subtle p-3">
          <legend className="px-1 text-overline uppercase text-fg-muted">Notas (0 a 10)</legend>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-label text-fg-secondary" htmlFor={`linha-${id}`}>
              Linha
              <input id={`linha-${id}`} inputMode="decimal" className={`${inputClass} w-24`} value={line} onChange={(e) => setLine(e.target.value)} />
            </label>
            <label className="flex min-h-touch items-center gap-2 text-label text-fg-secondary">
              <input
                type="checkbox"
                className="h-5 w-5 accent-action"
                checked={canGk}
                onChange={(e) => {
                  setCanGk(e.target.checked);
                  if (!e.target.checked) {
                    setGk("");
                    setRole("Line");
                  }
                }}
              />
              Apto para o gol
            </label>
            <label className="flex flex-col gap-1 text-label text-fg-secondary" htmlFor={`gol-${id}`}>
              Goleiro
              <input
                id={`gol-${id}`}
                inputMode="decimal"
                placeholder="sem nota"
                disabled={!canGk}
                className={`${inputClass} w-24 disabled:opacity-50`}
                value={gk}
                onChange={(e) => setGk(e.target.value)}
              />
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-label text-fg-secondary">Função principal</span>
            <div
              role="radiogroup"
              aria-label="Função principal"
              className="grid grid-cols-2 gap-2 rounded-full border border-line-subtle bg-card p-1"
            >
              <button
                type="button"
                role="radio"
                aria-checked={role === "Line"}
                onClick={() => setRole("Line")}
                className={`press inline-flex min-h-touch items-center justify-center rounded-full px-3 text-button transition-colors duration-instant ease-standard ${focusRing} ${
                  role === "Line" ? "bg-action text-fg-on-brand shadow-glow-primary" : "bg-transparent text-fg-secondary hover:text-fg"
                }`}
              >
                Linha
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={role === "Goalkeeper"}
                onClick={() => {
                  setRole("Goalkeeper");
                  setCanGk(true);
                }}
                className={`press inline-flex min-h-touch items-center justify-center rounded-full px-3 text-button transition-colors duration-instant ease-standard ${focusRing} ${
                  role === "Goalkeeper" ? "bg-action text-fg-on-brand shadow-glow-primary" : "bg-transparent text-fg-secondary hover:text-fg"
                }`}
              >
                Goleiro
              </button>
            </div>
            <p className="text-caption text-fg-muted">Exige estar apto para o gol e permite escolher jogar na linha.</p>
          </div>
        </fieldset>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy}>
            Salvar alterações
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {nickChanged || ratingsChanged ? "Cancelar" : "Fechar"}
          </Button>
        </div>
      </form>

      <div className="flex flex-col gap-2 border-t border-line-subtle pt-4">
        <Overline>Vínculo de mensalista</Overline>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={player.isMonthlyMember ? "success" : "info"}>
            {player.isMonthlyMember ? "Mensalista" : "Avulso"}
          </StatusBadge>
          {player.isMonthlyMember && membership ? (
            <Button variant="secondary" disabled={busy} onClick={() => setConfirmDeactivate(true)}>
              Desativar mensalista
            </Button>
          ) : player.isMonthlyMember ? (
            <span className="text-body text-fg-muted">Mensalista ativo.</span>
          ) : (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                membershipAction(
                  () => (membership ? api.setMemberStatus(groupId, membership.id, "Active") : api.addMember(groupId, id)),
                  "Agora é mensalista. Confira a cobrança em Mensalidades.",
                )
              }
            >
              {membership ? "Reativar mensalista" : "Tornar mensalista"}
            </Button>
          )}
        </div>
      </div>

      {/* Quem nunca entrou ainda não tem senha para redefinir. */}
      {player.awaitingFirstAccess ? null : (
        <PasswordReset groupId={groupId} playerProfileId={id} name={player.registeredName} />
      )}

      <StatusLine status={status} />

      <ConfirmDialog
        open={confirmDeactivate}
        title="Desativar mensalista?"
        confirmLabel="Desativar"
        tone="danger"
        busy={busy}
        onCancel={() => setConfirmDeactivate(false)}
        onConfirm={() => {
          setConfirmDeactivate(false);
          if (membership) {
            void membershipAction(
              () => api.setMemberStatus(groupId, membership.id, "Inactive"),
              "Vínculo desativado. O jogador passa a usar a janela geral de inscrição.",
            );
          }
        }}
      >
        Desativar o vínculo de {player.registeredName}? O jogador passa a usar a janela geral de inscrição.
      </ConfirmDialog>
    </div>
  );
}

/**
 * Recuperação de senha pelo admin (decisão do Lucas): o admin define a nova senha e a entrega ao jogador
 * pessoalmente. A senha não é guardada nem exibida depois de salva; o campo é limpo ao concluir.
 */
function PasswordReset({ groupId, playerProfileId, name }: { groupId: string; playerProfileId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const fieldId = `nova-senha-${playerProfileId}`;
  const problem = value ? passwordProblem(value) : null;

  async function submit() {
    const p = passwordProblem(value);
    if (p) return setStatus({ error: true, text: p });
    setBusy(true);
    setStatus(null);
    try {
      await api.resetPlayerPassword(groupId, playerProfileId, value);
      setValue("");
      setOpen(false);
      setStatus({ error: false, text: `Senha de ${name} redefinida. Entregue a nova senha pessoalmente.` });
    } catch (e) {
      setStatus({ error: true, text: e instanceof Error ? registerErrorMessage(e.message, value) : "Não foi possível redefinir a senha." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-line-subtle pt-4">
      <Overline>Senha de acesso</Overline>
      {!open ? (
        <Button
          variant="secondary"
          className="self-start"
          disabled={busy}
          onClick={() => {
            setOpen(true);
            setStatus(null);
          }}
        >
          Redefinir senha
        </Button>
      ) : (
        <div className="flex flex-col gap-2">
          <PasswordField id={fieldId} label={`Nova senha para ${name}`} autoComplete="new-password" value={value} onChange={setValue} invalid={!!problem} showRules disabled={busy} />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy || !value || !!problem} onClick={() => setConfirming(true)}>
              Salvar nova senha
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setValue("");
              }}
            >
              Cancelar
            </Button>
          </div>
        </div>
      )}
      <StatusLine status={status} />

      <ConfirmDialog
        open={confirming}
        title="Trocar a senha?"
        confirmLabel="Trocar senha"
        busy={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          void submit();
        }}
      >
        A senha atual de {name} deixa de valer. A nova senha deve ser entregue pessoalmente ao jogador.
      </ConfirmDialog>
    </div>
  );
}
