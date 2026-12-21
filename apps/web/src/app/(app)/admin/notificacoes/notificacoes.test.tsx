// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminNotificationSummary, NotificationCampaign } from "@/lib/api";

const apiMock = vi.hoisted(() => ({
  adminNotificationSummary: vi.fn(),
  adminCampaigns: vi.fn(),
  adminNotificationPreview: vi.fn(),
  adminQuickReminder: vi.fn(),
  adminBroadcast: vi.fn(),
}));

const sessionMock = vi.hoisted(() => ({
  group: { id: "group-1", name: "Futebol Atemporal", slug: "futebol-atemporal", timeZoneId: "America/Sao_Paulo", role: "Admin" },
  user: null,
  loading: false,
  error: null,
  isAdmin: true,
  refresh: vi.fn(),
  applyUser: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  api: apiMock,
  ApiError: class ApiError extends Error {
    code: string | null = null;
    retryAfterSeconds: number | null = null;
  },
}));
vi.mock("@/lib/useSession", () => ({ useSession: () => sessionMock }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin/notificacoes",
}));
vi.mock("@/components/admin/AdminShell", () => ({
  AdminShell: ({ title, description, children }: { title?: string; description?: ReactNode; children?: ReactNode }) => (
    <div>
      {title ? <h1>{title.toUpperCase()}</h1> : null}
      {description ? <p>{description}</p> : null}
      {children}
    </div>
  ),
}));

import AdminNotificacoesPage from "./page";

function chooseOption(scope: HTMLElement, name: string, optionName: string) {
  fireEvent.click(within(scope).getByRole("combobox", { name }));
  fireEvent.click(within(screen.getByRole("listbox", { name })).getByRole("option", { name: optionName }));
}

const summary: AdminNotificationSummary = {
  membersActive: 16,
  membersWithPush: 4,
  activeDevices: 7,
  sentLast30d: 58,
  pushMode: "Live",
  lastCampaignAt: "2026-11-29T05:32:00",
};

function campaign(partial: Partial<NotificationCampaign>): NotificationCampaign {
  return {
    id: "campaign-1",
    source: "Automatic",
    category: "MatchOpen",
    audience: "AllMembers",
    title: "Lista da pelada liberada",
    actionUrl: "/partida",
    createdAt: "2026-11-29T05:32:00",
    createdByName: null,
    recipientCount: 15,
    pushDeviceCount: 0,
    pushSentCount: 0,
    pushFailedCount: 0,
    ...partial,
  };
}

const campaigns = {
  items: [
    campaign({}),
    campaign({
      id: "campaign-2",
      source: "AdminBroadcast",
      category: "AdminBroadcast",
      audience: "PaymentPending",
      title: "Comunicado do admin",
      createdAt: "2026-11-28T18:05:00",
      recipientCount: 12,
      pushDeviceCount: 3,
    }),
  ],
  total: 2,
};

beforeEach(() => {
  apiMock.adminNotificationSummary.mockResolvedValue(summary);
  apiMock.adminCampaigns.mockResolvedValue(campaigns);
  apiMock.adminNotificationPreview.mockResolvedValue({ recipients: 9, pushDevices: 2, matchId: null });
  apiMock.adminQuickReminder.mockResolvedValue(campaign({ id: "quick-1", source: "AdminQuick", category: "RegistrationReminder", recipientCount: 9, pushDeviceCount: 2 }));
  apiMock.adminBroadcast.mockResolvedValue(campaign({ id: "broadcast-1", source: "AdminBroadcast", category: "AdminBroadcast", recipientCount: 12, pushDeviceCount: 5 }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Notificações do admin", () => {
  it("mostra o título, a explicação do push e o alcance em StatCards", async () => {
    render(<AdminNotificacoesPage />);

    expect(await screen.findByRole("heading", { level: 1, name: "NOTIFICAÇÕES" })).toBeTruthy();
    expect(screen.getByText("Avisos chegam no sininho do app; no celular, só para quem ativou o push.")).toBeTruthy();

    const members = (await screen.findByText("Membros ativos")).closest("div")!;
    expect(within(members).getByText("16")).toBeTruthy();

    const push = screen.getByText("Com push ativo").closest("div")!;
    expect(within(push).getByText("4")).toBeTruthy();
    expect(within(push).getByText("7 aparelho(s)")).toBeTruthy();

    const notices = screen.getByText("Avisos (30 dias)").closest("div")!;
    expect(within(notices).getByText("58")).toBeTruthy();

    const last = screen.getByText("Último envio").closest("div")!;
    expect(within(last).getByText("29/11/2026")).toBeTruthy();
    expect(within(last).getByText("05:32")).toBeTruthy();
  });

  it("tem lembretes de presença, pagamento e partida disponível com Ver alcance", async () => {
    render(<AdminNotificacoesPage />);

    const presence = await screen.findByRole("article", { name: "Lembrete de presença" });
    expect(within(presence).getByText("Pede para confirmar ou desistir da lista da partida aberta.")).toBeTruthy();
    const audience = within(presence).getByRole("combobox", { name: "Para quem" });
    expect(audience.textContent).toContain("Quem ainda não respondeu");
    fireEvent.click(audience);
    const listbox = screen.getByRole("listbox", { name: "Para quem" });
    expect(within(listbox).getByRole("option", { name: "Quem ainda não respondeu" }).getAttribute("aria-selected")).toBe("true");
    expect(within(listbox).getByRole("option", { name: "Todos os membros ativos" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(within(presence).getByRole("button", { name: "Ver alcance" })).toBeTruthy();

    const payment = screen.getByRole("article", { name: "Lembrete de pagamento" });
    expect(within(payment).getByText("Vai só para quem tem mensalidade ou diária pendente. Não mostra valores.")).toBeTruthy();
    expect(within(payment).getByRole("button", { name: "Ver alcance" })).toBeTruthy();

    const match = screen.getByRole("article", { name: "Partida disponível" });
    expect(within(match).getByText("Avisa todos os membros ativos que há partida para entrar.")).toBeTruthy();
    expect(within(match).getByRole("button", { name: "Ver alcance" })).toBeTruthy();
  });

  it("não usa select nativo nos formulários e abre os seletores customizados em folha", async () => {
    const { container } = render(<AdminNotificacoesPage />);
    await screen.findByText("Membros ativos");
    expect(container.querySelector("select")).toBeNull();

    const presence = screen.getByRole("article", { name: "Lembrete de presença" });
    expect(within(presence).getByRole("combobox", { name: "Para quem" }).getAttribute("aria-haspopup")).toBe("listbox");
    const broadcast = screen.getByRole("region", { name: "Comunicado personalizado" });
    expect(within(broadcast).getByRole("combobox", { name: "Para quem" }).getAttribute("aria-haspopup")).toBe("listbox");
    expect(within(broadcast).getByRole("combobox", { name: "Ao tocar, abrir" }).getAttribute("aria-haspopup")).toBe("listbox");
  });

  it("troca o público do lembrete de presença pelo seletor customizado e usa o novo público", async () => {
    render(<AdminNotificacoesPage />);
    const presence = await screen.findByRole("article", { name: "Lembrete de presença" });

    fireEvent.click(within(presence).getByRole("button", { name: "Ver alcance" }));
    expect(await within(presence).findByText(/pessoa\(s\) recebem no app/)).toBeTruthy();

    chooseOption(presence, "Para quem", "Todos os membros ativos");
    expect(within(presence).getByRole("combobox", { name: "Para quem" }).textContent).toContain("Todos os membros ativos");
    expect(within(presence).queryByText(/pessoa\(s\) recebem no app/)).toBeNull();

    fireEvent.click(within(presence).getByRole("button", { name: "Ver alcance" }));
    await waitFor(() =>
      expect(apiMock.adminNotificationPreview).toHaveBeenLastCalledWith("group-1", {
        quick: "RegistrationReminder",
        audience: "AllMembers",
      }),
    );
    fireEvent.click(await within(presence).findByRole("button", { name: "Enviar para 9" }));
    const dialog = await screen.findByRole("alertdialog", { name: 'Enviar "Lembrete de presença"?' });
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar agora" }));

    await waitFor(() =>
      expect(apiMock.adminQuickReminder).toHaveBeenCalledWith(
        "group-1",
        { kind: "RegistrationReminder", audience: "AllMembers" },
        expect.any(String),
      ),
    );
  });

  it("restaurou o lembrete Partida disponível e calcula o alcance", async () => {
    render(<AdminNotificacoesPage />);
    const match = await screen.findByRole("article", { name: "Partida disponível" });

    fireEvent.click(within(match).getByRole("button", { name: "Ver alcance" }));

    await waitFor(() =>
      expect(apiMock.adminNotificationPreview).toHaveBeenCalledWith(
        "group-1",
        expect.objectContaining({ quick: "MatchAvailable" }),
      ),
    );
    expect(await within(match).findByText(/pessoa\(s\) recebem no app/)).toBeTruthy();
    expect(within(match).getByRole("button", { name: "Enviar para 9" })).toBeTruthy();
  });

  it("Ver alcance mostra app e celular antes de confirmar o envio do lembrete", async () => {
    render(<AdminNotificacoesPage />);
    const presence = await screen.findByRole("article", { name: "Lembrete de presença" });

    fireEvent.click(within(presence).getByRole("button", { name: "Ver alcance" }));

    await waitFor(() =>
      expect(apiMock.adminNotificationPreview).toHaveBeenCalledWith("group-1", {
        quick: "RegistrationReminder",
        audience: "NotResponded",
      }),
    );
    expect(await within(presence).findByText(/pessoa\(s\) recebem no app/)).toBeTruthy();
    expect(within(presence).getByText("9")).toBeTruthy();
    expect(within(presence).getByText("2")).toBeTruthy();

    fireEvent.click(within(presence).getByRole("button", { name: "Enviar para 9" }));
    const dialog = await screen.findByRole("alertdialog", { name: 'Enviar "Lembrete de presença"?' });
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar agora" }));

    await waitFor(() =>
      expect(apiMock.adminQuickReminder).toHaveBeenCalledWith(
        "group-1",
        { kind: "RegistrationReminder", audience: "NotResponded" },
        expect.any(String),
      ),
    );
  });

  it("contadores de título (120) e mensagem (500) ficam em erro e bloqueiam o envio", async () => {
    render(<AdminNotificacoesPage />);
    await screen.findByText("Membros ativos");

    expect(screen.getByText("0 / 120")).toBeTruthy();
    expect(screen.getByText("0 / 500")).toBeTruthy();

    const title = screen.getByLabelText("Título") as HTMLInputElement;
    fireEvent.change(title, { target: { value: "a".repeat(121) } });
    const titleCounter = screen.getByText("121 / 120");
    expect(titleCounter.className).toContain("text-danger");
    expect(title.getAttribute("aria-invalid")).toBe("true");
    expect((screen.getByRole("button", { name: "Pré-visualizar alcance" }) as HTMLButtonElement).disabled).toBe(true);

    const message = screen.getByLabelText("Mensagem") as HTMLTextAreaElement;
    fireEvent.change(message, { target: { value: "b".repeat(501) } });
    const messageCounter = screen.getByText("501 / 500");
    expect(messageCounter.className).toContain("text-danger");
    expect(message.getAttribute("aria-invalid")).toBe("true");
    expect((screen.getByRole("button", { name: "Pré-visualizar alcance" }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(title, { target: { value: "Jogo confirmado" } });
    fireEvent.change(message, { target: { value: "Leve camisa branca." } });
    expect(screen.getByText("15 / 120")).toBeTruthy();
    expect(screen.getByText("19 / 500")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Pré-visualizar alcance" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("pré-visualiza o comunicado, mostra as contagens e envia após a confirmação", async () => {
    render(<AdminNotificacoesPage />);
    const broadcast = await screen.findByRole("region", { name: "Comunicado personalizado" });

    const audience = within(broadcast).getByRole("combobox", { name: "Para quem" });
    expect(audience.textContent).toContain("Todos os membros ativos");
    fireEvent.click(audience);
    const listbox = screen.getByRole("listbox", { name: "Para quem" });
    expect(within(listbox).getByRole("option", { name: "Todos os membros ativos" })).toBeTruthy();
    expect(within(listbox).getByRole("option", { name: "Confirmados na rodada" })).toBeTruthy();
    expect(within(listbox).getByRole("option", { name: "Com pagamento pendente" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();

    fireEvent.change(within(broadcast).getByLabelText("Título"), { target: { value: "Jogo confirmado" } });
    fireEvent.change(within(broadcast).getByLabelText("Mensagem"), { target: { value: "Leve camisa branca." } });
    fireEvent.click(within(broadcast).getByRole("button", { name: "Pré-visualizar alcance" }));

    await waitFor(() => expect(apiMock.adminNotificationPreview).toHaveBeenCalledWith("group-1", { audience: "AllMembers" }));
    expect(await within(broadcast).findByText(/pessoa\(s\) recebem no app/)).toBeTruthy();
    expect(within(broadcast).getByText("9")).toBeTruthy();
    expect(within(broadcast).getByText("2")).toBeTruthy();

    fireEvent.click(within(broadcast).getByRole("button", { name: "Enviar comunicado" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Confirmar o envio?" });
    expect(within(dialog).getByText(/Todos os membros ativos/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar comunicado" }));

    await waitFor(() =>
      expect(apiMock.adminBroadcast).toHaveBeenCalledWith(
        "group-1",
        {
          audience: "AllMembers",
          title: "Jogo confirmado",
          body: "Leve camisa branca.",
          actionUrl: "/partida",
        },
        expect.any(String),
      ),
    );
  });

  it("mantém o público Com pagamento pendente no comunicado", async () => {
    render(<AdminNotificacoesPage />);
    const broadcast = await screen.findByRole("region", { name: "Comunicado personalizado" });

    chooseOption(broadcast, "Para quem", "Com pagamento pendente");
    expect(within(broadcast).getByRole("combobox", { name: "Para quem" }).textContent).toContain("Com pagamento pendente");

    fireEvent.change(within(broadcast).getByLabelText("Título"), { target: { value: "Mensalidade em aberto" } });
    fireEvent.change(within(broadcast).getByLabelText("Mensagem"), { target: { value: "Acerta a mensalidade pelo app." } });
    fireEvent.click(within(broadcast).getByRole("button", { name: "Pré-visualizar alcance" }));

    await waitFor(() => expect(apiMock.adminNotificationPreview).toHaveBeenCalledWith("group-1", { audience: "PaymentPending" }));

    fireEvent.click(within(broadcast).getByRole("button", { name: "Enviar comunicado" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Confirmar o envio?" });
    expect(within(dialog).getByText("Com pagamento pendente")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar comunicado" }));

    await waitFor(() =>
      expect(apiMock.adminBroadcast).toHaveBeenCalledWith(
        "group-1",
        {
          audience: "PaymentPending",
          title: "Mensalidade em aberto",
          body: "Acerta a mensalidade pelo app.",
          actionUrl: "/partida",
        },
        expect.any(String),
      ),
    );
  });

  it("re-selecionar o mesmo público ou destino preserva a prévia e a chave do comunicado", async () => {
    render(<AdminNotificacoesPage />);
    const broadcast = await screen.findByRole("region", { name: "Comunicado personalizado" });

    fireEvent.change(within(broadcast).getByLabelText("Título"), { target: { value: "Jogo confirmado" } });
    fireEvent.change(within(broadcast).getByLabelText("Mensagem"), { target: { value: "Leve camisa branca." } });
    fireEvent.click(within(broadcast).getByRole("button", { name: "Pré-visualizar alcance" }));
    expect(await within(broadcast).findByText(/pessoa\(s\) recebem no app/)).toBeTruthy();
    expect(apiMock.adminNotificationPreview).toHaveBeenCalledTimes(1);

    chooseOption(broadcast, "Para quem", "Todos os membros ativos");
    chooseOption(broadcast, "Ao tocar, abrir", "Partida");
    expect(within(broadcast).getByText(/pessoa\(s\) recebem no app/)).toBeTruthy();
    expect(within(broadcast).getByRole("button", { name: "Enviar comunicado" })).toBeTruthy();
    expect(within(broadcast).queryByRole("button", { name: "Pré-visualizar alcance" })).toBeNull();
    expect(apiMock.adminNotificationPreview).toHaveBeenCalledTimes(1);

    fireEvent.click(within(broadcast).getByRole("button", { name: "Enviar comunicado" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Confirmar o envio?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar comunicado" }));
    await waitFor(() =>
      expect(apiMock.adminBroadcast).toHaveBeenCalledWith(
        "group-1",
        expect.objectContaining({ audience: "AllMembers", actionUrl: "/partida" }),
        expect.any(String),
      ),
    );
  });

  it("re-selecionar o mesmo público no lembrete preserva a prévia e envia com a chave", async () => {
    render(<AdminNotificacoesPage />);
    const presence = await screen.findByRole("article", { name: "Lembrete de presença" });

    fireEvent.click(within(presence).getByRole("button", { name: "Ver alcance" }));
    expect(await within(presence).findByText(/pessoa\(s\) recebem no app/)).toBeTruthy();
    expect(apiMock.adminNotificationPreview).toHaveBeenCalledTimes(1);

    chooseOption(presence, "Para quem", "Quem ainda não respondeu");
    expect(within(presence).getByText(/pessoa\(s\) recebem no app/)).toBeTruthy();
    expect(within(presence).getByRole("button", { name: "Enviar para 9" })).toBeTruthy();
    expect(apiMock.adminNotificationPreview).toHaveBeenCalledTimes(1);

    fireEvent.click(within(presence).getByRole("button", { name: "Enviar para 9" }));
    const dialog = await screen.findByRole("alertdialog", { name: 'Enviar "Lembrete de presença"?' });
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar agora" }));
    await waitFor(() =>
      expect(apiMock.adminQuickReminder).toHaveBeenCalledWith(
        "group-1",
        { kind: "RegistrationReminder", audience: "NotResponded" },
        expect.any(String),
      ),
    );
  });

  it("permite escolher o destino do comunicado no seletor customizado e envia a ação escolhida", async () => {
    render(<AdminNotificacoesPage />);
    const broadcast = await screen.findByRole("region", { name: "Comunicado personalizado" });

    chooseOption(broadcast, "Ao tocar, abrir", "Pagamentos");
    expect(within(broadcast).getByRole("combobox", { name: "Ao tocar, abrir" }).textContent).toContain("Pagamentos");

    fireEvent.change(within(broadcast).getByLabelText("Título"), { target: { value: "Mensalidade em aberto" } });
    fireEvent.change(within(broadcast).getByLabelText("Mensagem"), { target: { value: "Acerta a mensalidade pelo app." } });
    fireEvent.click(within(broadcast).getByRole("button", { name: "Pré-visualizar alcance" }));

    await waitFor(() => expect(apiMock.adminNotificationPreview).toHaveBeenCalledWith("group-1", { audience: "AllMembers" }));
    fireEvent.click(await within(broadcast).findByRole("button", { name: "Enviar comunicado" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Confirmar o envio?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar comunicado" }));

    await waitFor(() =>
      expect(apiMock.adminBroadcast).toHaveBeenCalledWith(
        "group-1",
        expect.objectContaining({ actionUrl: "/pagamentos" }),
        expect.any(String),
      ),
    );
  });

  it("mostra o estado vazio quando o histórico chega sem lista de campanhas", async () => {
    apiMock.adminCampaigns.mockResolvedValue({ items: null, total: 0 });

    render(<AdminNotificacoesPage />);

    expect(await screen.findByText("Nenhum aviso enviado ainda")).toBeTruthy();
    expect(screen.getByText("Os avisos enviados para o grupo aparecem aqui.")).toBeTruthy();
    expect(screen.queryByText(/Application error/)).toBeNull();
  });

  it("histórico mostra o selo Automático ou Manual e as entregas no app e no celular", async () => {
    render(<AdminNotificacoesPage />);

    const automatic = (await screen.findByText("Lista da pelada liberada")).closest("li")!;
    expect(within(automatic).getByText("Automático")).toBeTruthy();
    expect(within(automatic).getByText("29/11/2026, 05:32 · 15 no app · 0 no celular")).toBeTruthy();

    const manual = screen.getByText("Comunicado do admin").closest("li")!;
    expect(within(manual).getByText("Manual")).toBeTruthy();
    expect(within(manual).getByText("28/11/2026, 18:05 · 12 no app · 3 no celular")).toBeTruthy();
  });
});
