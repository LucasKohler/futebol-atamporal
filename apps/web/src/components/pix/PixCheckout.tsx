"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/adminFilters";
import { api, PixCharge } from "@/lib/api";
import { canVerify, checkoutPhase, formatCountdown, PIX_POLL_MS, PIX_VERIFY_COOLDOWN_MS, remainingMs, shouldPoll, timerTone } from "@/lib/pix";

/**
 * Data/hora da aprovação no fuso do aparelho, no formato curto do app ("29/11/2026 · 14:05").
 * `approvedAt` sem offset (como o simulador devolve) é lida como horário local.
 */
function paidAtText(instant: string | null): string | null {
  if (!instant) return null;
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.toLocaleDateString("pt-BR")} · ${date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

/**
 * Checkout transparente Pix: copia e cola em destaque, QR Code, contador até expirar,
 * polling local a cada 5 s com a tela aberta e "Já paguei / Verificar" (consulta o Mercado Pago).
 * O estado vem sempre do servidor; o cliente nunca marca pago sozinho.
 */
export function PixCheckout({
  initialCharge,
  onSettled,
  onRegenerate,
  allowSimulate = false,
  autoFocus = true,
  embedded = false,
  onDone,
}: {
  /** Estado confirmado: "Voltar para Meus Pagamentos" (fecha a folha). */
  onDone?: () => void;
  /** Move o foco para o checkout ao montar (padrão). */
  autoFocus?: boolean;
  /** Quando embutido na folha modal (`Sheet`), remove a borda externa redundante. */
  embedded?: boolean;
  initialCharge: PixCharge;
  /** Chamado uma vez quando o servidor confirma o pagamento. */
  onSettled?: (charge: PixCharge) => void;
  /** Gera um novo código depois de expirar (reusa a rota de geração). */
  onRegenerate?: () => Promise<void>;
  /** Admin em modo simulador: aprova a cobrança de teste. */
  allowSimulate?: boolean;
}) {
  const [charge, setCharge] = useState(initialCharge);
  const [now, setNow] = useState(() => Date.now());
  const [visible, setVisible] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastVerifyAt, setLastVerifyAt] = useState<number | null>(null);
  const settledRef = useRef(false);
  const codeRef = useRef<HTMLTextAreaElement>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  const cooldownTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (cooldownTimer.current) window.clearTimeout(cooldownTimer.current);
    },
    [],
  );

  // Ao abrir (inclusive por teclado), o foco entra no checkout em vez de cair no body quando o gatilho some.
  useEffect(() => {
    if (autoFocus) rootRef.current?.focus();
  }, [autoFocus]);

  useEffect(() => setCharge(initialCharge), [initialCharge]);

  const phase = checkoutPhase(charge, now);

  // Quando o conteúdo troca (ex.: pendente → pago), o botão focado some: o foco segue para o novo bloco.
  useEffect(() => {
    if (document.activeElement === document.body || !document.activeElement) rootRef.current?.focus();
  }, [phase]);

  // Relógio do contador (1 s) só enquanto pendente.
  useEffect(() => {
    if (phase !== "pending") return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [phase]);

  // Pausa o polling com a aba em segundo plano.
  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState !== "hidden");
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const poll = useCallback(async () => {
    try {
      setCharge(await api.getPixCharge(charge.id));
      setError(null);
    } catch {
      setError("Sem conexão com o servidor. Tentando de novo…");
    }
  }, [charge.id]);

  useEffect(() => {
    if (!shouldPoll(phase, visible)) return;
    const t = window.setInterval(poll, PIX_POLL_MS);
    return () => window.clearInterval(t);
  }, [phase, visible, poll]);

  useEffect(() => {
    if (phase === "paid" && !settledRef.current) {
      settledRef.current = true;
      onSettled?.(charge);
    }
  }, [phase, charge, onSettled]);

  async function copy() {
    if (!charge.qrCode) return;
    try {
      await navigator.clipboard.writeText(charge.qrCode);
      setCopied("Código Pix copiado! Cole no app do seu banco, em Pix Copia e Cola.");
    } catch {
      codeRef.current?.focus();
      codeRef.current?.select();
      setCopied("Não foi possível copiar automaticamente. O código está selecionado abaixo: copie manualmente.");
    }
  }

  async function verify() {
    const t = Date.now();
    if (!canVerify(lastVerifyAt, t)) return;
    setLastVerifyAt(t);
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const result = await api.verifyPix(charge.id);
      setCharge({ ...result.charge, obligationStatus: result.obligationStatus });
      setInfo(result.message || (result.wasUpdated ? "Pagamento confirmado!" : "Ainda não recebemos a confirmação do banco."));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível verificar agora.");
    } finally {
      setBusy(false);
      setNow(Date.now());
      // Libera o botão ao fim do intervalo mesmo sem o relógio do contador (ex.: código expirado).
      if (cooldownTimer.current) window.clearTimeout(cooldownTimer.current);
      cooldownTimer.current = window.setTimeout(() => setNow(Date.now()), PIX_VERIFY_COOLDOWN_MS + 50);
    }
  }

  async function simulate() {
    setBusy(true);
    setError(null);
    try {
      const result = await api.simulateApprovePix(charge.id);
      setCharge({ ...result.charge, obligationStatus: result.obligationStatus });
      setInfo(result.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível simular.");
    } finally {
      setBusy(false);
    }
  }

  /** Modo de teste: expira a cobrança agora para exercitar o estado "Expirado" (rota só existe no simulador). */
  async function simulateExpire() {
    setBusy(true);
    setError(null);
    try {
      const result = await api.simulateExpirePix(charge.id);
      setCharge({ ...result.charge, obligationStatus: result.obligationStatus });
      setNow(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível simular a expiração.");
    } finally {
      setBusy(false);
    }
  }

  async function regenerate() {
    if (!onRegenerate) return;
    setBusy(true);
    setError(null);
    try {
      await onRegenerate();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível gerar um novo código.");
    } finally {
      setBusy(false);
    }
  }

  const verifyLocked = !canVerify(lastVerifyAt, now);
  const left = remainingMs(charge.expiresAt, now);
  const paidAt = paidAtText(charge.approvedAt);

  const setRoot = (el: HTMLElement | null) => {
    rootRef.current = el;
  };

  if (phase === "paid") {
    return (
      <div ref={setRoot} tabIndex={-1} role="status" aria-live="polite" className={`flex flex-col items-center gap-4 py-4 text-center ${focusRing}`}>
        {/* Celebração (480 ms): anel expande e o ícone encaixa. Fica aberto até a pessoa agir (decisão 27/11). */}
        <span className="relative grid h-20 w-20 place-items-center">
          <span aria-hidden="true" className="fa-celebrate-ring absolute inset-0 rounded-full border-2 border-success" />
          <span className="fa-celebrate grid h-16 w-16 place-items-center rounded-full border border-success/40 bg-success-bg text-success">
            <Icon name="check_circle" filled size={36} />
          </span>
        </span>
        <div className="flex flex-col gap-1">
          <StatusBadge tone="success" className="mx-auto">
            Pagamento confirmado
          </StatusBadge>
          <p className="mt-1 text-title text-fg">{charge.kind === "MatchDay" ? "Diária quitada!" : "Pagamento quitado!"}</p>
          <p className="text-body text-fg-secondary">
            {charge.kind === "MatchDay" ? "Recibo registrado na sua conta. Bom descanso até quinta!" : "Recibo registrado na sua conta."}
          </p>
        </div>
        <div className="flex w-full flex-col gap-1 rounded-control border border-line-subtle bg-subtle p-3 text-left">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-caption text-fg-muted">Valor pago</span>
            {/* O Intl separa "R$" do número com NBSP; aqui vira espaço comum para o texto copiável e legível. */}
            <span className="font-display text-display-stat tabular-nums text-fg-brand">
              {formatMoney(charge.amount).replace(/\u00a0/g, " ")}
            </span>
          </div>
          <p className="text-body text-fg">{charge.description}</p>
          {paidAt ? <p className="text-caption text-fg-muted">Pago em {paidAt}</p> : null}
        </div>
        {onDone ? (
          <Button variant="primary" fullWidth onClick={onDone}>
            Voltar para Meus Pagamentos
          </Button>
        ) : null}
      </div>
    );
  }

  const expired = phase !== "pending";
  const tone = timerTone(left);
  return (
    <section
      ref={setRoot}
      tabIndex={-1}
      aria-label={`Pagamento Pix: ${charge.description}`}
      data-phase={phase}
      className={embedded ? `flex flex-col gap-4 ${focusRing}` : `flex flex-col gap-4 rounded-card border border-line-subtle bg-card p-4 ${focusRing}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-display-screen leading-none tabular-nums text-fg">{formatMoney(charge.amount)}</p>
        {phase === "pending" ? (
          <p
            aria-live="off"
            data-tone={tone}
            className={`inline-flex items-center gap-1 text-label tabular-nums ${tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-fg-secondary"}`}
          >
            <Icon name="timer" size={16} />
            Expira em {formatCountdown(left)}
          </p>
        ) : (
          <StatusBadge tone={phase === "cancelled" ? "info" : "danger"}>
            {phase === "cancelled" ? "Cancelado" : "Expirado"}
          </StatusBadge>
        )}
      </div>
      <p className="text-caption text-fg-muted">{charge.description}</p>
      {charge.isSimulated ? (
        <p className="flex items-start gap-2 rounded-control border border-warning/40 bg-warning-bg p-2 text-caption text-warning">
          <Icon name="science" size={18} />
          Modo de teste: este Pix é simulado e não cobra dinheiro.
        </p>
      ) : null}

      {expired ? (
        <div role="alert" className="flex items-start gap-2 rounded-control border border-danger/30 bg-danger-bg px-3 py-2 text-caption text-danger">
          <Icon name="error" size={18} />
          <span>
            {phase === "cancelled"
              ? "Este código Pix foi cancelado. Gere um novo código para concluir o pagamento."
              : "Este código Pix expirou. Gere um novo código para concluir o pagamento."}
          </span>
        </div>
      ) : null}

      <div className={`flex flex-col gap-4 transition-opacity duration-base ease-standard ${expired ? "opacity-40" : ""}`} aria-hidden={expired || undefined}>
        {charge.qrCodeBase64 ? (
          <div className="mx-auto flex flex-col items-center gap-1 rounded-control bg-fg p-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- imagem data: gerada pela API, sem otimização remota */}
            <img
              src={`data:image/png;base64,${charge.qrCodeBase64}`}
              alt="QR Code Pix para escanear com o app do banco"
              width={200}
              height={200}
              className="h-40 w-40 [image-rendering:pixelated]"
            />
            <p className="text-caption text-fg-on-brand">QR Code Pix gerado pelo Mercado Pago</p>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-control border border-warning/40 bg-warning-bg px-3 py-2 text-caption text-warning">
            <Icon name="info" size={18} />
            <span>QR Code indisponível. Use o código Pix Copia e Cola abaixo no app do seu banco.</span>
          </div>
        )}
        <label className="flex flex-col gap-2 text-label text-fg-secondary">
          Código Pix Copia e Cola
          <textarea
            ref={codeRef}
            readOnly
            rows={3}
            tabIndex={expired ? -1 : undefined}
            value={charge.qrCode ?? ""}
            onFocus={(e) => e.currentTarget.select()}
            className={`min-h-[72px] w-full resize-none break-all rounded-control border border-line-subtle bg-subtle px-3 py-2 font-mono text-code text-fg-secondary ${focusRing}`}
          />
        </label>
      </div>

      {phase === "pending" ? (
        <>
          <Button variant="primary" fullWidth icon="content_copy" onClick={copy} disabled={!charge.qrCode}>
            Copiar código Pix
          </Button>
          <p aria-live="polite" className="min-h-5 text-label text-success">
            {copied ?? ""}
          </p>
          <div className="flex flex-col gap-2 border-t border-line-subtle/60 pt-2">
            <Button variant="secondary" fullWidth icon="sync" onClick={verify} disabled={busy || verifyLocked} loading={busy}>
              {verifyLocked ? "Verificando… aguarde alguns segundos" : "Já paguei / Verificar agora"}
            </Button>
            <div className="flex items-center justify-between gap-2">
              <p className="text-pretty text-caption text-fg-muted">Consulta automática a cada {PIX_POLL_MS / 1000} s.</p>
              {charge.isSimulated ? (
                <button
                  type="button"
                  onClick={simulateExpire}
                  disabled={busy}
                  className="shrink-0 text-caption text-danger hover:underline disabled:opacity-50"
                >
                  Simular expiração
                </button>
              ) : null}
            </div>
            {charge.isSimulated && allowSimulate ? (
              <Button variant="ghost" onClick={simulate} disabled={busy}>
                Simular aprovação (teste)
              </Button>
            ) : null}
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          {onRegenerate ? (
            <Button variant="primary" fullWidth icon="refresh" onClick={regenerate} disabled={busy}>
              Gerar novo Pix
            </Button>
          ) : null}
          <Button variant="secondary" fullWidth onClick={verify} disabled={busy || verifyLocked}>
            Já paguei / Verificar
          </Button>
        </div>
      )}

      {info ? (
        <p role="status" className="text-body text-fg-secondary">
          {info}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      ) : null}
    </section>
  );
}
