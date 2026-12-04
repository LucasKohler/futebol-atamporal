// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/useSession", () => ({
  useSession: () => ({
    user: { id: "u1", displayName: "Lucas 7", memberships: [] },
    group: { id: "g1" },
    loading: false,
    isAdmin: false,
  }),
}));
vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => <button type="button">Avisos</button> }));
vi.mock("@/components/pwa/InstallAppBanner", () => ({ InstallAppBanner: () => null }));
vi.mock("@/lib/api", () => ({ api: { readNotification: vi.fn() } }));

import { AppShell } from "./AppShell";

beforeEach(() => {
  pathname = "/";
});
afterEach(cleanup);

describe("AppShell (app-navigation)", () => {
  it("cabeçalho com avatar de iniciais, logotipo e sino", () => {
    render(<AppShell>conteúdo</AppShell>);
    expect(screen.getByRole("link", { name: "Perfil de Lucas 7" }).textContent).toBe("L7");
    expect(screen.getByRole("link", { name: /Futebol\s*Atemporal/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Avisos" })).toBeTruthy();
  });

  it("4 itens; só o ativo tem aria-current e a cápsula vai até ele", () => {
    pathname = "/rankings";
    const { container } = render(<AppShell>x</AppShell>);
    const nav = screen.getByRole("navigation", { name: "Principal" });
    const links = Array.from(nav.querySelectorAll("a"));
    expect(links.map((a) => a.textContent)).toEqual(["Início", "Partida", "Rankings", "Perfil"]);
    expect(links.filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent)).toEqual(["Rankings"]);
    const capsule = container.querySelector<HTMLElement>("[data-nav-capsule]")!;
    expect(capsule.style.transform).toBe("translateX(200%)");
  });

  it("admin no sorteio mantém a barra com Partida ativa", () => {
    pathname = "/admin/sorteio";
    render(<AppShell>x</AppShell>);
    const current = screen.getByRole("navigation", { name: "Principal" }).querySelector('[aria-current="page"]');
    expect(current?.textContent).toBe("Partida");
  });

  it("faixa offline aparece e some com a conexão", () => {
    render(<AppShell>x</AppShell>);
    expect(screen.queryByText(/Sem conexão/)).toBeNull();
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByText(/Sem conexão/)).toBeTruthy();
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByText(/Sem conexão/)).toBeNull();
  });
});
