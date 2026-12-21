"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { asList } from "@/components/admin/collections";
import { Button, CustomSelect, Skeleton, SkeletonScreen } from "@/components/ui";
import { api, ApiError, type GroupPlayer, type MatchDetail, type PlayerRole, type WaitlistAuditEvent, type WaitlistPlacement } from "@/lib/api";
import { formatRegistrationTime, windowInputValue, windowInstant } from "@/lib/registrationWindows";
import { focusRing, inputClass, primaryButton, secondaryButton, textButton } from "./ui";

export type RegistrationAction = "windows" | "move" | "status" | "enroll";
type Action = RegistrationAction;
const titles = {
  windows: "Configurar aberturas",
  move: "Reordenar fila",
  status: "Mover entre lista e fila",
  enroll: "Inscrever outro membro por exceção",
};
const eventLabels: Record<string, string> = {
  AdminEarlySelfJoin: "Autoinscrição antecipada",
  MatchRegistrationWindowsUpdated: "Aberturas alteradas",
  AdminEnrolledOutsideWindow: "Inscrição por exceção",
  WaitlistReordered: "Fila reordenada",
  RegistrationStatusAdjusted: "Situação da inscrição alterada",
};

export function RegistrationReasonDialog({ title, children, onCancel, onSubmit }: {
  title: string;
  children?: ReactNode;
  onCancel: () => void;
  onSubmit: (reason: string, data: FormData) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const reason = String(data.get("reason")).trim();
    if (reason.length < 5) {
      setError("Informe um motivo com pelo menos 5 caracteres.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSubmit(reason, data);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="m-auto max-h-[90dvh] w-[min(92vw,32rem)] overflow-auto rounded-card border border-line-subtle bg-card p-lg text-fg shadow-elevation-3 backdrop:bg-scrim"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id={titleId} className="text-title text-fg">{title}</h2>
      <form onSubmit={submit} className="mt-md flex flex-col gap-md">
        {children}
        <label className="flex flex-col gap-1 text-label text-fg-secondary">
          Motivo (5 a 300 caracteres)
          <textarea name="reason" required minLength={5} maxLength={300} rows={3} className={inputClass} />
        </label>
        {error ? <p role="alert" className="rounded-control bg-danger-bg p-2 text-body text-danger">{error}</p> : null}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={primaryButton} disabled={busy}>{busy ? "Salvando…" : "Confirmar"}</button>
          <button type="button" className={secondaryButton} onClick={onCancel} disabled={busy}>Cancelar</button>
        </div>
      </form>
    </dialog>
  );
}

function PositionInput({ label, max, required = false }: { label: string; max: number; required?: boolean }) {
  return <label className="flex flex-col gap-1 text-label text-fg-secondary">{label}
    <input className={inputClass} name="position" type="number" min={1} max={max} required={required} />
  </label>;
}

function PlayerSelect({ players, name = "player", label, onChange, searchable = false }: {
  players: Pick<GroupPlayer, "playerProfileId" | "displayName">[];
  name?: string;
  label: string;
  onChange?: (id: string) => void;
  searchable?: boolean;
}) {
  const [value, setValue] = useState("");
  return <>
    <CustomSelect
      mode="single"
      label={label}
      value={value}
      searchable={searchable}
      searchPlaceholder="Buscar jogador"
      options={players.map((player) => ({ id: player.playerProfileId, label: player.displayName }))}
      onChange={(next) => { setValue(next); onChange?.(next); }}
    />
    <input type="hidden" name={name} value={value} />
  </>;
}

/**
 * Ações administrativas da lista e da fila. No bloco completo ficam as transições de apoio e o histórico;
 * `enrollOnly` entrega só o gatilho "+ Inscrever exceção" para o cabeçalho dos confirmados.
 */
export function RegistrationControls({ detail: rawDetail, ownId, locked, onChanged, actions = ["windows", "move", "status", "enroll"], enrollOnly = false, autoEnroll, slot = "Line" }: {
  detail: MatchDetail;
  ownId?: string | null;
  locked: boolean;
  onChanged: (detail: MatchDetail) => void;
  /** Ações exibidas no bloco completo (a inscrição por exceção pode ficar no cabeçalho). */
  actions?: RegistrationAction[];
  /** Renderiza apenas o botão de inscrição por exceção e o diálogo. */
  enrollOnly?: boolean;
  /** Já abre a inscrição nesta colocação (ex.: link ?inscrever=fila). */
  autoEnroll?: WaitlistPlacement;
  /** Lista da inscrição por exceção: linha (padrão) ou goleiros (filtra aptos e envia slot Goalkeeper). */
  slot?: PlayerRole;
}) {
  const detail = { ...rawDetail, confirmed: asList(rawDetail.confirmed), waitlist: asList(rawDetail.waitlist) };
  const [draft, setDraft] = useState<{ action: Action; version: number } | null>(null);
  const action = draft?.action;
  const [selection, setSelection] = useState("");
  const [placement, setPlacement] = useState<WaitlistPlacement>("Auto");
  const [players, setPlayers] = useState<GroupPlayer[]>([]);
  const [auditOpen, setAuditOpen] = useState(false);
  const [audit, setAudit] = useState<{ events: WaitlistAuditEvent[]; offset: number } | null>(null);
  const [auditBusy, setAuditBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [playerLimit, setPlayerLimit] = useState(detail.match.playerLimit);
  const [goalkeeperLimit, setGoalkeeperLimit] = useState(detail.match.goalkeeperLimit ?? 4);
  const [limitsBusy, setLimitsBusy] = useState(false);
  const autoOpened = useRef(false);
  const { match, version, registrationWindows, groupTimeZoneId } = detail;
  const zone = groupTimeZoneId ?? "UTC";
  const isGoalkeeperSlot = slot === "Goalkeeper";
  const gkConfirmed = asList(detail.goalkeeperConfirmed);
  const gkWaitlist = asList(detail.goalkeeperWaitlist);

  const roster = [...detail.confirmed, ...detail.waitlist];
  const slotConfirmed = isGoalkeeperSlot ? gkConfirmed : detail.confirmed;
  const slotWaitlist = isGoalkeeperSlot ? gkWaitlist : detail.waitlist;
  const active = new Set([...detail.confirmed, ...detail.waitlist, ...gkConfirmed, ...gkWaitlist].map((r) => r.playerProfileId));
  const eligiblePlayers = players.filter((p) =>
    p.playerProfileId !== ownId && !active.has(p.playerProfileId) && (!isGoalkeeperSlot || p.canPlayGoalkeeper),
  );
  const selected = roster.find((p) => p.playerProfileId === selection);
  const goalkeeperLimitValue = match.goalkeeperLimit ?? 4;
  const goalkeeperConfirmedCount = Math.max(gkConfirmed.length, match.goalkeeperConfirmedCount ?? 0);
  const full = isGoalkeeperSlot ? goalkeeperConfirmedCount >= goalkeeperLimitValue : match.spotsRemaining === 0;
  const pageSize = 20;

  useEffect(() => {
    setPlayerLimit(match.playerLimit);
    setGoalkeeperLimit(match.goalkeeperLimit ?? 4);
  }, [match.id, match.playerLimit, match.goalkeeperLimit]);

  const open = useCallback(async (next: Action, initialPlacement: WaitlistPlacement = "Auto") => {
    if (version === undefined) return;
    setError("");
    setNotice("");
    setSelection("");
    setPlacement(initialPlacement);
    try {
      if (next === "enroll") setPlayers(asList(await api.listPlayers(detail.match.groupId)));
      setDraft({ action: next, version });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível carregar os membros.");
    }
  }, [detail.match.groupId, version]);

  useEffect(() => {
    if (!autoEnroll || !registrationWindows || locked || version === undefined || autoOpened.current) return;
    autoOpened.current = true;
    void open("enroll", autoEnroll);
  }, [autoEnroll, locked, open, registrationWindows, version]);

  async function loadAudit(offset: number) {
    setAuditBusy(true);
    try {
      setAudit({ events: asList(await api.waitlistAudit(match.id, pageSize, offset)), offset });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível carregar o histórico.");
    } finally {
      setAuditBusy(false);
    }
  }

  async function save(reason: string, data: FormData) {
    if (!draft) return;
    const base = { reason, expectedVersion: draft.version };
    const playerProfileId = String(data.get("player") ?? "");
    const pos = data.get("position");
    const position = pos ? Number(pos) : undefined;
    const demotePlayerProfileId = String(data.get("demote") || "") || undefined;
    try {
      let updated: MatchDetail;
      switch (action) {
        case "windows":
          updated = await api.updateRegistrationWindows(match.id, {
            ...base,
            monthlyOpensAt: windowInstant(String(data.get("monthly")), zone),
            casualOpensAt: windowInstant(String(data.get("casual")), zone),
          });
          break;
        case "move":
          updated = await api.moveWaitlist(match.id, { ...base, playerProfileId, targetPosition: Number(pos) });
          break;
        case "status":
          updated = await api.adjustRegistrationStatus(match.id, playerProfileId, {
            ...base, targetStatus: selected?.status === "Confirmed" ? "Waitlisted" : "Confirmed",
            targetWaitlistPosition: selected?.status === "Confirmed" ? position : undefined,
            promoteNext: data.has("promoteNext"), demotePlayerProfileId,
            demoteToPosition: selected?.status === "Waitlisted" ? position : undefined,
          });
          break;
        case "enroll":
          updated = await api.adminEnroll(match.id, {
            ...base,
            playerProfileId,
            placement,
            targetWaitlistPosition: position,
            demotePlayerProfileId,
            ...(isGoalkeeperSlot ? { slot: "Goalkeeper" as const } : {}),
          });
          break;
        default:
          return;
      }
      onChanged(updated);
      setDraft(null);
      setNotice("Alteração registrada no histórico.");
      if (auditOpen) await loadAudit(0);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) throw error;
      const fresh = await api.getMatch(match.id);
      onChanged(fresh);
      setDraft(null);
      setError("A lista mudou. Revise os dados atualizados e abra a ação novamente para confirmar.");
    }
  }

  async function saveLimits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (limitsBusy) return;
    setLimitsBusy(true);
    setError("");
    try {
      const summary = await api.updateMatch(match.id, {
        title: match.title ?? null,
        startsAt: match.startsAt,
        location: match.location,
        playerLimit,
        goalkeeperLimit,
        notes: match.notes ?? null,
      });
      const refreshed = await api.getMatch(match.id).catch(() => null);
      onChanged(refreshed ?? { ...detail, match: { ...match, ...summary } });
      setNotice("Limites da partida salvos.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível salvar os limites.");
    } finally {
      setLimitsBusy(false);
    }
  }

  const actionDialog = action ? (
    <RegistrationReasonDialog
      title={action === "enroll" && isGoalkeeperSlot ? "Inscrever goleiro por exceção" : titles[action]}
      onCancel={() => setDraft(null)}
      onSubmit={save}
    >
      {action === "windows" ? <>
        <p className="text-body text-fg-secondary">Horário do grupo ({zone}). Deixe os dois campos vazios para desativar as janelas.</p>
        <label className="flex flex-col gap-1 text-label text-fg-secondary">Abertura para mensalistas
          <input className={inputClass} type="datetime-local" name="monthly" step={1} defaultValue={windowInputValue(registrationWindows?.monthlyOpensAt ?? null, zone)} />
        </label>
        <label className="flex flex-col gap-1 text-label text-fg-secondary">Abertura geral
          <input className={inputClass} type="datetime-local" name="casual" step={1} defaultValue={windowInputValue(registrationWindows?.casualOpensAt ?? null, zone)} />
        </label>
      </> : null}
      {action === "move" ? <>
        <PlayerSelect players={detail.waitlist.map((player) => ({ ...player, displayName: `${player.waitlistPosition}º · ${player.displayName}` }))} label="Pessoa na fila" />
        <PositionInput label="Nova posição" max={detail.waitlist.length} required />
      </> : null}
      {action === "status" ? <>
        <PlayerSelect players={roster.map((player) => ({ ...player, displayName: `${player.displayName} · ${player.status === "Confirmed" ? "Confirmado" : "Na fila"}` }))}
          label="Inscrição" onChange={setSelection} />
        {selected?.status === "Confirmed" ? <>
          <p className="text-body text-fg-secondary">Mover para a fila de espera.</p>
          <PositionInput label="Posição na fila (vazio: fim)" max={detail.waitlist.length + 1} />
          <label className="flex items-center gap-2 text-body text-fg"><input name="promoteNext" type="checkbox" defaultChecked /> Promover a próxima pessoa da fila</label>
        </> : null}
        {selected?.status === "Waitlisted" ? <p className="text-body text-fg-secondary">Promover para a lista de confirmados.</p> : null}
        {selected?.status === "Waitlisted" && full ? <>
          <PlayerSelect players={detail.confirmed} name="demote" label="Confirmado que irá para a fila" />
          <PositionInput label="Posição da pessoa na fila (vazio: fim)" max={detail.waitlist.length} />
        </> : null}
      </> : null}
      {action === "enroll" ? <>
        {eligiblePlayers.length === 0 ? (
          <p className="text-body text-fg-secondary">
            {isGoalkeeperSlot ? "Nenhum jogador apto para o gol está disponível." : "Todos os outros membros ativos já estão inscritos."}
          </p>
        ) : null}
        <PlayerSelect players={eligiblePlayers} label="Membro do grupo" searchable={isGoalkeeperSlot} />
        <div className="flex flex-col gap-1">
          <CustomSelect
            mode="single"
            label="Colocação"
            value={placement}
            onChange={(value) => setPlacement(value as WaitlistPlacement)}
            options={[
              { id: "Auto", label: "Automática" },
              { id: "Waitlist", label: "Fila de espera" },
              { id: "Confirmed", label: "Confirmado" },
            ]}
          />
          <input type="hidden" name="placement" value={placement} />
        </div>
        {placement === "Waitlist" || (placement === "Auto" && full)
          ? <PositionInput label="Posição na fila (vazio: fim)" max={slotWaitlist.length + 1} /> : null}
        {placement === "Confirmed" && full
          ? <PlayerSelect players={slotConfirmed} name="demote" label="Confirmado que irá para a fila" /> : null}
      </> : null}
    </RegistrationReasonDialog>
  ) : null;

  const feedback = <>
    {error ? <p role="alert" className="rounded-control bg-danger-bg p-2 text-body text-danger">{error}</p> : null}
    {notice ? <p role="status" className="text-body text-fg-secondary">{notice}</p> : null}
  </>;

  if (enrollOnly) {
    if (locked || version === undefined) return null;
    if (isGoalkeeperSlot) {
      return (
        <div className="flex flex-col gap-1">
          <Button variant="secondary" fullWidth icon="person_add" onClick={() => void open("enroll")}>
            Inscrever goleiro
          </Button>
          <p className="text-caption text-fg-muted text-center text-pretty">
            Inscrição por exceção · a busca exibe apenas jogadores aptos para o gol.
          </p>
          {feedback}
          {actionDialog}
        </div>
      );
    }
    return (
      <div className="flex flex-col items-end gap-1">
        <button type="button" className={`${textButton} text-label text-fg-brand`} onClick={() => void open("enroll")}>
          + Inscrever exceção
        </button>
        {feedback}
        {actionDialog}
      </div>
    );
  }

  if (version === undefined || !registrationWindows) return null;

  return (
    <section aria-label="Administração das inscrições" className="flex flex-col gap-sm rounded-card border border-line-subtle bg-card p-4">
      <h3 className="text-title text-fg">Administração das inscrições</h3>
      {!locked ? <div className="flex flex-wrap gap-2">
        {actions.includes("windows") ? <button type="button" className={secondaryButton} onClick={() => void open("windows")}>{titles.windows}</button> : null}
        {actions.includes("move") ? <button type="button" className={secondaryButton} disabled={detail.waitlist.length < 2} onClick={() => void open("move")}>{titles.move}</button> : null}
        {actions.includes("status") ? <button type="button" className={secondaryButton} disabled={!roster.length} onClick={() => void open("status")}>{titles.status}</button> : null}
        {actions.includes("enroll") ? <button type="button" className={secondaryButton} onClick={() => void open("enroll")}>{titles.enroll}</button> : null}
      </div> : null}
      <form aria-label="Limites da partida" onSubmit={saveLimits} className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-label text-fg-secondary">Limite de jogadores
          <input className={inputClass} type="number" min={2} max={60} required disabled={locked || limitsBusy} value={playerLimit} onChange={(event) => setPlayerLimit(Number(event.target.value))} />
        </label>
        <label className="flex flex-col gap-1 text-label text-fg-secondary">Limite de goleiros
          <input className={inputClass} type="number" min={1} max={20} required disabled={locked || limitsBusy} value={goalkeeperLimit} onChange={(event) => setGoalkeeperLimit(Number(event.target.value))} />
        </label>
        <button type="submit" className={secondaryButton} disabled={locked || limitsBusy}>Salvar limites</button>
      </form>
      <button type="button" className={`${textButton} self-start`} aria-expanded={auditOpen} onClick={() => {
        setAuditOpen(!auditOpen);
        if (!auditOpen) void loadAudit(0);
      }}>{auditOpen ? "Ocultar histórico" : "Ver histórico de ajustes"}</button>
      {feedback}
      {auditOpen ? <div className="text-body text-fg-secondary" aria-busy={auditBusy}>
        {auditBusy ? (
          <SkeletonScreen label="Carregando histórico" className="flex flex-col">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col gap-2 border-b border-line-subtle py-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            ))}
          </SkeletonScreen>
        ) : null}
        {audit && audit.events.length === 0 ? <p>Nenhum ajuste registrado nesta página.</p> : null}
        {audit?.events.map((event) => <AuditLine key={event.id} event={event} zone={zone} names={[...players, ...roster]} />)}
        {audit && (audit.offset > 0 || audit.events.length === pageSize) ? <div className="mt-sm flex gap-2">
          <button type="button" className={secondaryButton} disabled={auditBusy || audit.offset === 0} onClick={() => void loadAudit(audit.offset - pageSize)}>Anterior</button>
          <button type="button" className={secondaryButton} disabled={auditBusy || audit.events.length < pageSize} onClick={() => void loadAudit(audit.offset + pageSize)}>Próxima</button>
        </div> : null}
      </div> : null}
      {actionDialog}
    </section>
  );
}

function AuditLine({ event, zone, names }: {
  event: WaitlistAuditEvent;
  zone: string;
  names: Pick<GroupPlayer, "playerProfileId" | "displayName">[];
}) {
  const name = (id: string) => names.find((player) => player.playerProfileId === id)?.displayName ?? id;
  const time = (value: string | null) => value ? formatRegistrationTime(value, zone) : "Sem janela";
  return <details className="border-b border-line-subtle py-2">
    <summary className={`cursor-pointer text-label text-fg-secondary ${focusRing}`}>{eventLabels[event.action] ?? event.action} · {formatRegistrationTime(event.createdAt, zone)}</summary>
    <p className="text-body text-fg">Motivo: {event.reason}</p>
    <p className="break-all text-body text-fg-secondary">Admin: {event.actorUserId} · versão {event.version}</p>
    {[event.before, event.after].map((state, index) => <div key={index} className="mt-2 break-words">
      <p className="text-body-strong text-fg">{index === 0 ? "Antes" : "Depois"}</p>
      <p className="text-body text-fg-secondary">Mensalistas: {time(state.monthlyRegistrationOpensAt)} · Geral: {time(state.casualRegistrationOpensAt)}</p>
      <p className="text-body text-fg-secondary">Confirmados: {asList(state.confirmed).map(name).join(", ") || "Nenhum"}</p>
      <p className="text-body text-fg-secondary">Fila: {asList(state.waitlist).map((entry) => `${entry.waitlistPosition}º ${name(entry.playerProfileId)}`).join(", ") || "Vazia"}</p>
    </div>)}
  </details>;
}
