// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PixCharge } from "@/lib/api";

const api = vi.hoisted(() => ({
  getPixCharge: vi.fn(),
  verifyPix: vi.fn(),
  simulateApprovePix: vi.fn(),
  simulateExpirePix: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api }));

import { PixCheckout } from "./PixCheckout";

const base = (o: Partial<PixCharge> = {}): PixCharge =>
  ({
    id: "c1",
    amount: 25,
    kind: "MatchDay",
    description: "Pelada de quinta · Diária 29/11/2026",
    status: "Pending",
    obligationStatus: "Pending",
    expiresAt: new Date(Date.now() + 59 * 60_000).toISOString(),
    qrCode: "00020126580014br.gov.bcb.pix0136sim",
    qrCodeBase64: null,
    isSimulated: true,
    approvedAt: null,
    ...o,
  }) as PixCharge;

beforeEach(() => {
  api.getPixCharge.mockResolvedValue(base());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Folha do Pix (07d)", () => {
  it("pendente: valor, Expira em, QR, código em mono, copiar como primário e verificação automática", () => {
    render(<PixCheckout initialCharge={base({ qrCodeBase64: "aGVsbG8=" })} />);
    expect(screen.getByText("R$ 25,00")).toBeTruthy();
    expect(screen.getByText(/Expira em/)).toBeTruthy();
    expect(screen.getByAltText("QR Code Pix para escanear com o app do banco")).toBeTruthy();
    expect(screen.getByText("QR Code Pix gerado pelo Mercado Pago")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copiar código Pix" }).getAttribute("data-variant")).toBe("primary");
    expect(screen.getByRole("button", { name: /Já paguei \/ Verificar agora/ })).toBeTruthy();
    expect(screen.getByText("Consulta automática a cada 5 s.")).toBeTruthy();
    expect(screen.getByLabelText("Código Pix Copia e Cola").className).toContain("font-mono");
  });

  it("pendente sem QR gerado: nada de ícone no lugar do QR e aviso de QR indisponível, com copia e cola", () => {
    const charge = base({ qrCodeBase64: null, qrCode: "00020126580014br.gov.bcb.pix0136sim" });
    const { container } = render(<PixCheckout initialCharge={charge} />);
    // Sem imagem do QR, um ícone grande no lugar finge um código escaneável (achado da revisão).
    expect(container.querySelector('[data-icon="qr_code_2"]')).toBeNull();
    expect(screen.queryByText("QR Code Pix gerado pelo Mercado Pago")).toBeNull();
    expect(screen.getByText(/QR Code.*(indisponível|não (?:está )?disponível)/i)).toBeTruthy();
    // O copia e cola continua disponível e copiável.
    const code = screen.getByLabelText("Código Pix Copia e Cola") as HTMLTextAreaElement;
    expect(code.value).toBe(charge.qrCode);
    expect((screen.getByRole("button", { name: "Copiar código Pix" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("timer só muda de cor no fim", () => {
    const { container } = render(<PixCheckout initialCharge={base({ expiresAt: new Date(Date.now() + 30_000).toISOString() })} />);
    expect(container.querySelector("[data-tone]")?.getAttribute("data-tone")).toBe("warning");
  });

  it("modo de teste: Simular expiração leva ao estado expirado com Gerar novo Pix", async () => {
    api.simulateExpirePix.mockResolvedValue({ charge: base({ status: "Expired" }), obligationStatus: "Pending", wasUpdated: true, message: "" });
    const regenerate = vi.fn(() => Promise.resolve());
    const { container } = render(<PixCheckout initialCharge={base()} onRegenerate={regenerate} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Simular expiração" }));
    });
    expect(api.simulateExpirePix).toHaveBeenCalledWith("c1");
    expect(container.querySelector("[data-phase]")?.getAttribute("data-phase")).toBe("expired");
    // Selo de status restaurado no layout novo: "Expirado" ao lado do valor.
    expect(screen.getByText("Expirado")).toBeTruthy();
    expect(container.querySelector('[data-tone="danger"]')?.textContent).toBe("Expirado");
    expect(screen.getByText(/Este código Pix expirou/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gerar novo Pix" }).getAttribute("data-variant")).toBe("primary");
  });

  it("cancelado: selo Cancelado e renovação disponível", () => {
    const regenerate = vi.fn(() => Promise.resolve());
    const { container } = render(<PixCheckout initialCharge={base({ status: "Cancelled" })} onRegenerate={regenerate} />);
    expect(container.querySelector("[data-phase]")?.getAttribute("data-phase")).toBe("cancelled");
    expect(screen.getByText("Cancelado")).toBeTruthy();
    expect(container.querySelector('[data-tone="info"]')?.textContent).toBe("Cancelado");
    expect(screen.getByText(/Este código Pix foi cancelado/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Gerar novo Pix" }));
    expect(regenerate).toHaveBeenCalledTimes(1);
  });

  it("fora do modo de teste não mostra Simular expiração", () => {
    render(<PixCheckout initialCharge={base({ isSimulated: false })} />);
    expect(screen.queryByRole("button", { name: "Simular expiração" })).toBeNull();
  });

  it("confirmado: celebração, texto de quitado e Voltar para Meus Pagamentos", () => {
    const done = vi.fn();
    const settled = vi.fn();
    render(<PixCheckout initialCharge={base({ status: "Approved", obligationStatus: "Paid" })} onDone={done} onSettled={settled} />);
    expect(screen.getByText("Pagamento confirmado")).toBeTruthy();
    expect(screen.getByText("Diária quitada!")).toBeTruthy();
    expect(screen.getByText("Recibo registrado na sua conta. Bom descanso até quinta!")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Voltar para Meus Pagamentos" }));
    expect(done).toHaveBeenCalled();
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it("confirmado mostra valor pago, descrição e data/hora de aprovação quando a API fornece", () => {
    render(
      <PixCheckout
        initialCharge={base({
          status: "Approved",
          obligationStatus: "Paid",
          approvedAt: "2026-11-29T14:05:00",
          description: "Pelada de quinta · Diária",
        })}
      />,
    );
    const sheet = screen.getByRole("status");
    expect(sheet.textContent).toContain("R$ 25,00");
    expect(sheet.textContent).toContain("Pelada de quinta · Diária");
    expect(sheet.textContent).toMatch(/29\/11\/2026/);
    expect(sheet.textContent).toMatch(/14:05/);
  });
});
