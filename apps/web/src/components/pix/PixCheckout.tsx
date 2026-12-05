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

  const setRoot = (el: HTMLElement | null) => {
    rootRef.current = el;
  };

  if (phase === "paid") {
    return (
      <div ref={setRoot} tabIndex={-1} role="status" aria-live="polite" className={`flex flex-col items-center gap-3 py-4 text-center ${focusRing}`}>
        {/* Celebração (480 ms): anel expande e o ícone encaixa. Fica aberto até a pessoa agir (decisão 27/11). */}
        <span className="relative grid h-20 w-20 place-items-center">
          <span aria-hidden="true" className="fa-celebrate-ring absolute inset-0 rounded-full border-4 border-success" />
          <span className="fa-celebrate grid h-16 w-16 place-items-center rounded-full bg-success-bg text-success">
            <Icon name="check_circle" filled size={40} />
          </span>
        </span>
        <StatusBadge tone="success">Pagamento confirmado</StatusBadge>
        <p className="font-display text-display-card uppercase italic text-fg">Pagamento quitado!</p>
        <p className="text-body text-fg-secondary">
          {formatMoney(charge.amount)} · {charge.description}
          {charge.approvedAt ? ` · ${new Date(charge.approvedAt).toLocaleString("pt-BR")}` : ""}
        </p>
        <p className="text-caption text-fg-muted">Recibo registrado na sua conta.</p>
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
      <div className="flex flex-wrap items-end justify-between gap-2">
        <p className="font-display text-display-score leading-none text-fg">{formatMoney(charge.amount)}</p>
        {phase === "pending" ? (
          <p
            aria-live="off"
            data-tone={tone}
            className={`flex items-center gap-1 font-mono text-code tabular-nums ${tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-fg-secondary"}`}
          >
            <Icon name="timer" size={18} />
            Expira em {formatCountdown(left)}
          </p>
        ) : (
          <StatusBadge tone={phase === "cancelled" ? "info" : "danger"}>{phase === "cancelled" ? "Cancelado" : "Expirado"}</StatusBadge>
        )}
      </div>
      <p className="text-body text-fg-muted">{charge.description}</p>
      {charge.isSimulated ? (
        <p className="flex items-center gap-2 rounded-control bg-warning-bg p-2 text-label text-warning">
          <Icon name="science" size={16} />
          Modo de teste: este Pix é simulado e não cobra dinheiro.
        </p>
      ) : null}

      {expired ? (
        <div role="alert" className="flex items-start gap-2 rounded-control bg-danger-bg p-3 text-body text-danger">
          <Icon name="error" />
          <span>
            {phase === "cancelled" ? "Este código Pix foi cancelado." : "Este código Pix expirou."} Gere um novo código para concluir o pagamento. Se você já
            pagou, toque em verificar.
          </span>
        </div>
      ) : null}

      <div className={`flex flex-col gap-3 transition-opacity duration-base ease-standard ${expired ? "opacity-40" : ""}`} aria-hidden={expired || undefined}>
        {charge.qrCodeBase64 ? (
          <div className="flex flex-col items-center gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- imagem data: gerada pela API, sem otimização remota */}
            <img
              src={`data:image/png;base64,${charge.qrCodeBase64}`}
              alt="QR Code Pix para escanear com o app do banco"
              width={200}
              height={200}
              className="h-48 w-48 rounded-control bg-fg p-2 [image-rendering:pixelated]"
            />
            <p className="text-caption text-fg-muted">QR Code Pix gerado pelo Mercado Pago</p>
          </div>
        ) : null}
        <label className="flex flex-col gap-1 text-label text-fg-secondary">
          Código Pix Copia e Cola
          <textarea
            ref={codeRef}
            readOnly
            rows={3}
            tabIndex={expired ? -1 : undefined}
            value={charge.qrCode ?? ""}
            onFocus={(e) => e.currentTarget.select()}
            className={`w-full break-all rounded-control border border-line-control bg-subtle p-2 font-mono text-code text-fg ${focusRing}`}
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
          <Button variant="secondary" fullWidth icon="sync" onClick={verify} disabled={busy || verifyLocked} loading={busy}>
            {verifyLocked ? "Verificando… aguarde alguns segundos" : "Já paguei / Verificar agora"}
          </Button>
          <p className="flex items-center justify-center gap-2 text-caption text-fg-muted">
            <StatusBadge tone="warning" dot>
              Verificando
            </StatusBadge>
            Consulta automática a cada {PIX_POLL_MS / 1000} s.
          </p>
          {charge.isSimulated ? (
            <div className="flex flex-wrap justify-center gap-2">
              {allowSimulate ? (
                <Button variant="ghost" onClick={simulate} disabled={busy}>
                  Simular aprovação (teste)
                </Button>
              ) : null}
              <Button variant="ghost" onClick={simulateExpire} disabled={busy}>
                Simular expiração
              </Button>
            </div>
          ) : null}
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
