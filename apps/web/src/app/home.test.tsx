// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/useSession", () => ({
  useSession: () => ({
    user: { id: "u1", displayName: "Lucas 7", registeredName: "Lucas 7", nickname: null, playerProfileId: "me", memberships: [] },
    group: { id: "g1", name: "Pelada", timeZoneId: "America/Sao_Paulo" },
    loading: false,
    error: null,
    isAdmin: false,
  }),
  matchStatusLabel: (s: string) => s,
  registrationStatusLabel: (s: string) => s,
}));
vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/components/pwa/InstallAppBanner", () => ({ InstallAppBanner: () => null }));
vi.mock("@/components/pix/PaymentsLink", () => ({ PaymentsLink: () => <p>Diárias só são lançadas após o jogo.</p> }));
vi.mock("@/lib/useRegistrationWindowRefresh", () => ({ useRegistrationWindowRefresh: () => undefined }));

const api = vi.hoisted(() => ({
  upcomingMatch: vi.fn(),
  myPayments: vi.fn(),
  season: vi.fn(),
  playerHistory: vi.fn(),
  getMatch: vi.fn(),
  joinMatch: vi.fn(),
  leaveMatch: vi.fn(),
  readNotification: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api }));

import HomePage from "./page";

const detail = (o: Record<string, unknown> = {}) => ({
  match: { id: "m1", title: "Pelada de quinta", startsAt: "2026-12-10T23:00:00Z", location: "Arena Pombal", playerLimit: 18, status: "RegistrationOpen", confirmedCount: 18, waitlistCount: 2, spotsRemaining: 0 },
  myStatus: "Confirmed",
  myWaitlistPosition: null,
  confirmed: [],
  waitlist: [],
  version: 1,
  groupTimeZoneId: "America/Sao_Paulo",
  registrationWindows: { isConfigured: false, canJoinNow: true },
  leaveFineAmount: null,
  ...o,
});

beforeEach(() => {
  api.upcomingMatch.mockResolvedValue(detail());
  api.myPayments.mockResolvedValue({ matchDays: [] });
  api.season.mockResolvedValue({
    rounds: [{}, {}, {}, {}],
    monthScorers: [{ playerProfileId: "me", displayName: "Lucas 7", goals: 4, position: 8, isLeader: false }],
    players: [{ playerProfileId: "me", roundsPlayed: 3 }],
  });
  api.playerHistory.mockResolvedValue({ history: [] });
});
afterEach(cleanup);

describe("Home do jogador", () => {
  it("Hero com nome, papel e estatísticas do mês", async () => {
    render(<HomePage />);
    expect(screen.getByRole("heading", { level: 1, name: "Lucas 7" })).toBeTruthy();
    expect(screen.getByText("Jogador · Linha")).toBeTruthy();
    expect(await screen.findByText("#8")).toBeTruthy();
    expect(screen.getByText("3/4")).toBeTruthy();
  });

  it("inscrição aberta e confirmado: selo, Ver lista e fila e Sair da lista sem primário dourado", async () => {
    render(<HomePage />);
    expect(await screen.findByText("Inscrições abertas")).toBeTruthy();
    expect(screen.getByText("Lista cheia · 2 na fila")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver lista e fila" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sair da lista" }).getAttribute("data-variant")).toBe("ghost");
  });

  it("Sair da lista abre confirmação sem multa dentro do prazo", async () => {
    render(<HomePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sair da lista" }));
    expect(screen.getByRole("alertdialog", { name: "Sair da lista?" })).toBeTruthy();
    expect(screen.getByText("Cancelamentos dentro do prazo não geram multa.")).toBeTruthy();
  });

  it("após o horário-limite o diálogo mostra a multa antes de confirmar", async () => {
    api.upcomingMatch.mockResolvedValue(detail({ leaveFineAmount: 15 }));
    api.leaveMatch.mockResolvedValue(detail({ myStatus: "Withdrawn" }));
    render(<HomePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sair da lista" }));
    expect(screen.getByText(/Sair agora gera multa de R\$\s15,00/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar saída" }));
    await waitFor(() => expect(api.leaveMatch).toHaveBeenCalledWith("m1"));
  });

  it("fora da lista com vaga: primário Confirmar presença", async () => {
    api.upcomingMatch.mockResolvedValue(detail({ myStatus: null, match: { ...detail().match, spotsRemaining: 3, confirmedCount: 15, waitlistCount: 0 } }));
    render(<HomePage />);
    expect((await screen.findByRole("button", { name: "Confirmar presença" })).getAttribute("data-variant")).toBe("primary");
  });

  it("dia de jogo: sem botão de pagar e aviso de que a diária abre após o fechamento", async () => {
    api.upcomingMatch.mockResolvedValue(detail({ match: { ...detail().match, status: "InProgress" } }));
    render(<HomePage />);
    expect(await screen.findByText("Dia de jogo · ao vivo")).toBeTruthy();
    expect(screen.getByText("A diária desta rodada abre após o fechamento.")).toBeTruthy();
    expect(screen.queryByText(/Pagar R\$/)).toBeNull();
  });

  it("diária atrasada com nova lista: o pagamento é o único primário e a inscrição vira Confirmar vaga secundário", async () => {
    api.upcomingMatch.mockResolvedValue(detail({ myStatus: null, match: { ...detail().match, spotsRemaining: 7, confirmedCount: 11, waitlistCount: 0 } }));
    api.myPayments.mockResolvedValue({
      matchDays: [
        { matchFeeId: "f1", matchId: "old", matchTitle: "Pelada de quinta", startsAt: "2026-11-29T23:00:00Z", location: "Arena Pombal", amount: 25, status: "Overdue", paymentSource: "None", paidAt: null, dueAt: "2026-11-30T02:59:59Z" },
      ],
    });
    render(<HomePage />);
    expect(await screen.findByText("Diária em atraso")).toBeTruthy();
    const pay = screen.getByRole("link", { name: /Pagar R\$\s25,00 com Pix/ });
    expect(pay.className).toContain("bg-action");
    expect(screen.getByRole("button", { name: "Confirmar vaga" }).getAttribute("data-variant")).toBe("secondary");
  });
});
