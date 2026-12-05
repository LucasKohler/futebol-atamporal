"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { focusRing, inputClass } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { Button, Card, ConfirmDialog, Overline, SkeletonCard, useToast } from "@/components/ui";
import { api, type MatchDetail, type RegistrationSchedule, type RegistrationScheduleInput } from "@/lib/api";
import { openingText } from "@/lib/openings";
import { useSession } from "@/lib/useSession";

const DAYS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];

function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0">
        <span className="block text-body-strong text-fg">{label}</span>
        <span className="block text-caption text-fg-muted">{hint}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-8 w-14 shrink-0 rounded-full border transition-colors duration-fast ease-standard ${checked ? "border-action bg-action" : "border-line-control bg-raised"} ${focusRing}`}
      >
        <span className={`absolute top-1 h-6 w-6 rounded-full transition-transform duration-fast ease-standard ${checked ? "translate-x-7 bg-page" : "translate-x-1 bg-fg-muted"}`} />
      </button>
    </div>
  );
}

function DayTime({ id, label, day, time, onDay, onTime }: { id: string; label: string; day: number; time: string; onDay: (d: number) => void; onTime: (t: string) => void }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-label text-fg-secondary">{label}</legend>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <select id={`${id}-dia`} aria-label={`${label}: dia da semana`} value={day} onChange={(e) => onDay(Number(e.target.value))} className={inputClass}>
          {DAYS.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </select>
        <input id={`${id}-hora`} aria-label={`${label}: horário`} type="time" value={time} onChange={(e) => onTime(e.target.value)} className={inputClass} />
      </div>
    </fieldset>
  );
}

/** registration-openings (tela nova "Aberturas da lista"). */
export default function AberturasPage() {
  const { group } = useSession();
  const groupId = group?.id;
  const toast = useToast();
  const [form, setForm] = useState<RegistrationScheduleInput | null>(null);
  const [saved, setSaved] = useState<RegistrationSchedule | null>(null);
  const [upcoming, setUpcoming] = useState<MatchDetail | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [bump, setBump] = useState(0);

  const load = useCallback(async () => {
    if (!groupId) return;
    try {
      const s = await api.registrationSchedule(groupId);
      setSaved(s);
      setForm({
        enabled: s.enabled,
        matchDay: s.matchDay,
        matchTime: s.matchTime,
        location: s.location,
        title: s.title,
        playerLimit: s.playerLimit,
        monthlyOpenDay: s.monthlyOpenDay,
        monthlyOpenTime: s.monthlyOpenTime,
        casualOpenDay: s.casualOpenDay,
        casualOpenTime: s.casualOpenTime,
        autoPromoteWaitlist: s.autoPromoteWaitlist,
        cancellationFineEnabled: s.cancellationFineEnabled,
        cancellationFineDeadline: s.cancellationFineDeadline,
        cancellationFineAmount: s.cancellationFineAmount,
      });
      api.upcomingMatch(groupId).then(setUpcoming, () => setUpcoming(null));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar a configuração.");
    }
  }, [groupId]);

  useEffect(() => {
    load();
  }, [load]);

  const set = <K extends keyof RegistrationScheduleInput>(k: K, v: RegistrationScheduleInput[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  async function save() {
    if (!group || !form) return;
    setSaving(true);
    setError(null);
    try {
      const s = await api.saveRegistrationSchedule(group.id, form);
      setSaved(s);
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

  const tz = saved?.groupTimeZoneId ?? group?.timeZoneId ?? "America/Sao_Paulo";
  return (
    <AdminShell moduleId="lista" title="Aberturas da lista">
      {!form ? (
        error ? (
          <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
            {error}
          </p>
        ) : (
          <SkeletonCard lines={5} label="Carregando a configuração" />
        )
      ) : (
        <div className="flex flex-col gap-5">
          <Card className="fa-cascade-item flex flex-col gap-4">
            <Switch checked={form.enabled} onChange={(v) => set("enabled", v)} label="Abertura automática" hint="Libera a lista toda semana no mesmo horário" />
            <DayTime id="mensal" label="Mensalistas abrem" day={form.monthlyOpenDay} time={form.monthlyOpenTime} onDay={(d) => set("monthlyOpenDay", d)} onTime={(t) => set("monthlyOpenTime", t)} />
            <DayTime id="avulso" label="Avulsos abrem" day={form.casualOpenDay} time={form.casualOpenTime} onDay={(d) => set("casualOpenDay", d)} onTime={(t) => set("casualOpenTime", t)} />
            <DayTime id="partida" label="Partida" day={form.matchDay} time={form.matchTime} onDay={(d) => set("matchDay", d)} onTime={(t) => set("matchTime", t)} />
            <label className="flex flex-col gap-1 text-label text-fg-secondary">
              Local
              <input value={form.location} onChange={(e) => set("location", e.target.value)} className={inputClass} />
            </label>
            <div className="flex items-center justify-between gap-3 rounded-control bg-subtle p-3">
              <div>
                <Overline>Próxima abertura</Overline>
                <p className="text-body-strong text-fg">{openingText(saved?.nextMonthlyOpensAt ?? null, tz)}</p>
              </div>
              <Button variant="secondary" disabled={!upcoming || saving} onClick={() => setConfirmOpen(true)}>
                Abrir agora
              </Button>
            </div>
          </Card>

          <Card className="fa-cascade-item flex flex-col gap-4">
            <h2 className="text-subtitle text-fg">Vagas e cancelamento</h2>
            <div className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-body-strong text-fg">Limite de jogadores</span>
                <span className="block text-caption text-fg-muted">Excedente entra direto na fila</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Diminuir vagas"
                  onClick={() => {
                    set("playerLimit", Math.max(2, form.playerLimit - 1));
                    setBump((n) => n + 1);
                  }}
                  className={`press grid h-11 w-11 place-items-center rounded-full border border-line-control text-fg ${focusRing}`}
                >
                  <Icon name="remove" />
                </button>
                <span key={bump} aria-live="polite" className={`w-10 text-center font-display text-display-stat text-fg-brand ${bump ? "fa-pop-bump" : ""}`}>
                  {form.playerLimit}
                </span>
                <button
                  type="button"
                  aria-label="Aumentar vagas"
                  onClick={() => {
                    set("playerLimit", form.playerLimit + 1);
                    setBump((n) => n + 1);
                  }}
                  className={`press grid h-11 w-11 place-items-center rounded-full border border-line-control text-fg ${focusRing}`}
                >
                  <Icon name="add" />
                </button>
              </div>
            </div>
            <Switch checked={form.cancellationFineEnabled} onChange={(v) => set("cancellationFineEnabled", v)} label="Multa por cancelamento" hint="Quem sai da lista confirmada no dia do jogo, depois do limite" />
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-label text-fg-secondary">
                Limite sem multa
                <input type="time" value={form.cancellationFineDeadline} onChange={(e) => set("cancellationFineDeadline", e.target.value)} className={inputClass} />
              </label>
              <label className="flex flex-col gap-1 text-label text-fg-secondary">
                Multa (R$)
                <input
                  inputMode="decimal"
                  value={String(form.cancellationFineAmount).replace(".", ",")}
                  onChange={(e) => set("cancellationFineAmount", Number(e.target.value.replace(",", ".")) || 0)}
                  className={inputClass}
                />
              </label>
            </div>
          </Card>

          <Card className="fa-cascade-item">
            <Switch checked={form.autoPromoteWaitlist} onChange={(v) => set("autoPromoteWaitlist", v)} label="Promoção automática" hint="Primeiro da fila entra ao abrir vaga" />
          </Card>

          {error ? (
            <p role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
              {error}
            </p>
          ) : null}

          <Button fullWidth icon="check" loading={saving} onClick={save}>
            Salvar configuração
          </Button>
        </div>
      )}
      <ConfirmDialog open={confirmOpen} title="Abrir a lista agora?" confirmLabel="Abrir agora" busy={saving} onConfirm={openNow} onCancel={() => setConfirmOpen(false)}>
        Mensalistas e avulsos conseguem entrar a partir de agora. A mudança fica registrada na auditoria.
      </ConfirmDialog>
    </AdminShell>
  );
}
