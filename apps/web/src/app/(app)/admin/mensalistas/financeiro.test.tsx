// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminFine, AdminMatchFee, AdminPixOverview, GatewayStatus, MatchSummary, Payment, PixCharge, PixChargeSummary } from "@/lib/api";

const apiMock = vi.hoisted(() => ({
  paymentSettings: vi.fn(),
  listPayments: vi.fn(),
  listMembers: vi.fn(),
  ensurePeriod: vi.fn(),
  upsertPayment: vi.fn(),
  setMemberStatus: vi.fn(),
  listMatches: vi.fn(),
  matchFees: vi.fn(),
  matchFines: vi.fn(),
  waiveFine: vi.fn(),
  updateMatchFee: vi.fn(),
  pixOverview: vi.fn(),
  reconcilePix: vi.fn(),
  adminQuickReminder: vi.fn(),
  createMembershipPix: vi.fn(),
  verifyPix: vi.fn(),
  updatePaymentSettings: vi.fn(),
}));

const sessionMock = vi.hoisted(() => ({
  group: { id: "group-1", name: "Futebol Atemporal", slug: "futebol-atemporal", timeZoneId: "America/Sao_Paulo", role: "Admin" },
  user: { id: "u1", displayName: "Lucas 7", memberships: [] },
  loading: false,
  error: null,
  isAdmin: true,
  refresh: vi.fn(),
  applyUser: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/useSession", () => ({ useSession: () => sessionMock }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin/mensalistas",
}));
// A moldura real (AdminShell) entra na conta; só o AppShell é reduzido ao conteúdo.
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import MensalidadesPage from "./page";

const gateway: GatewayStatus = {
  mode: "Simulator",
  isConfigured: true,
  isSimulated: true,
  webhookSecretConfigured: true,
  defaultMonthlyFee: 150,
  defaultMatchDayFee: 25,
  pixExpirationMinutes: 60,
  webhookPath: "/api/payments/webhook",
};

function summary(partial: Partial<PixChargeSummary>): PixChargeSummary {
  return {
    id: "pix-1",
    mpPaymentId: "mp-1",
    status: "Approved",
    amount: 150,
    expiresAt: "2026-12-02T12:00:00Z",
    createdAt: "2026-12-01T12:00:00Z",
    approvedAt: "2026-12-01T12:05:00Z",
    isSimulated: true,
    ...partial,
  };
}

const payments: Payment[] = [
  {
    id: "pay-ana",
    monthlyMembershipId: "mm-ana",
    playerName: "Ana Souza",
    billingPeriodId: "bp-1",
    periodLabel: "dezembro de 2026",
    amount: 150,
    status: "Paid",
    paidAt: "2026-12-02T12:00:00Z",
    playerProfileId: "ana",
    paymentSource: "Pix",
    latestPix: summary({ id: "pix-ana", mpPaymentId: "mp-ana" }),
  },
  {
    id: "pay-bruno",
    monthlyMembershipId: "mm-bruno",
    playerName: "Bruno Lima",
    billingPeriodId: "bp-1",
    periodLabel: "dezembro de 2026",
    amount: 150,
    status: "Pending",
    paidAt: null,
    playerProfileId: "bruno",
    paymentSource: "None",
    latestPix: null,
  },
  {
    id: "pay-carla",
    monthlyMembershipId: "mm-carla",
    playerName: "Carla Dias",
    billingPeriodId: "bp-1",
    periodLabel: "dezembro de 2026",
    amount: 150,
    status: "Pending",
    paidAt: null,
    playerProfileId: "carla",
    paymentSource: "None",
    latestPix: null,
  },
  {
    id: "pay-diego",
    monthlyMembershipId: "mm-diego",
    playerName: "Diego Alves",
    billingPeriodId: "bp-1",
    periodLabel: "dezembro de 2026",
    amount: 150,
    status: "Pending",
    paidAt: null,
    playerProfileId: "diego",
    paymentSource: "None",
    latestPix: null,
  },
];

const matches: MatchSummary[] = [
  {
    id: "match-1",
    groupId: "group-1",
    title: "Pelada de quinta",
    startsAt: "2026-11-29T23:00:00Z",
    location: "Arena",
    playerLimit: 14,
    status: "Completed",
    notes: null,
    confirmedCount: 14,
    waitlistCount: 0,
    spotsRemaining: 0,
  },
];

const fees: AdminMatchFee[] = [
  {
    matchFeeId: "fee-edu",
    matchId: "match-1",
    playerProfileId: "edu",
    playerName: "Edu",
    priorityClass: "Line",
    amount: 25,
    status: "Pending",
    paymentSource: "None",
    paidAt: null,
    notes: null,
    latestPix: null,
    dueAt: "2026-12-01T02:59:00Z",
  },
  {
    matchFeeId: "fee-diego",
    matchId: "match-1",
    playerProfileId: "diego",
    playerName: "Diego",
    priorityClass: "Line",
    amount: 25,
    status: "RefundPending",
    paymentSource: "Pix",
    paidAt: "2026-11-30T12:00:00Z",
    notes: null,
    latestPix: summary({ id: "pix-diego", amount: 25 }),
    dueAt: "2026-12-01T02:59:00Z",
  },
  {
    matchFeeId: "fee-fabio",
    matchId: "match-1",
    playerProfileId: "fabio",
    playerName: "Fábio",
    priorityClass: "Line",
    amount: 25,
    status: "Paid",
    paymentSource: "Manual",
    paidAt: "2026-11-30T12:00:00Z",
    notes: null,
    latestPix: null,
    dueAt: "2026-12-01T02:59:00Z",
  },
];

const fines: AdminFine[] = [
  {
    fineId: "fine-gustavo",
    matchId: "match-1",
    playerProfileId: "gustavo",
    playerName: "Gustavo",
    amount: 15,
    status: "Pending",
    dueAt: "2026-12-05T02:59:00Z",
    paidAt: null,
    waiverReason: null,
    latestPix: null,
  },
  {
    fineId: "fine-henrique",
    matchId: "match-1",
    playerProfileId: "henrique",
    playerName: "Henrique",
    amount: 15,
    status: "Paid",
    dueAt: "2026-12-01T02:59:00Z",
    paidAt: "2026-11-30T12:00:00Z",
    waiverReason: null,
    latestPix: summary({ id: "pix-henrique", amount: 15 }),
  },
];

function charge(partial: Partial<PixCharge>): PixCharge {
  return {
    id: "charge-1",
    groupId: "group-1",
    playerProfileId: "ana",
    playerName: "Ana Souza",
    kind: "Membership",
    membershipPaymentId: "pay-ana",
    matchFeePaymentId: null,
    matchId: null,
    amount: 150,
    description: "Mensalidade",
    mpPaymentId: "88291042",
    qrCode: null,
    qrCodeBase64: null,
    expiresAt: "2026-12-02T12:00:00Z",
    status: "Approved",
    obligationStatus: "Paid",
    isSimulated: true,
    reused: false,
    createdAt: "2026-12-01T12:00:00Z",
    approvedAt: "2026-12-01T12:05:00Z",
    ...partial,
  };
}

const overview: AdminPixOverview = {
  gateway,
  kpis: {
    pendingCount: 1,
    approvedCount: 1,
    expiredCount: 1,
    cancelledCount: 0,
    activeCount: 1,
    paidByPixCount: 1,
    paidManualCount: 1,
    exemptCount: 0,
    receivedPix: 150,
    receivedManual: 25,
    pendingAmount: 25,
  },
  charges: [
    charge({ id: "charge-ana", playerProfileId: "ana", playerName: "Ana Souza", kind: "Membership", mpPaymentId: "88291042" }),
    charge({
      id: "charge-fabio",
      playerProfileId: "fabio",
      playerName: "Fábio",
      kind: "MatchDay",
      membershipPaymentId: null,
      matchFeePaymentId: "fee-fabio",
      matchId: "match-1",
      amount: 25,
      status: "Pending",
      obligationStatus: "Pending",
      mpPaymentId: "88291089",
      createdAt: "2026-12-03T12:00:00Z",
      approvedAt: null,
      expiresAt: "2030-01-01T12:00:00Z",
    }),
    charge({
      id: "charge-henrique",
      playerProfileId: "henrique",
      playerName: "Henrique",
      kind: "CancellationFine",
      membershipPaymentId: null,
      matchFeePaymentId: null,
      matchId: "match-1",
      amount: 15,
      status: "Expired",
      obligationStatus: "Overdue",
      mpPaymentId: "88290914",
      approvedAt: null,
      expiresAt: "2026-12-01T12:00:00Z",
    }),
  ],
};

beforeEach(() => {
  apiMock.paymentSettings.mockResolvedValue(gateway);
  apiMock.listPayments.mockResolvedValue(payments);
  apiMock.listMembers.mockResolvedValue([
    { id: "mm-ana", playerProfileId: "ana", displayName: "Ana Souza", status: "Active", startedAt: "2026-01-10T12:00:00Z" },
    { id: "mm-bruno", playerProfileId: "bruno", displayName: "Bruno Lima", status: "Active", startedAt: "2026-02-10T12:00:00Z" },
  ]);
  apiMock.ensurePeriod.mockResolvedValue({ id: "bp-1", year: 2026, month: 12, label: "dezembro de 2026" });
  apiMock.upsertPayment.mockResolvedValue({});
  apiMock.setMemberStatus.mockResolvedValue({});
  apiMock.listMatches.mockResolvedValue(matches);
  apiMock.matchFees.mockResolvedValue(fees);
  apiMock.matchFines.mockResolvedValue(fines);
  apiMock.updateMatchFee.mockResolvedValue(fees[0]);
  apiMock.waiveFine.mockImplementation(async (_groupId: string, fineId: string) => ({ ...fines[0], fineId, status: "Exempt", waiverReason: "Avisou antes" }));
  apiMock.pixOverview.mockResolvedValue(overview);
  apiMock.reconcilePix.mockResolvedValue({ checked: 1, approved: 1, expired: 0, cancelled: 0, stillPending: 0, errors: 0 });
  apiMock.adminQuickReminder.mockResolvedValue({ recipientCount: 3, pushDeviceCount: 2 });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function primaries() {
  return screen.getAllByRole("button").filter((b) => b.getAttribute("data-variant") === "primary");
}

describe("Financeiro do admin", () => {
  it("mostra o título e as abas em pílula, com mensalidades, resumo e cobrança dos pendentes", async () => {
    render(<MensalidadesPage />);

    expect(await screen.findByRole("heading", { level: 1, name: "MENSALIDADES & PIX" })).toBeTruthy();
    expect(screen.getByRole("tablist", { name: "Visão financeira" })).toBeTruthy();

    const mensalidades = screen.getByRole("tab", { name: "Cobranças mensais" });
    expect(mensalidades.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Diárias" }).getAttribute("aria-selected")).toBe("false");
    expect(screen.getByRole("tab", { name: "Pix" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Vínculos/ })).toBeTruthy();

    expect(await screen.findByText("Bruno Lima")).toBeTruthy();
    expect(screen.getByText("de 4 mensalistas")).toBeTruthy();
    expect(screen.getByText("R$ 450,00 previstos")).toBeTruthy();
    expect(screen.getAllByText("Sem Pix gerado")).toHaveLength(3);
    expect(screen.getByText("Aprovado via Mercado Pago #mp-ana (simulado)")).toBeTruthy();

    expect(primaries()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Cobrar pendentes (3)" }));
    await waitFor(() =>
      expect(apiMock.adminQuickReminder).toHaveBeenCalledWith("group-1", { kind: "PaymentReminder" }, expect.any(String)),
    );
    expect(await screen.findByText(/Lembrete de pagamento enviado: 3 pessoa\(s\)/)).toBeTruthy();

    const brunoRow = screen.getByRole("listitem", { name: "Bruno Lima" });
    fireEvent.click(within(brunoRow).getByRole("button", { name: "Marcar pago" }));
    await waitFor(() => expect(apiMock.upsertPayment).toHaveBeenCalledWith("group-1", "mm-bruno", "bp-1", 150, "Paid"));
    expect(await screen.findByText("Pagamento de Bruno Lima registrado.")).toBeTruthy();
  });

  it("Chips depois do título", async () => {
    render(<MensalidadesPage />);

    const title = await screen.findByRole("heading", { level: 1, name: "MENSALIDADES & PIX" });
    const tablist = screen.getByRole("tablist", { name: "Visão financeira" });
    await waitFor(() => expect(screen.getByRole("tab", { name: /Vínculos/ }).textContent).toContain("(2)"));

    // Trilha, título, descrição do catálogo e só então as abas internas do Financeiro (tela 10).
    const trail = screen.getByRole("navigation", { name: "Trilha" });
    const description = screen.getByText("Diárias, baixas, devoluções e vínculos");
    const comesBefore = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(comesBefore(trail, title)).toBe(true);
    expect(comesBefore(title, description)).toBe(true);
    expect(comesBefore(description, tablist)).toBe(true);
    const labels = within(tablist)
      .getAllByRole("tab")
      .map((t) => t.textContent?.replace(/\(\d+\)/, "").trim());
    expect(labels).toEqual(["Cobranças mensais", "Diárias", "Pix", "Vínculos"]);
    for (const moduleTitle of ["Lista & Presença", "Sorteio 3 Cores", "Súmula do dia", "Elenco & Notas", "Notificações"]) {
      expect(screen.queryByRole("link", { name: moduleTitle })).toBeNull();
    }

    // Quebram linha sem rolagem horizontal.
    expect(tablist.className).toContain("flex-wrap");
    expect(tablist.className).not.toContain("overflow-x-auto");
    for (const tab of within(tablist).getAllByRole("tab")) expect(tab.className).toContain("rounded-full");
  });

  it("mostra diárias e multas na mesma lista, confirma devolução e dispensa multa com motivo", async () => {
    render(<MensalidadesPage />);
    await screen.findByText("Bruno Lima");

    fireEvent.click(screen.getByRole("tab", { name: "Diárias" }));
    expect(screen.getByRole("tab", { name: "Diárias" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Cobranças mensais" }).getAttribute("aria-selected")).toBe("false");
    // Diárias seguem o padrão da tela 10: mesmo título e mesmas abas do Financeiro.
    expect(screen.getByRole("heading", { level: 1, name: "MENSALIDADES & PIX" })).toBeTruthy();
    expect(screen.getByRole("tablist", { name: "Visão financeira" })).toBeTruthy();

    expect(await screen.findByText("Devolução pendente")).toBeTruthy();
    expect(screen.getByText("corrigido para ausente")).toBeTruthy();
    expect(screen.getByText("Pagas via Pix")).toBeTruthy();
    expect(screen.getByText("Baixa manual")).toBeTruthy();
    expect(screen.getByText("Pendentes")).toBeTruthy();
    expect(screen.getByText("Recebido")).toBeTruthy();
    expect(screen.getAllByText("Multa")).toHaveLength(2);
    expect(primaries()).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Confirmar devolução" }));
    expect(screen.getByRole("alertdialog", { name: "Confirmar devolução para Diego?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sim, devolvi" }));
    await waitFor(() =>
      expect(apiMock.updateMatchFee).toHaveBeenCalledWith("group-1", "match-1", "diego", { amount: 25, status: "Refunded" }),
    );
    expect(await screen.findByText("Devolução da diária de Diego confirmada.")).toBeTruthy();

    const eduRow = screen.getByText("Edu").closest("li")!;
    fireEvent.click(within(eduRow).getByRole("button", { name: "Marcar pago" }));
    await waitFor(() =>
      expect(apiMock.updateMatchFee).toHaveBeenCalledWith("group-1", "match-1", "edu", { amount: 25, status: "Paid" }),
    );

    const fineRow = screen.getByText("Gustavo").closest("li")!;
    fireEvent.click(within(fineRow).getByRole("button", { name: "Dispensar" }));
    const dialog = screen.getByRole("alertdialog", { name: "Dispensar multa de Gustavo?" });
    const reason = within(dialog).getByLabelText("Motivo da dispensa");
    fireEvent.change(reason, { target: { value: "ab" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Dispensar multa" }));
    expect(await within(dialog).findByText("Informe o motivo com pelo menos 3 caracteres.")).toBeTruthy();
    expect(apiMock.waiveFine).not.toHaveBeenCalled();

    fireEvent.change(reason, { target: { value: "Avisou antes" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Dispensar multa" }));
    await waitFor(() => expect(apiMock.waiveFine).toHaveBeenCalledWith("group-1", "fine-gustavo", { reason: "Avisou antes" }));
    expect(await screen.findByText("Multa de Gustavo dispensada.")).toBeTruthy();
  });

  it("lista as transações Pix, mostra os valores do grupo e reconcilia com um único primário", async () => {
    render(<MensalidadesPage />);
    await screen.findByText("Bruno Lima");

    fireEvent.click(screen.getByRole("tab", { name: "Pix" }));

    // Transações Pix seguem o padrão da tela 10: mesmo título e mesmas abas do Financeiro.
    expect(screen.getByRole("heading", { level: 1, name: "MENSALIDADES & PIX" })).toBeTruthy();
    expect(screen.getByRole("tablist", { name: "Visão financeira" })).toBeTruthy();
    expect(await screen.findByText("Ana Souza · Mensalidade")).toBeTruthy();
    expect(screen.getByText("Fábio · Diária")).toBeTruthy();
    expect(screen.getByText("Henrique · Multa")).toBeTruthy();
    expect(screen.getByText("Confirmado")).toBeTruthy();
    expect(screen.getByText("Aguardando")).toBeTruthy();
    expect(screen.getByText("Expirado")).toBeTruthy();
    expect(screen.getByText(/Expira em \d+ min/)).toBeTruthy();
    expect(screen.getByText(/88291042/)).toBeTruthy();
    expect(screen.getByText(/88291089/)).toBeTruthy();
    expect(screen.getByText(/88290914/)).toBeTruthy();

    expect(screen.getByText("Valores do grupo")).toBeTruthy();
    expect(screen.getByText("MENSAL")).toBeTruthy();
    expect(screen.getByText("DIÁRIA")).toBeTruthy();
    expect(screen.getByText("PIX (MIN)")).toBeTruthy();
    expect(screen.getAllByText("R$ 150,00").length).toBeGreaterThan(0);
    expect(screen.getAllByText("R$ 25,00").length).toBeGreaterThan(0);
    expect(screen.getByText("60")).toBeTruthy();

    expect(primaries()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Atualizar status Pix" }));
    await waitFor(() => expect(apiMock.reconcilePix).toHaveBeenCalledWith("group-1"));
    expect(await screen.findByText(/Conferidas 1: 1 aprovadas/)).toBeTruthy();
  });

  it("mantém os vínculos e a configuração do gateway no visual novo", async () => {
    render(<MensalidadesPage />);
    await screen.findByText("Bruno Lima");

    fireEvent.click(screen.getByRole("tab", { name: /Vínculos/ }));

    expect(await screen.findByRole("heading", { name: "Vínculos de mensalistas" })).toBeTruthy();
    expect(screen.getByText("Gateway Mercado Pago e valores")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Salvar configuração" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Desativar" })).toHaveLength(2);
    expect(primaries()).toHaveLength(1);
  });

  it("abre o menu do último mensalista no document.body, fora da lista com overflow-hidden", async () => {
    render(<MensalidadesPage />);
    await screen.findByText("Bruno Lima");

    const list = screen.getByText("Diego Alves").closest("ul")!;
    expect(list.className).toContain("overflow-hidden");
    const lastRow = within(list).getAllByRole("listitem").at(-1)!;
    expect(within(lastRow).getByText("Diego Alves")).toBeTruthy();

    const trigger = within(lastRow).getByRole("button", { name: "Mais ações da mensalidade de Diego Alves" });
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    const menu = document.getElementById(trigger.getAttribute("aria-controls")!)!;
    expect(menu).toBeTruthy();
    expect(menu.parentElement).toBe(document.body);
    expect(list.contains(menu)).toBe(false);
    expect(menu.style.position).toBe("fixed");
    expect(menu.className).toContain("z-50");

    expect(within(menu).getByRole("button", { name: "Gerar Pix" })).toBeTruthy();
    const isentar = within(menu).getByRole("button", { name: "Isentar" });
    fireEvent.click(isentar);
    expect(screen.getByRole("alertdialog", { name: "Isentar Diego Alves em dezembro de 2026?" })).toBeTruthy();
  });

  it("mostra o estado vazio quando a API devolve pagamentos nulos e vínculos como objeto", async () => {
    apiMock.listPayments.mockResolvedValue(null);
    apiMock.listMembers.mockResolvedValue({});

    render(<MensalidadesPage />);

    expect(await screen.findByText(/Nenhuma cobrança em/)).toBeTruthy();
    expect(screen.queryByText(/Application error/)).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: /Vínculos/ }));
    expect(await screen.findByText("Nenhum mensalista cadastrado")).toBeTruthy();
  });
});
