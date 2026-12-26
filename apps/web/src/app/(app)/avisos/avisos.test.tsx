// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/avisos", useRouter: () => ({ push, replace: vi.fn(), back: vi.fn() }) }));
vi.mock("@/lib/useSession", () => {
  // Referência estável: o objeto novo a cada render mudaria `load` e refaria a busca após "Marcar lidas".
  const session = {
    user: { id: "u1", displayName: "Lucas 7", memberships: [] },
    group: { id: "g1" },
    loading: false,
    isAdmin: false,
    error: null,
    refresh: async () => undefined,
    applyUser: async () => undefined,
  };
  return { useSession: () => session };
});
vi.mock("@/components/pwa/InstallAppBanner", () => ({ InstallAppBanner: () => null }));
// O sino do shell também lê `myNotifications`; aqui o foco é a leitura da página.
vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/lib/push", () => ({
  registerServiceWorker: () => Promise.resolve(),
  syncPushOnStart: () => Promise.resolve(),
  getSubscription: async () => null,
  isServerRevoked: async () => false,
  pushCapabilities: () => ({ hasNotification: true, hasServiceWorker: true, hasPushManager: true }),
  currentPermission: () => "default",
  currentPlatform: () => ({ isIos: false, isAndroid: true, isIosSafari: false }),
  isStandaloneDisplay: () => false,
  canCoordinatePush: () => true,
  enablePush: async () => ({ ok: true }),
  disablePush: async () => ({ status: "none" }),
}));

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
import { AppFrame } from "@/components/AppFrame";

/** A moldura é compartilhada (app/(app)/layout.tsx): o teste replica o layout em volta da página. */
const renderPage = () => render(<AppFrame><AvisosPage /></AppFrame>);

beforeEach(() => {
  push.mockReset();
  api.readAllNotifications.mockClear();
  api.readNotification.mockClear();
  api.myNotifications.mockReset();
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
  it("é uma subpágina: sem cabeçalho do app nem barra inferior", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "AVISOS" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Voltar" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Principal" })).toBeNull();
    expect(screen.queryByText("Futebol Atemporal")).toBeNull();
  });

  it("agrupa por período, mostra o contador e o card de push", async () => {
    renderPage();
    expect(await screen.findByText("Times sorteados")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Últimas 24 horas" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Anteriores" })).toBeTruthy();
    expect(screen.getByText("1 NÃO LIDO")).toBeTruthy();
    expect(await screen.findByText("Desativado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ativar notificações" })).toBeTruthy();
  });

  it("Push desligado no servidor: selo Indisponível, texto Desligado no servidor e nenhum botão", async () => {
    api.myNotifications.mockResolvedValue({
      items: [item("a", "Times sorteados", 4, false)],
      unreadCount: 1,
      nextCursor: null,
      push: { mode: "Disabled", keyId: null },
      devices: [],
    });
    renderPage();

    expect(await screen.findByText("Indisponível")).toBeTruthy();
    expect(screen.getByText("Desligado no servidor")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Avisos no celular" }).dataset.state).toBe("unavailable");
    expect(screen.queryByRole("button", { name: "Ativar notificações" })).toBeNull();
  });

  it("Destaque de não lido: fundo dourado tingido, ícone em círculo contornado e ponto dourado à direita", async () => {
    api.myNotifications.mockResolvedValue({
      items: [item("a", "🎨 Times sorteados", 4, false), item("b", "⚽ Lista da pelada liberada", 10, false), item("c", "🏆 Pelada encerrada", 20, false)],
      unreadCount: 3,
      nextCursor: null,
      push: { mode: "Simulator", keyId: "k" },
      devices: [],
    });
    renderPage();

    for (const title of ["Times sorteados", "Lista da pelada liberada", "Pelada encerrada"]) {
      const card = (await screen.findByText(title)).closest("button")!;
      expect(card.dataset.unread).toBe("true");
      expect(card.className.split(" ")).toContain("bg-selected");
      expect(within(card).getByRole("img", { name: "Não lida" })).toBeTruthy();
      const circle = card.querySelector("span > svg")!.parentElement!;
      expect(circle.className).toContain("border-action/40");
      expect(circle.className).toContain("bg-selected");
      expect(circle.className).toContain("text-fg-brand");
    }
    const counter = screen.getByText("3 NÃO LIDOS");
    expect(counter.closest("section")?.textContent).toContain("Últimas 24 horas");
  });

  it("Marcar lidas chama a API, zera o contador e remove o destaque de não lido", async () => {
    renderPage();
    await screen.findByText("Times sorteados");
    fireEvent.click(screen.getByRole("button", { name: "Marcar lidas" }));
    await waitFor(() => expect(api.readAllNotifications).toHaveBeenCalledWith("g1"));
    expect(await screen.findByText("Tudo lido")).toBeTruthy();
    expect(screen.queryAllByRole("img", { name: "Não lida" })).toHaveLength(0);
    expect(screen.getByText("Times sorteados").closest("button")?.dataset.unread).toBeUndefined();
    expect(screen.getByRole("button", { name: "Marcar lidas" })).toHaveProperty("disabled", true);
  });

  it("tocar no aviso marca como lido e abre o destino", async () => {
    renderPage();
    fireEvent.click(await screen.findByText("Times sorteados"));
    expect(api.readNotification).toHaveBeenCalledWith("a");
    expect(push).toHaveBeenCalledWith("/partida");
  });

  it("falha na leitura mostra aviso e Tentar de novo recarrega só a leitura", async () => {
    let resolveRetry: (value: unknown) => void = () => undefined;
    const pending = new Promise<unknown>((resolve) => {
      resolveRetry = resolve;
    });
    api.myNotifications
      .mockRejectedValueOnce(new Error("A API demorou para responder. Tente de novo."))
      .mockReturnValueOnce(pending);
    renderPage();

    expect(await screen.findByText("A API demorou para responder. Tente de novo.")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Carregando avisos" })).toBeNull();

    const retry = screen.getByRole("button", { name: "Tentar de novo" });
    fireEvent.click(retry);
    await waitFor(() => expect(retry.getAttribute("aria-busy")).toBe("true"));
    expect(api.readAllNotifications).not.toHaveBeenCalled();
    expect(api.readNotification).not.toHaveBeenCalled();

    resolveRetry({
      items: [item("a", "Times sorteados", 4, false)],
      unreadCount: 1,
      nextCursor: null,
      push: { mode: "Simulator", keyId: "k" },
      devices: [],
    });
    expect(await screen.findByText("Times sorteados")).toBeTruthy();
    expect(api.myNotifications).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });

  it("falha ao marcar lidas não vira erro de leitura nem oferece Tentar de novo", async () => {
    api.readAllNotifications.mockRejectedValueOnce(new Error("Falha ao marcar."));
    renderPage();
    await screen.findByText("Times sorteados");

    fireEvent.click(screen.getByRole("button", { name: "Marcar lidas" }));

    expect(await screen.findByText("Falha ao marcar.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(screen.getByText("Times sorteados")).toBeTruthy();
    expect(api.myNotifications).toHaveBeenCalledTimes(1);
  });

  it("sem avisos mostra o estado vazio", async () => {
    api.myNotifications.mockResolvedValue({ items: [], unreadCount: 0, nextCursor: null, push: { mode: "Simulator", keyId: "k" }, devices: [] });
    renderPage();
    expect(await screen.findByText("Nenhum aviso ainda")).toBeTruthy();
  });
});
