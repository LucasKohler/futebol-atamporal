"use client";

import { FormEvent, useRef, useState } from "react";
import { Button, buttonClass, Overline } from "@/components/ui";
import { accessLink, whatsAppAccessUrl } from "@/lib/accessLink";
import { api, type GroupPlayer } from "@/lib/api";
import { isPlaceholderPhone, maskPhone, tryNormalize } from "@/lib/phone";
import { inputClass } from "./ui";

/**
 * Primeiro acesso de quem ainda não entrou: corrigir o celular e entregar o link. O admin envia pelo próprio
 * WhatsApp; o app não manda mensagem. Com celular provisório não há para quem enviar.
 */
export function PlayerAccess({
  groupId,
  player,
  onPlayerSaved,
}: {
  groupId: string;
  player: GroupPlayer;
  onPlayerSaved: (updated: GroupPlayer) => void;
}) {
  const id = `celular-${player.playerProfileId}`;
  const placeholder = isPlaceholderPhone(player.phone);
  const [phone, setPhone] = useState(placeholder ? "" : maskPhone(player.phone));
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [manualLink, setManualLink] = useState<string | null>(null);
  const changed = phone.replace(/\D/g, "") !== (placeholder ? "" : player.phone);

  async function save(e: FormEvent) {
    e.preventDefault();
    const normalized = tryNormalize(phone);
    if (!normalized.ok) return setStatus({ error: true, text: normalized.error });
    setBusy(true);
    setStatus(null);
    setManualLink(null);
    try {
      onPlayerSaved(await api.setPlayerPhone(groupId, player.playerProfileId, normalized.phone));
      setStatus({ error: false, text: "Celular salvo." });
    } catch (err) {
      setStatus({ error: true, text: err instanceof Error ? err.message : "Não foi possível salvar o celular." });
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    const link = accessLink(window.location.origin, player.phone);
    try {
      await navigator.clipboard.writeText(link);
      setManualLink(null);
      setStatus({ error: false, text: "Link copiado." });
    } catch {
      setManualLink(link);
      setStatus({ error: true, text: "Não foi possível copiar. Selecione o link abaixo." });
    }
  }

  return (
    <div className="flex flex-col gap-3 border-b border-line-subtle pb-4">
      <Overline>Primeiro acesso</Overline>
      <form className="flex flex-col gap-1" onSubmit={save} noValidate aria-label={`Celular de ${player.registeredName}`}>
        <label htmlFor={id} className="text-label text-fg-secondary">
          Celular
        </label>
        <div className="flex gap-2">
          <input
            id={id}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="(11) 99999-9999"
            className={`${inputClass} min-w-0 flex-1`}
            value={phone}
            onChange={(e) => {
              setPhone(maskPhone(e.target.value));
              setStatus(null);
            }}
          />
          <Button type="submit" variant="secondary" loading={busy} disabled={!changed}>
            Salvar
          </Button>
        </div>
      </form>

      {placeholder ? (
        <p className="text-body text-fg-muted">Salve o celular verdadeiro para enviar o acesso.</p>
      ) : changed ? (
        <p className="text-body text-fg-muted">Salve o celular antes de enviar o acesso.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <a
            href={whatsAppAccessUrl(window.location.origin, player.phone, player.displayName)}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass("secondary")}
          >
            Enviar no WhatsApp
          </a>
          <Button variant="secondary" icon="content_copy" onClick={copy}>
            Copiar link
          </Button>
        </div>
      )}

      {status ? (
        <p role={status.error ? "alert" : "status"} className={`text-body ${status.error ? "text-danger" : "text-success"}`}>
          {status.text}
        </p>
      ) : null}
      {manualLink ? (
        <input
          readOnly
          aria-label="Link de acesso"
          value={manualLink}
          onFocus={(e) => e.currentTarget.select()}
          className={`${inputClass} w-full font-mono`}
        />
      ) : null}
    </div>
  );
}

/** Cria a conta de um jogador. Ele define a própria senha no primeiro acesso. */
export function AddPlayerForm({
  groupId,
  onAdded,
  onCancel,
}: {
  groupId: string;
  onAdded: (player: GroupPlayer) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<{ field: "name" | "phone" | null; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);

  function fail(field: "name" | "phone", text: string) {
    setError({ field, text });
    (field === "name" ? nameRef : phoneRef).current?.focus();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (name.trim().length < 2) return fail("name", "Informe o nome.");
    const normalized = tryNormalize(phone);
    if (!normalized.ok) return fail("phone", normalized.error);
    setBusy(true);
    setError(null);
    try {
      onAdded(await api.addPlayer(groupId, name.trim(), normalized.phone));
    } catch (err) {
      setError({ field: null, text: err instanceof Error ? err.message : "Não foi possível adicionar o jogador." });
      setBusy(false);
    }
  }

  return (
    <form
      aria-label="Adicionar jogador"
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-card border border-line-subtle bg-card p-4"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="novo-nome" className="text-label text-fg-secondary">
          Nome
        </label>
        <input
          ref={nameRef}
          id="novo-nome"
          autoComplete="off"
          maxLength={120}
          autoFocus
          aria-invalid={error?.field === "name" || undefined}
          aria-describedby={error?.field === "name" ? "novo-erro" : undefined}
          className={`${inputClass} w-full`}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="novo-celular" className="text-label text-fg-secondary">
          Celular
        </label>
        <input
          ref={phoneRef}
          id="novo-celular"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="(11) 99999-9999"
          aria-invalid={error?.field === "phone" || undefined}
          aria-describedby={error?.field === "phone" ? "novo-erro" : undefined}
          className={`${inputClass} w-full`}
          value={phone}
          onChange={(e) => {
            setPhone(maskPhone(e.target.value));
            setError(null);
          }}
        />
      </div>
      {error ? (
        <p id="novo-erro" role="alert" className="text-body text-danger">
          {error.text}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>
          Adicionar jogador
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
