// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/aberturas", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/useSession", () => ({
  useSession: () => ({ user: { id: "u1", displayName: "Admin", memberships: [] }, group: { id: "g1", timeZoneId: "America/Sao_Paulo" }, loading: false, isAdmin: true }),
}));
vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/components/pwa/InstallAppBanner", () => ({ InstallAppBanner: () => null }));

const api = vi.hoisted(() => ({
  registrationSchedule: vi.fn(),
  saveRegistrationSchedule: vi.fn(),
  upcomingMatch: vi.fn(),
  openNow: vi.fn(),
  readNotification: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api }));

import AberturasPage from "./page";

const schedule = {
  enabled: true,
  matchDay: 4,
  matchTime: "20:00",
  location: "Arena Pombal",
  title: "Pelada de quinta",
  playerLimit: 14,
  monthlyOpenDay: 2,
  monthlyOpenTime: "12:00",
  casualOpenDay: 3,
  casualOpenTime: "12:00",
  autoPromoteWaitlist: true,
  cancellationFineEnabled: true,
  cancellationFineDeadline: "17:00",
  cancellationFineAmount: 15,
  groupTimeZoneId: "America/Sao_Paulo",
  nextStartsAt: "2026-12-10T23:00:00Z",
  nextMonthlyOpensAt: "2026-12-08T15:00:00Z",
  nextCasualOpensAt: "2026-12-09T15:00:00Z",
};

beforeEach(() => {
  api.registrationSchedule.mockResolvedValue(schedule);
  api.saveRegistrationSchedule.mockImplementation((_g: string, body: object) => Promise.resolve({ ...schedule, ...body }));
  api.upcomingMatch.mockResolvedValue({ match: { id: "m1" }, version: 3 });
  api.openNow.mockResolvedValue({ match: { id: "m1" }, version: 4 });
});
afterEach(cleanup);

describe("Aberturas da lista", () => {
  it("mostra a próxima abertura e um único primário", async () => {
    render(<AberturasPage />);
    expect(await screen.findByText("Terça, 08/12 · 12:00")).toBeTruthy();
    const primaries = screen.getAllByRole("button").filter((b) => b.getAttribute("data-variant") === "primary");
    expect(primaries.map((b) => b.textContent)).toEqual(["Salvar configuração"]);
  });

  it("+ aumenta o limite e só persiste ao salvar", async () => {
    render(<AberturasPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Aumentar vagas" }));
    expect(screen.getByText("15")).toBeTruthy();
    expect(api.saveRegistrationSchedule).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
    await waitFor(() => expect(api.saveRegistrationSchedule).toHaveBeenCalledWith("g1", expect.objectContaining({ playerLimit: 15, cancellationFineAmount: 15 })));
  });

  it("promoção automática é um switch acessível", async () => {
    render(<AberturasPage />);
    const sw = await screen.findByRole("switch", { name: "Promoção automática" });
    expect(sw.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(sw);
    expect(sw.getAttribute("aria-checked")).toBe("false");
  });

  it("Abrir agora pede confirmação e chama a API com a versão", async () => {
    render(<AberturasPage />);
    await screen.findByText("Terça, 08/12 · 12:00");
    await waitFor(() => expect((screen.getByRole("button", { name: "Abrir agora" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Abrir agora" }));
    const dialog = screen.getByRole("alertdialog", { name: "Abrir a lista agora?" });
    fireEvent.click(dialog.querySelector('[data-variant="primary"]')!);
    await waitFor(() => expect(api.openNow).toHaveBeenCalledWith("m1", expect.objectContaining({ expectedVersion: 3 })));
  });
});
