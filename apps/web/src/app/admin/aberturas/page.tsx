"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { focusRing, inputClass } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import {
  Button,
  Card,
  ConfirmDialog,
  Overline,
  Select,
  SkeletonCard,
  TimeField,
  ToggleBadge,
  useToast,
} from "@/components/ui";
import { api, type MatchDetail, type RegistrationSchedule, type RegistrationScheduleInput } from "@/lib/api";
import { openingText } from "@/lib/openings";
import { useSession } from "@/lib/useSession";

const DAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const DEFAULT_PLAYER_LIMIT = 14;

/** Número da API com piso para o contador nunca sumir: ausente ou inválido vira o padrão do grupo. */
function numberOr(value: unknown, fallback = DEFAULT_PLAYER_LIMIT): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Valor da multa no formato do campo ("15,00"); ausente vira campo vazio — nunca "undefined"/"null". */
function fineAmountText(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  const n = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  if (!Number.isFinite(n)) return "";
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Lê o valor do campo no formato pt-BR ("1.250,50" ou "1250,50") sem perder centavos.
 * Campo vazio continua salvando zero; texto que não é número (ou é negativo) devolve `null` para bloquear o salvar.
 */
function parseFineAmount(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  // Aceita "1250,50", "1.250,50" (milhar em grupos de 3, começando sem zero à esquerda) e "15.50"
  // (ponto decimal sem vírgula); sinal negativo e o resto são inválidos.
  let normalized: string;
  if (/^\d+\.\d{1,2}$/.test(trimmed)) normalized = trimmed;
  else if (/^([1-9]\d{0,2}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(trimmed)) normalized = trimmed.replace(/\./g, "").replace(",", ".");
  else return null;
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function DayTime({
  id,
  label,
  day,
  time,
  onDay,
  onTime,
}: {
  id: string;
  label: string;
  day: number;
  time: string;
  onDay: (d: number) => void;
  onTime: (t: string) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-label text-fg-secondary">{label}</legend>
      <div className="grid grid-cols-2 gap-3">
        <Select
          id={`${id}-dia`}
          label="Dia da semana"
          aria-label={`${label}: dia da semana`}
          value={numberOr(day, 0)}
          onChange={(e) => onDay(Number(e.target.value))}
        >
          {DAYS.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </Select>
        <TimeField
          id={`${id}-hora`}
          label="Horário"
          aria-label={`${label}: horário`}
          value={time ?? ""}
          onChange={(e) => onTime(e.target.value)}
        />
      </div>
    </fieldset>
  );
}

/** registration-openings (tela nova "Aberturas da lista"): subpágina com ações fixas no rodapé. */
export default function AberturasPage() {
  const { group, user, loading, isAdmin } = useSession();
  const groupId = group?.id;
  const toast = useToast();
  const [form, setForm] = useState<RegistrationScheduleInput | null>(null);
  const [saved, setSaved] = useState<RegistrationSchedule | null>(null);
  const [upcoming, setUpcoming] = useState<MatchDetail | null>(null);
  const [fineAmount, setFineAmount] = useState("");
  const [fineError, setFineError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [bump, setBump] = useState(0);

  const load = useCallback(async () => {
    if (!groupId) return;
    try {
      const s = await api.registrationSchedule(groupId);
      setSaved(s);
      setFineAmount(fineAmountText(s.cancellationFineAmount));
      setForm({
        enabled: s.enabled,
        matchDay: numberOr(s.matchDay, 0),
        matchTime: s.matchTime ?? "",
        location: s.location ?? "",
        title: s.title ?? null,
        playerLimit: Math.max(2, numberOr(s.playerLimit)),
        monthlyOpenDay: numberOr(s.monthlyOpenDay, 0),
        monthlyOpenTime: s.monthlyOpenTime ?? "",
        casualOpenDay: numberOr(s.casualOpenDay, 0),
        casualOpenTime: s.casualOpenTime ?? "",
        autoPromoteWaitlist: s.autoPromoteWaitlist,
        cancellationFineEnabled: s.cancellationFineEnabled,
        cancellationFineDeadline: s.cancellationFineDeadline ?? "",
        cancellationFineAmount: numberOr(s.cancellationFineAmount, 0),
      });
      api.upcomingMatch(groupId).then(setUpcoming, () => setUpcoming(null));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar a configuração.");
    }
  }, [groupId]);

  useEffect(() => {
    load();
  }, [load]);

  const set = <K extends keyof RegistrationScheduleInput>(k: K, v: RegistrationScheduleInput[K]) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  async function save() {
    if (!group || !form) return;
    const fineAmountValue = parseFineAmount(fineAmount);
    if (fineAmountValue === null) {
      setFineError("Informe um valor de multa válido, como 15,00.");
      return;
    }
    setFineError(null);
    setSaving(true);
    setError(null);
    try {
      const s = await api.saveRegistrationSchedule(group.id, { ...form, cancellationFineAmount: fineAmountValue });
      setSaved(s);
      setFineAmount(fineAmountText(s.cancellationFineAmount));
      toast.show("Configuração salva.", "success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  async function openNow() {
    if (!upcoming) return;
    setSaving(true);
    try {
      const d = await api.openNow(upcoming.match.id, { reason: "Abrir agora pela tela de aberturas", expectedVersion: upcoming.version });
      setUpcoming(d);
      setConfirmOpen(false);
      toast.show("Lista aberta agora.", "success");
    } catch (e) {
      setConfirmOpen(false);
      setError(e instanceof Error ? e.message : "Não foi possível abrir agora.");
    } finally {
      setSaving(false);
    }
  }

  const shell = (children: React.ReactNode) => (
    <AppShell
      variant="subpage"
      title="Aberturas da lista"
      backHref="/partida"
      right={
        <span className="inline-flex items-center rounded-badge border border-action/40 bg-selected px-2.5 py-1 text-label text-fg-brand">
          Admin
        </span>
      }
    >
      {children}
    </AppShell>
  );

  // Mesma checagem do AdminShell: sem sessão ainda carregando, só o esqueleto; sem admin, área restrita.
  if (loading || !user) {
    return shell(<SkeletonCard lines={5} label="Carregando a configuração" />);
  }
  if (!isAdmin) {
    return shell(
      <div role="alert" className="rounded-card border border-line-subtle bg-card p-4">
        <h1 className="text-title text-fg">Área restrita</h1>
        <p className="mt-1 text-body text-fg-secondary">Só administradores do grupo acessam o painel de admin.</p>
        <Link href="/" className={`mt-md inline-flex min-h-touch items-center text-button text-fg-brand underline ${focusRing}`}>
          Voltar ao início
        </Link>
      </div>,
    );
  }

  const tz = saved?.groupTimeZoneId ?? group?.timeZoneId ?? "America/Sao_Paulo";
  const playerLimit = form ? Math.max(2, numberOr(form.playerLimit)) : DEFAULT_PLAYER_LIMIT;

  return shell(
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col gap-4 pb-2">
      {!form ? (
        error ? (
          <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
            {error}
          </p>
        ) : (
          <SkeletonCard lines={5} label="Carregando a configuração" />
        )
      ) : (
        <>
          <Card className="fa-cascade-item flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-col gap-1">
                <h2 className="text-subtitle text-fg">Abertura automática</h2>
                <p className="text-caption text-fg-muted">Libera a lista toda semana no mesmo horário</p>
              </div>
              <ToggleBadge
                pressed={form.enabled}
                onPressedChange={(v) => set("enabled", v)}
                aria-label="Abertura automática"
                className="shrink-0"
              />
            </div>

            <DayTime
              id="mensal"
              label="Mensalistas abrem"
              day={form.monthlyOpenDay}
              time={form.monthlyOpenTime}
              onDay={(d) => set("monthlyOpenDay", d)}
              onTime={(t) => set("monthlyOpenTime", t)}
            />
            <DayTime
              id="avulso"
              label="Avulsos abrem"
              day={form.casualOpenDay}
              time={form.casualOpenTime}
              onDay={(d) => set("casualOpenDay", d)}
              onTime={(t) => set("casualOpenTime", t)}
            />
            <DayTime
              id="partida"
              label="Partida"
              day={form.matchDay}
              time={form.matchTime}
              onDay={(d) => set("matchDay", d)}
              onTime={(t) => set("matchTime", t)}
            />

            <label className="flex flex-col gap-1 text-label text-fg-secondary">
              Local
              <input value={form.location} onChange={(e) => set("location", e.target.value)} className={inputClass} />
            </label>

            <div className="flex items-center justify-between gap-2 rounded-control border border-line-subtle bg-subtle p-3">
              <div className="flex min-w-0 flex-col">
                <Overline>Próxima abertura</Overline>
                <span className="text-body-strong text-fg">{openingText(saved?.nextMonthlyOpensAt ?? null, tz)}</span>
              </div>
              <Button
                variant="secondary-compact"
                disabled={!upcoming || saving}
                onClick={() => setConfirmOpen(true)}
                className="shrink-0 whitespace-nowrap"
              >
                Abrir agora
              </Button>
            </div>
          </Card>

          <Card className="fa-cascade-item flex flex-col gap-4">
            <h2 className="text-subtitle text-fg">Vagas e cancelamento</h2>

            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 flex-col">
                <span className="text-body-strong text-fg">Limite de jogadores</span>
                <span className="text-caption text-fg-muted">Excedente entra direto na fila</span>
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  aria-label="Diminuir vagas"
                  onClick={() => {
                    set("playerLimit", Math.max(2, playerLimit - 1));
                    setBump((n) => n + 1);
                  }}
                  className={`press grid h-11 w-11 place-items-center rounded-full border border-line-control bg-subtle text-fg transition-colors duration-instant ease-standard hover:bg-raised ${focusRing}`}
                >
                  <Icon name="remove" size={20} />
                </button>
                <span
                  key={bump}
                  aria-live="polite"
                  className={`w-8 text-center font-display text-display-stat tabular-nums text-fg-brand ${bump ? "fa-pop-bump" : ""}`}
                >
                  {playerLimit}
                </span>
                <button
                  type="button"
                  aria-label="Aumentar vagas"
                  onClick={() => {
                    set("playerLimit", playerLimit + 1);
                    setBump((n) => n + 1);
                  }}
                  className={`press grid h-11 w-11 place-items-center rounded-full border border-line-control bg-subtle text-fg transition-colors duration-instant ease-standard hover:bg-raised ${focusRing}`}
                >
                  <Icon name="add" size={20} />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line-subtle/60 pt-2">
              <span className="flex min-w-0 flex-col">
                <span className="text-body-strong text-fg">Multa por cancelamento</span>
                <span className="text-caption text-fg-muted">Quem sai da lista confirmada no dia do jogo, depois do limite</span>
              </span>
              <ToggleBadge
                pressed={form.cancellationFineEnabled}
                onPressedChange={(v) => set("cancellationFineEnabled", v)}
                aria-label="Multa por cancelamento"
                className="shrink-0"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <TimeField
                label="Limite sem multa"
                value={form.cancellationFineDeadline}
                onChange={(e) => set("cancellationFineDeadline", e.target.value)}
              />
              <div className="flex flex-col gap-1">
                <label className="flex flex-col gap-1 text-label text-fg-secondary" htmlFor="multa">
                  Multa (R$)
                  <input
                    id="multa"
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={fineAmount}
                    onChange={(e) => {
                      setFineAmount(e.target.value);
                      setFineError(null);
                    }}
                    aria-invalid={fineError ? true : undefined}
                    aria-describedby={fineError ? "multa-erro" : undefined}
                    className={`${inputClass} tabular-nums`}
                  />
                </label>
                {fineError ? (
                  <p id="multa-erro" role="alert" className="text-caption text-danger">
                    {fineError}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line-subtle/60 pt-2">
              <span className="flex min-w-0 flex-col">
                <span className="text-body-strong text-fg">Promoção automática</span>
                <span className="text-caption text-fg-muted">Primeiro da fila entra ao abrir vaga</span>
              </span>
              <ToggleBadge
                pressed={form.autoPromoteWaitlist}
                onPressedChange={(v) => set("autoPromoteWaitlist", v)}
                onLabel="Ativo"
                offLabel="Inativo"
                aria-label="Promoção automática"
                className="shrink-0"
              />
            </div>
          </Card>

          {error ? (
            <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
              {error}
            </p>
          ) : null}
        </>
      )}

      <div
        data-sticky-save
        className="sticky bottom-0 z-20 -mx-page-mobile mt-auto bg-page px-page-mobile pb-[calc(env(safe-area-inset-bottom)+0.25rem)] pt-3"
      >
        <Button fullWidth icon="check" loading={saving} disabled={!form} onClick={save}>
          Salvar configuração
        </Button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Abrir a lista agora?"
        confirmLabel="Abrir agora"
        busy={saving}
        onConfirm={openNow}
        onCancel={() => setConfirmOpen(false)}
      >
        Mensalistas e avulsos conseguem entrar a partir de agora. A mudança fica registrada na auditoria.
      </ConfirmDialog>
    </div>,
  );
}
