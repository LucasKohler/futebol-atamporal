// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/avisos", useRouter: () => ({ push, replace: vi.fn(), back: vi.fn() }) }));
vi.mock("@/lib/useSession", () => ({
  useSession: () => ({ user: { id: "u1", displayName: "Lucas 7", memberships: [] }, group: { id: "g1" }, loading: false, isAdmin: false }),
}));
vi.mock("@/components/notifications/PushToggle", () => ({ PushToggle: () => <div>Avisos no celular · Desativado</div> }));
vi.mock("@/components/pwa/InstallAppBanner", () => ({ InstallAppBanner: () => null }));
vi.mock("@/lib/push", () => ({ registerServiceWorker: () => Promise.resolve(), syncPushOnStart: () => Promise.resolve() }));

const now = Date.now();
const item = (id: string, title: string, minAgo: number, read: boolean, actionUrl = "/partida", category = "DrawPublished") => ({
  id,
  groupId: "g1",
  category,
  title,
  body: "Confira a escalação completa.",
  actionUrl,
  matchId: null,
  createdAt: new Date(now - minAgo * 60_000).toISOString(),
  readAt: read ? new Date(now).toISOString() : null,
});

const api = vi.hoisted(() => ({
  myNotifications: vi.fn(),
  readAllNotifications: vi.fn(() => Promise.resolve()),
  readNotification: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/lib/api", () => ({ api }));

import AvisosPage from "./page";

beforeEach(() => {
  push.mockReset();
  api.readAllNotifications.mockClear();
  api.readNotification.mockClear();
  api.myNotifications.mockResolvedValue({
    items: [item("a", "🎨 Times sorteados", 4, false), item("b", "Pix confirmado", 60 * 48, true, "/pagamentos", "PaymentReminder")],
    unreadCount: 1,
    nextCursor: null,
    push: { mode: "Simulator", keyId: "k" },
    devices: [],
  });
});
afterEach(cleanup);

describe("Central de avisos", () => {
  it("agrupa por período, mostra o contador e o card de push", async () => {
    render(<AvisosPage />);
    expect(await screen.findByText("Times sorteados")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Últimas 24 horas" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Anteriores" })).toBeTruthy();
    expect(screen.getByText("1 não lido")).toBeTruthy();
    expect(screen.getByText(/Avisos no celular · Desativado/)).toBeTruthy();
  });

  it("Marcar lidas chama a API e zera o contador", async () => {
    render(<AvisosPage />);
    await screen.findByText("Times sorteados");
    fireEvent.click(screen.getByRole("button", { name: "Marcar lidas" }));
    await waitFor(() => expect(api.readAllNotifications).toHaveBeenCalledWith("g1"));
    expect(await screen.findByText("Tudo lido")).toBeTruthy();
  });

  it("tocar no aviso marca como lido e abre o destino", async () => {
    render(<AvisosPage />);
    fireEvent.click(await screen.findByText("Times sorteados"));
    expect(api.readNotification).toHaveBeenCalledWith("a");
    expect(push).toHaveBeenCalledWith("/partida");
  });

  it("sem avisos mostra o estado vazio", async () => {
    api.myNotifications.mockResolvedValue({ items: [], unreadCount: 0, nextCursor: null, push: { mode: "Simulator", keyId: "k" }, devices: [] });
    render(<AvisosPage />);
    expect(await screen.findByText("Nenhum aviso ainda")).toBeTruthy();
  });
});
