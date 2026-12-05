// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MyMatchDayPayment, MyPayments } from "@/lib/api";
import PagamentosPage from "./page";

type Session = { group: { id: string; timeZoneId: string }; loading: boolean };

const h = vi.hoisted(() => ({
  api: { myPayments: vi.fn() },
  session: { current: null as Session | null },
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div data-testid="app-shell">{children}</div>,
}));

vi.mock("@/lib/useSession", () => ({
  useSession: () => h.session.current,
}));

vi.mock("@/lib/api", () => ({
  api: h.api,
}));

const gateway: MyPayments["gateway"] = {
  mode: "Simulator",
  isConfigured: true,
  isSimulated: true,
  webhookSecretConfigured: true,
  defaultMonthlyFee: 150,
  defaultMatchDayFee: 25,
  pixExpirationMinutes: 60,
  webhookPath: "/api/payments/webhook",
};

const fee = (overrides: Partial<MyMatchDayPayment> = {}): MyMatchDayPayment => ({
  matchFeeId: "fee-1",
  matchId: "match-1",
  matchTitle: "Pelada de Quinta",
  startsAt: "2026-11-29T15:00:00Z",
  location: "Arena Pombal",
  amount: 25,
  status: "Pending",
  paymentSource: "None",
  paidAt: null,
  activePix: null,
  dueAt: "2026-12-05T02:59:59Z",
  ...overrides,
});

function payments(matchDays: MyMatchDayPayment[]): MyPayments {
  return {
    gateway,
    isMonthlyMember: false,
    currentPeriod: { year: 2026, month: 12, label: "2026-12" },
    memberships: [],
    matchDays,
    fines: [],
  };
}

beforeEach(() => {
  h.session.current = { group: { id: "g1", timeZoneId: "America/Sao_Paulo" }, loading: false };
  h.api.myPayments.mockReset().mockResolvedValue(payments([fee()]));
});

afterEach(cleanup);

describe("Pagamentos do jogador (07)", () => {
  it("mostra o título sem destaque e os textos fixos do Stitch", async () => {
    render(<PagamentosPage />);

    const title = await screen.findByRole("heading", { level: 1 });
    expect(title.textContent).toBe("MEUS PAGAMENTOS");
    expect(title.querySelector("span")).toBeNull();
    expect(screen.getByText("PAGAMENTOS & PIX")).toBeTruthy();
    expect(screen.getByText("Mensalidade e diárias da pelada. Pague com Pix e a confirmação aparece sozinha.")).toBeTruthy();
    expect(screen.getByText("Ambiente de teste: os Pix gerados aqui são simulados.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Diárias" })).toBeTruthy();
  });

  it("diária pendente: selo no canto do cabeçalho e valor na mesma linha do vencimento", async () => {
    render(<PagamentosPage />);

    const card = (await screen.findByText("Pelada de Quinta")).closest("li")!;
    expect(card.getAttribute("data-tone")).toBe("hero");

    const badge = within(card).getByText("Pendente");
    const header = badge.parentElement!;
    expect(header.className).toContain("justify-between");
    expect(header.textContent).toContain("Pelada de Quinta");

    const amount = within(card).getByText("R$ 25,00");
    const due = within(card).getByText(/Vence .*23:59/);
    expect(amount.parentElement).toBe(due.parentElement);
    expect(within(card).getByRole("button", { name: /Pagar R\$\s25,00 com Pix/ }).getAttribute("data-variant")).toBe("primary");
  });

  it("diária paga: selo Diária paga e a origem na linha do valor", async () => {
    h.api.myPayments.mockResolvedValue(
      payments([
        fee({
          status: "Paid",
          paymentSource: "Pix",
          paidAt: "2026-11-22T15:00:00Z",
          dueAt: null,
        }),
      ]),
    );
    render(<PagamentosPage />);

    const card = (await screen.findByText("Pelada de Quinta")).closest("li")!;
    expect(card.getAttribute("data-tone")).toBe("default");
    expect(within(card).getByText("Diária paga")).toBeTruthy();

    const amount = within(card).getByText("R$ 25,00");
    const paid = within(card).getByText(/Pago via Pix em \d{2}\/\d{2}\/\d{4}/);
    expect(amount.parentElement).toBe(paid.parentElement);
    expect(within(card).queryByRole("button")).toBeNull();
  });
});
