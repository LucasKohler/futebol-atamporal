"use client";

import { useCallback, useEffect, useState } from "react";
import { asList } from "@/components/admin/collections";
import { AdminShell } from "@/components/admin/AdminShell";
import { inputClass } from "@/components/admin/ui";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Button, Card, ConfirmDialog, EmptyState, ScreenTitle, SkeletonCard, StatCard, StatusBadge } from "@/components/ui";
import {
  api,
  ApiError,
  type AdminNotificationSummary,
  type BroadcastAudience,
  type NotificationActionUrl,
  type NotificationCampaign,
  type QuickReminderKind,
} from "@/lib/api";
import {
  ACTION_URLS,
  AUDIENCE_LABEL,
  BODY_MAX,
  broadcastIssues,
  cooldownText,
  newIdempotencyKey,
  TITLE_MAX,
} from "@/lib/notifications";
import { useSession } from "@/lib/useSession";

type Preview = { recipients: number; pushDevices: number };

type QuickReminderConfig = {
  kind: QuickReminderKind;
  icon: IconName;
  title: string;
  text: string;
};

const QUICK: QuickReminderConfig[] = [
  {
    kind: "RegistrationReminder",
    icon: "edit_notifications",
    title: "Lembrete de presença",
    text: "Pede para confirmar ou desistir da lista da partida aberta.",
  },
  {
    kind: "PaymentReminder",
    icon: "payments",
    title: "Lembrete de pagamento",
    text: "Vai só para quem tem mensalidade ou diária pendente. Não mostra valores.",
  },
  {
    kind: "MatchAvailable",
    icon: "sports_soccer",
    title: "Partida disponível",
    text: "Avisa todos os membros ativos que há partida para entrar.",
  },
];

const BROADCAST_AUDIENCES: { value: BroadcastAudience; label: string }[] = [
  { value: "AllMembers", label: "Todos os membros ativos" },
  { value: "MatchConfirmed", label: "Confirmados na rodada" },
  { value: "PaymentPending", label: "Com pagamento pendente" },
];

function errorText(e: unknown): string {
  if (e instanceof ApiError && e.code === "reminder_cooldown") return cooldownText(e.retryAfterSeconds);
  if (e instanceof ApiError && e.code === "no_recipients") return "Ninguém nesse público agora. Nada foi enviado.";
  return e instanceof Error ? e.message : "Erro ao enviar.";
}

function dateTime(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function dateOnly(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function timeOnly(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

/** Cabeçalho do alcance conforme o modo do push: ao vivo, simulado (teste) ou desligado. */
function pushModeBadge(mode: string) {
  if (mode === "Live") return { tone: "success" as const, label: "Push ativo" };
  if (mode === "Simulator") return { tone: "warning" as const, label: "Push simulado (teste)" };
  return { tone: "danger" as const, label: "Push desligado: só no app" };
}

function sourceLabel(source: string): string {
  return source === "Automatic" ? "Automático" : "Manual";
}

function PreviewLine({ preview }: { preview: Preview }) {
  return (
    <p role="status" className="text-body text-fg">
      <strong className="font-semibold">{preview.recipients}</strong> pessoa(s) recebem no app;{" "}
      <strong className="font-semibold">{preview.pushDevices}</strong> aparelho(s) recebem no celular.
    </p>
  );
}

/** Central de notificações do admin: alcance, lembretes rápidos, comunicado com prévia e histórico. */
export default function AdminNotificacoesPage() {
  const { group, isAdmin } = useSession();
  const [summary, setSummary] = useState<AdminNotificationSummary | null>(null);
  const [campaigns, setCampaigns] = useState<{ items: NotificationCampaign[]; total: number } | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!group) return;
    const [s, c] = await Promise.all([api.adminNotificationSummary(group.id), api.adminCampaigns(group.id, 1, 20)]);
    const items = asList(c?.items);
    setSummary(s);
    setCampaigns({ items, total: c?.total ?? items.length });
    setPage(1);
  }, [group]);

  useEffect(() => {
    if (!group || !isAdmin) return;
    load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar."));
  }, [group, isAdmin, load]);

  async function more() {
    if (!group) return;
    const next = page + 1;
    const c = await api.adminCampaigns(group.id, next, 20);
    const items = asList(c?.items);
    setCampaigns((prev) => ({ items: [...asList(prev?.items), ...items], total: c?.total ?? items.length }));
    setPage(next);
  }

  const sent = (msg: string) => {
    setNotice(msg);
    setError(null);
    load().catch(() => undefined);
  };

  const badge = summary ? pushModeBadge(summary.pushMode) : null;

  return (
    <AdminShell moduleId="notificacoes" title="">
      <div className="flex flex-col gap-8">
        <header className="flex flex-col gap-2">
          <ScreenTitle title="NOTIFICAÇÕES" />
          <p className="max-w-2xl text-body text-fg-muted">
            Avisos chegam no sininho do app; no celular, só para quem ativou o push.
          </p>
        </header>

        {error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-danger/40 bg-danger-bg p-3 text-danger">
            <p className="flex items-center gap-2 text-body">
              <Icon name="warning" />
              {error}
            </p>
            <Button variant="ghost" onClick={() => load().catch(() => undefined)}>
              Tentar de novo
            </Button>
          </div>
        ) : null}

        {notice ? (
          <div role="status" className="flex items-start gap-2 rounded-card border border-success/40 bg-success-bg p-3 text-body text-success">
            <Icon name="check_circle" />
            <span>{notice}</span>
          </div>
        ) : null}

        {!summary ? (
          error ? null : <SkeletonCard lines={4} label="Carregando notificações" />
        ) : (
          <>
            <Card aria-labelledby="alcance-titulo" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="alcance-titulo" className="text-subtitle text-fg">
                  Alcance
                </h2>
                {badge ? <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge> : null}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <StatCard label="Membros ativos" value={summary.membersActive} />
                <StatCard
                  label="Com push ativo"
                  value={
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span>{summary.membersWithPush}</span>
                      <span className="font-sans text-caption font-normal tabular-nums text-fg-muted">
                        {summary.activeDevices} aparelho(s)
                      </span>
                    </span>
                  }
                />
                <StatCard label="Avisos em 30 dias" value={summary.sentLast30d} />
                <StatCard
                  label="Último envio"
                  value={
                    summary.lastCampaignAt ? (
                      <span className="flex flex-col">
                        <span className="tabular-nums">{dateOnly(summary.lastCampaignAt)}</span>
                        <span className="font-sans text-caption font-normal tabular-nums text-fg-muted">
                          {timeOnly(summary.lastCampaignAt)}
                        </span>
                      </span>
                    ) : (
                      "—"
                    )
                  }
                />
              </div>

              <p className="text-caption text-fg-muted">
                No iPhone, o push só chega com o app instalado na Tela de Início (iOS 16.4+).
              </p>
            </Card>

            <section aria-labelledby="rapidos-titulo" className="flex flex-col gap-5">
              <h2 id="rapidos-titulo" className="text-subtitle text-fg">
                Lembretes rápidos
              </h2>
              <div className="grid gap-5 md:grid-cols-2">
                {QUICK.map((q) => (
                  <QuickReminder key={q.kind} groupId={group!.id} {...q} onSent={sent} onError={setError} />
                ))}
              </div>
              <p className="text-caption text-fg-muted">O mesmo lembrete só pode ser repetido depois de 30 minutos.</p>
            </section>

            <Broadcast groupId={group!.id} onSent={sent} onError={setError} />

            <section aria-labelledby="historico-titulo" className="flex flex-col gap-5">
              <h2 id="historico-titulo" className="text-subtitle text-fg">
                Histórico
              </h2>
              {!campaigns || campaigns.items.length === 0 ? (
                <EmptyState icon="notifications" title="Nenhum aviso enviado ainda">
                  Os avisos enviados para o grupo aparecem aqui.
                </EmptyState>
              ) : (
                <ul className="flex flex-col gap-3">
                  {campaigns.items.map((c) => (
                    <Card as="li" key={c.id} className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="min-w-0 break-words text-body-strong text-fg">{c.title}</h3>
                        <StatusBadge tone={c.source === "Automatic" ? "info" : "brand"}>{sourceLabel(c.source)}</StatusBadge>
                      </div>
                      <p className="text-caption tabular-nums text-fg-muted">
                        {dateTime(c.createdAt)} · {c.recipientCount} no app · {c.pushDeviceCount} no celular
                      </p>
                      <p className="text-caption text-fg-muted">
                        <span className="text-fg-secondary">Público:</span> {AUDIENCE_LABEL[c.audience] ?? c.audience}
                      </p>
                    </Card>
                  ))}
                </ul>
              )}
              {campaigns && campaigns.items.length < campaigns.total ? (
                <Button variant="secondary" className="self-start" onClick={() => more().catch((e) => setError(errorText(e)))}>
                  Ver mais
                </Button>
              ) : null}
            </section>
          </>
        )}
      </div>
    </AdminShell>
  );
}

function QuickReminder({
  groupId,
  kind,
  icon,
  title,
  text,
  onSent,
  onError,
}: {
  groupId: string;
  kind: QuickReminderKind;
  icon: IconName;
  title: string;
  text: string;
  onSent: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [audience, setAudience] = useState<"NotResponded" | "AllMembers">("NotResponded");
  const [preview, setPreview] = useState<Preview | null>(null);
  // Uma chave por intenção de envio: clique duplo ou repetição de rede não cria duas campanhas.
  const [key, setKey] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | null>(null);

  async function check() {
    setBusy(true);
    setLocal(null);
    onError(null);
    try {
      setPreview(await api.adminNotificationPreview(groupId, { quick: kind, audience: kind === "RegistrationReminder" ? audience : undefined }));
      setKey(newIdempotencyKey());
    } catch (e) {
      setLocal(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!key) return;
    setBusy(true);
    setLocal(null);
    onError(null);
    try {
      const c = await api.adminQuickReminder(groupId, { kind, audience: kind === "RegistrationReminder" ? audience : undefined }, key);
      onSent(`${title}: ${c.recipientCount} pessoa(s) no app, ${c.pushDeviceCount} aparelho(s) na fila de push.`);
      setPreview(null);
      setKey(null);
    } catch (e) {
      setLocal(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="article" aria-label={title} className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Icon name={icon} className="text-fg-brand" />
        <h3 className="text-body-strong text-fg">{title}</h3>
      </div>
      <p className="text-body text-fg-muted">{text}</p>

      {kind === "RegistrationReminder" ? (
        <label className="flex flex-col gap-1 text-label text-fg-secondary">
          Para quem
          <select
            className={inputClass}
            value={audience}
            onChange={(e) => {
              setAudience(e.target.value as "NotResponded" | "AllMembers");
              setPreview(null);
              setKey(null);
            }}
          >
            <option value="NotResponded">Quem ainda não respondeu</option>
            <option value="AllMembers">Todos os membros ativos</option>
          </select>
        </label>
      ) : null}

      {preview ? (
        <div className="flex flex-col gap-2 rounded-control bg-subtle p-3">
          <PreviewLine preview={preview} />
          {preview.recipients > 0 ? (
            <Button variant="secondary" className="self-start" onClick={() => setConfirmOpen(true)} disabled={busy}>
              Enviar para {preview.recipients}
            </Button>
          ) : (
            <p className="text-body text-fg-muted">Ninguém nesse público agora.</p>
          )}
        </div>
      ) : (
        <Button variant="secondary" className="self-start" onClick={check} disabled={busy}>
          {busy ? "Calculando…" : "Ver alcance"}
        </Button>
      )}

      {local ? (
        <p role="alert" className="text-body text-danger">
          {local}
        </p>
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        title={`Enviar "${title}"?`}
        confirmLabel="Enviar agora"
        busy={busy}
        onConfirm={() => {
          setConfirmOpen(false);
          void send();
        }}
        onCancel={() => setConfirmOpen(false)}
      >
        {preview ? <PreviewLine preview={preview} /> : null}
      </ConfirmDialog>
    </Card>
  );
}

function Broadcast({
  groupId,
  onSent,
  onError,
}: {
  groupId: string;
  onSent: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [audience, setAudience] = useState<BroadcastAudience>("AllMembers");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [actionUrl, setActionUrl] = useState<NotificationActionUrl>("/partida");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | null>(null);
  const issues = broadcastIssues(title, body, actionUrl);
  const titleOver = title.length > TITLE_MAX;
  const bodyOver = body.length > BODY_MAX;

  // Qualquer mudança no texto invalida a prévia e a chave (o mesmo envio precisa do mesmo corpo).
  const changed = () => {
    setPreview(null);
    setKey(null);
  };

  async function check() {
    setBusy(true);
    setLocal(null);
    onError(null);
    try {
      setPreview(await api.adminNotificationPreview(groupId, { audience }));
      setKey(newIdempotencyKey());
    } catch (e) {
      setLocal(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!key) return;
    setBusy(true);
    setLocal(null);
    onError(null);
    try {
      const c = await api.adminBroadcast(groupId, { audience, title: title.trim(), body: body.trim(), actionUrl }, key);
      onSent(`Comunicado enviado: ${c.recipientCount} pessoa(s) no app, ${c.pushDeviceCount} aparelho(s) na fila de push.`);
      setTitle("");
      setBody("");
      changed();
    } catch (e) {
      setLocal(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card aria-label="Comunicado personalizado" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-subtitle text-fg">Comunicado personalizado</h2>
        <p className="text-caption text-fg-muted">Texto puro, sem valores em reais ou dados pessoais.</p>
      </div>

      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (issues.length === 0 && !preview) check();
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="comunicado-publico" className="text-label text-fg-secondary">
            Para quem
          </label>
          <select
            id="comunicado-publico"
            className={inputClass}
            value={audience}
            onChange={(e) => {
              setAudience(e.target.value as BroadcastAudience);
              changed();
            }}
          >
            {BROADCAST_AUDIENCES.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="comunicado-titulo" className="text-label text-fg-secondary">
              Título
            </label>
            <span
              id="comunicado-titulo-contador"
              className={titleOver ? "text-caption tabular-nums text-danger" : "text-caption tabular-nums text-fg-muted"}
            >
              {title.length} / {TITLE_MAX}
            </span>
          </div>
          <input
            id="comunicado-titulo"
            className={inputClass}
            value={title}
            maxLength={TITLE_MAX + 20}
            aria-invalid={titleOver}
            aria-describedby="comunicado-titulo-contador"
            placeholder="Ex.: Jogo confirmado mesmo com chuva"
            onChange={(e) => {
              setTitle(e.target.value);
              changed();
            }}
          />
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="comunicado-mensagem" className="text-label text-fg-secondary">
              Mensagem
            </label>
            <span
              id="comunicado-mensagem-contador"
              className={bodyOver ? "text-caption tabular-nums text-danger" : "text-caption tabular-nums text-fg-muted"}
            >
              {body.length} / {BODY_MAX}
            </span>
          </div>
          <textarea
            id="comunicado-mensagem"
            className={inputClass}
            rows={3}
            value={body}
            maxLength={BODY_MAX + 50}
            aria-invalid={bodyOver}
            aria-describedby="comunicado-mensagem-contador"
            placeholder="Escreva o aviso para a resenha…"
            onChange={(e) => {
              setBody(e.target.value);
              changed();
            }}
          />
        </div>

        <div className="flex flex-col gap-1 sm:max-w-xs">
          <label htmlFor="comunicado-destino" className="text-label text-fg-secondary">
            Ao tocar, abrir
          </label>
          <select
            id="comunicado-destino"
            className={inputClass}
            value={actionUrl}
            onChange={(e) => {
              setActionUrl(e.target.value as NotificationActionUrl);
              changed();
            }}
          >
            {ACTION_URLS.map((a) => (
              <option key={a.url} value={a.url}>
                {a.label}
              </option>
            ))}
          </select>
        </div>

        {issues.length > 0 && (title || body) ? (
          <ul className="flex flex-col gap-1 text-caption text-danger">
            {issues.map((i) => (
              <li key={i} className="flex items-start gap-1">
                <Icon name="warning" size={16} className="mt-0.5" />
                <span>{i}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {!preview ? (
          <Button type="submit" fullWidth disabled={busy || issues.length > 0} trailingIcon="arrow_forward">
            {busy ? "Calculando…" : "Pré-visualizar alcance"}
          </Button>
        ) : (
          <div className="flex flex-col gap-3 rounded-control bg-subtle p-3">
            <PreviewLine preview={preview} />
            {preview.recipients > 0 ? (
              <Button fullWidth onClick={() => setConfirmOpen(true)} disabled={busy}>
                Enviar comunicado
              </Button>
            ) : (
              <p className="text-body text-fg-muted">Ninguém nesse público agora.</p>
            )}
          </div>
        )}

        {local ? (
          <p role="alert" className="text-body text-danger">
            {local}
          </p>
        ) : null}
      </form>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirmar o envio?"
        confirmLabel="Enviar comunicado"
        busy={busy}
        onConfirm={() => {
          setConfirmOpen(false);
          void send();
        }}
        onCancel={() => setConfirmOpen(false)}
      >
        <div className="flex flex-col gap-2">
          <p>
            Público: <strong className="font-semibold text-fg">{BROADCAST_AUDIENCES.find((a) => a.value === audience)?.label}</strong>
          </p>
          {preview ? <PreviewLine preview={preview} /> : null}
        </div>
      </ConfirmDialog>
    </Card>
  );
}
