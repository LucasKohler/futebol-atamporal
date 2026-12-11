// @vitest-environment jsdom
import { act } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INSTALL_DISMISS_KEY, dismissUntil } from "@/lib/notifications";
import { InstallAppBanner } from "./InstallAppBanner";

const h = vi.hoisted(() => ({
  install: { hasPrompt: true, promptResult: "accepted" as "accepted" | "dismissed" | "unavailable", listeners: [] as (() => void)[] },
  push: {
    standalone: false,
    platform: { isIos: false, isAndroid: false, isIosSafari: false },
  },
}));

vi.mock("@/lib/install", () => ({
  hasInstallPrompt: () => h.install.hasPrompt,
  onInstallPromptChange: (cb: () => void) => {
    h.install.listeners.push(cb);
    return () => {
      h.install.listeners = h.install.listeners.filter((l) => l !== cb);
    };
  },
  promptInstall: async () => h.install.promptResult,
}));

vi.mock("@/lib/push", () => ({
  currentPlatform: () => h.push.platform,
  isStandaloneDisplay: () => h.push.standalone,
}));

/** Chromium expõe `onbeforeinstallprompt`; o jsdom não, então o teste liga o marcador quando precisa. */
const enableInstallPromptSupport = () => {
  Object.defineProperty(window, "onbeforeinstallprompt", { value: null, configurable: true, writable: true });
};

const disableInstallPromptSupport = () => {
  delete (window as Window & { onbeforeinstallprompt?: unknown }).onbeforeinstallprompt;
};

/** O Node 25 traz um `localStorage` global indefinido que sombreia o do jsdom; o teste usa um mapa. */
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
}

/** A mesma seção é reaproveitada quando o prompt chega: o topo não muda entre os estados. */
const bannerBox = () => screen.getByRole("region", { name: "Instale o app" });

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  disableInstallPromptSupport();
  h.install.hasPrompt = true;
  h.install.promptResult = "accepted";
  h.install.listeners = [];
  h.push.standalone = false;
  h.push.platform = { isIos: false, isAndroid: false, isIosSafari: false };
});

afterEach(() => {
  cleanup();
  disableInstallPromptSupport();
  vi.unstubAllGlobals();
});

describe("Banner de instalação", () => {
  it("serve o convite estático no HTML: o hero já nasce na posição final", () => {
    const html = renderToString(<InstallAppBanner />);
    // O HTML não conhece dispensa/elegibilidade; o convite nasce visível e o script antes do paint
    // esconde para quem não deve vê-lo. Um slot invisível colapsaria e puxaria o hero depois.
    expect(html).toContain("data-install-banner");
    expect(html).toContain('data-install-banner-state="waiting"');
    expect(html).toContain("Abra o menu → Instalar app");
    // Antes da hidratação o React ainda não sabe a plataforma: as duas instruções nascem no DOM
    // (propriedade do React) e o CSS, pela classe que o script antes do paint põe no <html>,
    // mostra só a do Safari iOS ou só a de Chromium — nunca as duas, nunca a errada.
    expect(html).toContain("No iPhone: Compartilhar → Início");
    expect(html).toContain('data-install-support="chromium"');
    expect(html).toContain('data-install-support="ios"');
    expect(html).not.toContain("data-install-banner-placeholder");
  });

  it("compacto como o protótipo B: título e apoio visíveis, ação e fechar", async () => {
    render(<InstallAppBanner />);
    const banner = await screen.findByRole("region", { name: "Instale o app" });
    expect(banner.className).toContain("mb-4");
    expect(banner.className).toContain("min-h-[66px]");
    expect(screen.getByRole("heading", { name: "Instale o app" })).toBeTruthy();
    expect(screen.getByText("na tela inicial")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Instalar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Dispensar convite/ })).toBeTruthy();
    expect(screen.getByText("FA")).toBeTruthy();
  });

  it("usa o mínimo de toque de 44×44 px nos dois alvos", async () => {
    render(<InstallAppBanner />);
    await screen.findByRole("region", { name: "Instale o app" });
    for (const name of ["Instalar", /Dispensar convite/]) {
      const button = screen.getByRole("button", { name });
      expect(button.className).toContain("min-h-touch");
      expect(button.className).toContain("min-w-touch");
    }
  });

  it("Chromium sem evento: orientação no lugar do slot, sem slot vazio e sem chamada sem efeito", async () => {
    enableInstallPromptSupport();
    h.install.hasPrompt = false;
    const { container } = render(<InstallAppBanner />);

    const banner = await screen.findByRole("region", { name: "Instale o app" });
    expect(banner.getAttribute("data-install-banner-state")).toBe("waiting");
    expect(banner.className).toContain("min-h-[66px]");
    expect(screen.getByText("Abra o menu → Instalar app")).toBeTruthy();
    // As duas instruções convivem no estado `waiting`; sem a classe de iOS no <html>, o CSS
    // esconde a do Safari (a cobertura visual dessa troca é o e2e com o CSS real).
    expect(container.querySelector('[data-install-support="chromium"]')?.textContent).toBe("Abra o menu → Instalar app");
    expect(container.querySelector('[data-install-support="ios"]')?.textContent).toBe("No iPhone: Compartilhar → Início");
    // O apoio estático não é região viva: o status existe, mas vazio, até uma ação responder.
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");
    expect(status.contains(screen.getByText("Abra o menu → Instalar app"))).toBe(false);
    // Sem `beforeinstallprompt` não há "Instalar" que não faria nada; o fechar continua acionável.
    expect(screen.queryByRole("button", { name: "Instalar" })).toBeNull();
    expect(screen.getByRole("button", { name: /Dispensar convite/ })).toBeTruthy();
    expect(container.querySelector("[data-install-banner-placeholder]")).toBeNull();
  });

  it("evento tardio troca a orientação pela ação na mesma seção e na mesma altura, sem mover o hero", async () => {
    enableInstallPromptSupport();
    h.install.hasPrompt = false;
    render(<InstallAppBanner />);
    const before = await screen.findByRole("region", { name: "Instale o app" });
    expect(before.getAttribute("data-install-banner-state")).toBe("waiting");

    h.install.hasPrompt = true;
    act(() => {
      for (const listener of h.install.listeners) listener();
    });

    await waitFor(() => expect(bannerBox().getAttribute("data-install-banner-state")).toBe("prompt"));
    const after = bannerBox();
    // Mesmo nó do DOM = mesma caixa e mesmo topo; só o conteúdo interno muda.
    expect(after).toBe(before);
    expect(after.className).toContain("min-h-[66px]");
    expect(screen.getByRole("button", { name: "Instalar" })).toBeTruthy();
    expect(screen.queryByText("Abra o menu → Instalar app")).toBeNull();
    expect(screen.queryByText("No iPhone: Compartilhar → Início")).toBeNull();
  });

  it("não reserva espaço nem mostra orientação em navegador inelegível", async () => {
    h.install.hasPrompt = false;
    const { container } = render(<InstallAppBanner />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
    expect(document.querySelector("[data-install-banner-placeholder]")).toBeNull();
    expect(screen.queryByRole("region", { name: "Instale o app" })).toBeNull();
  });

  it("some no modo standalone sem renderizar banner nem slot", async () => {
    h.push.standalone = true;
    const { container } = render(<InstallAppBanner />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
    expect(document.querySelector("[data-install-banner-placeholder]")).toBeNull();
  });

  it("fechado, não aparece enquanto a dispensa estiver valendo e não pinta slot", async () => {
    window.localStorage.setItem(INSTALL_DISMISS_KEY, String(dismissUntil(Date.now())));
    const { container } = render(<InstallAppBanner />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
    expect(document.querySelector("[data-install-banner-placeholder]")).toBeNull();
  });

  it("depois da dispensa o banner e o slot somem na hora", async () => {
    render(<InstallAppBanner />);
    await screen.findByRole("region", { name: "Instale o app" });
    fireEvent.click(screen.getByRole("button", { name: /Dispensar convite/ }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Instale o app" })).toBeNull());
    expect(document.querySelector("[data-install-banner-placeholder]")).toBeNull();
    const days = (Number(window.localStorage.getItem(INSTALL_DISMISS_KEY)) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.99);
    expect(days).toBeLessThanOrEqual(14);
  });

  it("apoio estático não é região viva; a região de status nasce vazia e anuncia só a ação", async () => {
    render(<InstallAppBanner />);
    const banner = await screen.findByRole("region", { name: "Instale o app" });
    const support = screen.getByText("na tela inicial");
    expect(banner.contains(support)).toBe(true);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");
    expect(status.contains(support)).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Instalar" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Instalando…"));
    expect(banner.contains(screen.getByRole("status"))).toBe(true);
    expect(banner.querySelectorAll('[role="status"]').length).toBe(1);
    expect(banner.className).toContain("min-h-[66px]");
  });

  it("no iPhone sem prompt mostra o caminho do Safari", async () => {
    h.install.hasPrompt = false;
    h.push.platform = { isIos: true, isAndroid: false, isIosSafari: true };
    const { container } = render(<InstallAppBanner />);
    expect(await screen.findByText("No iPhone: Compartilhar → Início")).toBeTruthy();
    expect(bannerBox().getAttribute("data-install-banner-state")).toBe("ios-guide");
    // Depois da hidratação a instrução de Chromium nem fica no DOM escondida: sai do banner.
    expect(screen.queryByText("Abra o menu → Instalar app")).toBeNull();
    expect(container.querySelector('[data-install-support="chromium"]')).toBeNull();
    expect(screen.getByRole("heading", { name: "Instale o app" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Instalar" })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("a variante card não reserva o slot do banner", async () => {
    enableInstallPromptSupport();
    h.install.hasPrompt = false;
    const { container } = render(<InstallAppBanner variant="card" />);
    await waitFor(() => expect(screen.getByText("App no celular")).toBeTruthy());
    expect(container.querySelector("[data-install-banner-placeholder]")).toBeNull();
    expect(container.querySelector("[data-install-banner]")).toBeNull();
  });
});
