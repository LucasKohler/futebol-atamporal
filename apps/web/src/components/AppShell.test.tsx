// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/";
const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => router }));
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
vi.mock("@/lib/api", () => ({ api: { readNotification: vi.fn(() => Promise.resolve()) } }));

import { api } from "@/lib/api";
import { AppShell, resetInternalNavigation } from "./AppShell";

/** Testa o voltar com e sem histórico do app (jsdom começa com length 1). */
function setHistoryLength(length: number) {
  Object.defineProperty(window.history, "length", { configurable: true, get: () => length });
}

beforeEach(() => {
  pathname = "/";
  router.push.mockClear();
  router.replace.mockClear();
  router.back.mockClear();
  vi.mocked(api.readNotification).mockClear();
});
afterEach(() => {
  delete (window.history as unknown as Record<string, unknown>).length;
  window.history.replaceState(null, "", "/");
  resetInternalNavigation();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
  cleanup();
});

describe("AppShell voltar em carregamento novo (app-navigation)", () => {
  // Primeiro AppShell montado nesta suíte: equivale a abrir a subpágina direto por link externo ou
  // push, sem nenhuma navegação interna anterior — o histórico do navegador pode ter outras páginas.
  it("Voltar vindo de fora do app com histórico do navegador cai na rota pai, sem sair do app", async () => {
    setHistoryLength(4);
    pathname = "/admin/aberturas";
    render(<AppShell variant="subpage" title="Aberturas da lista" backHref="/partida">x</AppShell>);
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(router.replace).toHaveBeenCalledWith("/partida");
    expect(router.back).not.toHaveBeenCalled();
  });
});

describe("AppShell (app-navigation)", () => {
  it("cabeçalho com avatar de iniciais, logotipo e sino", () => {
    render(<AppShell>conteúdo</AppShell>);
    expect(screen.getByRole("link", { name: "Perfil de Lucas 7" }).textContent).toBe("L7");
    expect(screen.getByRole("link", { name: /Futebol\s*Atemporal/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Avisos" })).toBeTruthy();
  });

  it("Logotipo à esquerda: logo logo após o avatar, sino na outra ponta", () => {
    render(<AppShell>x</AppShell>);
    const header = screen.getByRole("banner");
    const brand = header.querySelector<HTMLElement>("[data-shell-brand]")!;
    const avatar = screen.getByRole("link", { name: "Perfil de Lucas 7" });
    const logo = screen.getByRole("link", { name: /Futebol\s*Atemporal/i });
    // O grupo da marca é o primeiro filho da linha (início do cabeçalho) e começa pelo avatar.
    expect(brand.parentElement?.firstElementChild).toBe(brand);
    expect(brand.firstElementChild).toBe(avatar);
    expect(brand.lastElementChild).toBe(logo);
    // O sino é o último item da linha: empurra a marca para a esquerda em vez de centralizá-la.
    expect(brand.parentElement?.lastElementChild?.textContent).toBe("Avisos");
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

  it("Central do admin ativa Partida e Início não tem aria-current", () => {
    pathname = "/admin";
    render(<AppShell>x</AppShell>);
    const nav = screen.getByRole("navigation", { name: "Principal" });
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe("Partida");
    expect(Array.from(nav.querySelectorAll("a")).find((a) => a.textContent === "Início")?.getAttribute("aria-current")).toBeNull();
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

describe("AppShell modo subpage (app-navigation)", () => {
  it("Sem barra inferior: só o cabeçalho de voltar, título e slot à direita", () => {
    render(
      <AppShell variant="subpage" title="Avisos" backHref="/admin" right={<button type="button">Marcar lidas</button>}>
        conteúdo
      </AppShell>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Avisos" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Voltar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Marcar lidas" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Principal" })).toBeNull();
    // Sem o cabeçalho do app: nada de avatar, logotipo ou sino.
    expect(screen.queryByRole("link", { name: /Perfil de/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Futebol\s*Atemporal/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Avisos" })).toBeNull();
    expect(screen.getByText("conteúdo")).toBeTruthy();
  });

  it("Voltar da subpágina cai na rota pai sem histórico (link direto ou push)", async () => {
    setHistoryLength(1);
    render(<AppShell variant="subpage" title="Reordenar fila" backHref="/admin/fila">x</AppShell>);
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(router.replace).toHaveBeenCalledWith("/admin/fila");
    expect(router.back).not.toHaveBeenCalled();
  });

  it("Voltar da subpágina usa o histórico do app quando houve navegação interna", async () => {
    setHistoryLength(4);
    pathname = "/";
    const view = render(<AppShell>x</AppShell>);
    // Navegação interna anterior (ex.: Início → Reordenar fila) mantém uma entrada do app para voltar.
    pathname = "/admin/fila";
    view.rerender(<AppShell>x</AppShell>);
    view.rerender(<AppShell variant="subpage" title="Reordenar fila" backHref="/admin/fila">x</AppShell>);
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("Voltar após sair do app e voltar por link direto na mesma aba cai na rota pai", async () => {
    setHistoryLength(5);
    pathname = "/";
    const view = render(<AppShell>x</AppShell>);
    view.unmount();
    // Home → site externo → link direto para /avisos: carregamento novo vindo de fora do app.
    resetInternalNavigation();
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "navigate" }] as unknown as PerformanceEntryList);
    vi.spyOn(document, "referrer", "get").mockReturnValue("https://www.google.com/");
    pathname = "/avisos";
    render(<AppShell variant="subpage" title="Avisos" backHref="/">x</AppShell>);
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(router.replace).toHaveBeenCalledWith("/");
    expect(router.back).not.toHaveBeenCalled();
  });

  it("Voltar após recarregar a subpágina continua voltando pelo histórico do app", async () => {
    setHistoryLength(4);
    pathname = "/admin";
    render(<AppShell>x</AppShell>).unmount();
    // Central → Aberturas → recarga (puxar para atualizar): a marca da aba continua valendo.
    resetInternalNavigation();
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "reload" }] as unknown as PerformanceEntryList);
    pathname = "/admin/aberturas";
    render(<AppShell variant="subpage" title="Aberturas da lista" backHref="/partida">x</AppShell>);
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("Voltar após link externo direto e recarga da subpágina cai na rota pai", async () => {
    setHistoryLength(6);
    pathname = "/";
    render(<AppShell>x</AppShell>).unmount();
    // Home → site externo → link direto para Aberturas: carga nova vinda de fora do app.
    resetInternalNavigation();
    const entries = vi.spyOn(performance, "getEntriesByType");
    entries.mockReturnValue([{ type: "navigate" }] as unknown as PerformanceEntryList);
    vi.spyOn(document, "referrer", "get").mockReturnValue("https://www.google.com/");
    pathname = "/admin/aberturas";
    render(<AppShell variant="subpage" title="Aberturas da lista" backHref="/partida">x</AppShell>).unmount();
    // Recarga da subpágina: nova carga, mas a entrada anterior do histórico continua sendo o site externo.
    resetInternalNavigation();
    entries.mockReturnValue([{ type: "reload" }] as unknown as PerformanceEntryList);
    render(<AppShell variant="subpage" title="Aberturas da lista" backHref="/partida">x</AppShell>);
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(router.replace).toHaveBeenCalledWith("/partida");
    expect(router.back).not.toHaveBeenCalled();
  });

  it("Voltar com referrer de outra origem na mesma máquina (porta parecida) cai na rota pai", async () => {
    setHistoryLength(4);
    pathname = "/";
    render(<AppShell>x</AppShell>).unmount();
    // A marca da aba vem da Home; esta carga nova veio de outro site cuja URL só começa igual.
    resetInternalNavigation();
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "navigate" }] as unknown as PerformanceEntryList);
    vi.spyOn(document, "referrer", "get").mockReturnValue(`${window.location.origin}1/`);
    pathname = "/admin/aberturas";
    render(<AppShell variant="subpage" title="Aberturas da lista" backHref="/partida">x</AppShell>);
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(router.replace).toHaveBeenCalledWith("/partida");
    expect(router.back).not.toHaveBeenCalled();
  });

  it("Voltar com referrer de domínio que só compartilha o prefixo cai na rota pai", async () => {
    setHistoryLength(4);
    pathname = "/";
    render(<AppShell>x</AppShell>).unmount();
    // A marca da aba vem da Home; o referrer tem a origem do app como prefixo, mas é outro domínio.
    resetInternalNavigation();
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "navigate" }] as unknown as PerformanceEntryList);
    vi.spyOn(document, "referrer", "get").mockReturnValue(`${window.location.origin}.evil.com/`);
    pathname = "/admin/aberturas";
    render(<AppShell variant="subpage" title="Aberturas da lista" backHref="/partida">x</AppShell>);
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(router.replace).toHaveBeenCalledWith("/partida");
    expect(router.back).not.toHaveBeenCalled();
  });

  it("mantém o banner offline no modo subpage", () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    render(<AppShell variant="subpage" title="Avisos">x</AppShell>);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByText(/Sem conexão/)).toBeTruthy();
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
  });

  it("mantém o tratamento de ?n= no modo subpage", async () => {
    const id = "123e4567-e89b-12d3-a456-426614174000";
    window.history.replaceState(null, "", `/avisos?n=${id}`);
    render(<AppShell variant="subpage" title="Avisos">x</AppShell>);
    await waitFor(() => expect(api.readNotification).toHaveBeenCalledWith(id));
    expect(window.location.search).toBe("");
  });
});
