// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

// Sessão mutável: os testes trocam usuário/grupo para conferir a identidade do sino
// e simulam erro inicial, 401 e recuperação pela moldura compartilhada.
const session = vi.hoisted(() => ({
  user: { id: "u1", displayName: "Lucas 7", memberships: [] as unknown[] } as { id: string; displayName: string; memberships: unknown[] } | null,
  group: { id: "g1" },
  loading: false,
  isAdmin: false,
  error: null as string | null,
  refresh: vi.fn<() => Promise<void>>(),
}));
vi.mock("@/lib/useSession", () => ({ useSession: () => session }));

// O sino real busca a API; aqui o alvo é a moldura: conta as montagens e guarda o próprio contador.
const bell = vi.hoisted(() => ({ mounts: 0 }));
vi.mock("@/components/notifications/NotificationBell", async () => {
  const React = await import("react");
  return {
    NotificationBell: () => {
      const [unread] = React.useState(3);
      React.useEffect(() => {
        bell.mounts += 1;
      }, []);
      return React.createElement(
        "button",
        { type: "button", "aria-label": `Avisos, ${unread} não lidos`, "data-testid": "bell" },
        String(unread),
      );
    },
  };
});

import { AppFrame } from "./AppFrame";
import { ShellSlots } from "./ShellSlots";

const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");

beforeEach(() => {
  pathname = "/";
  bell.mounts = 0;
  session.user = { id: "u1", displayName: "Lucas 7", memberships: [] };
  session.group = { id: "g1" };
  session.loading = false;
  session.error = null;
  session.refresh.mockReset();
  session.refresh.mockResolvedValue(undefined);
});
afterEach(cleanup);

/** Troca de rota dentro da mesma moldura, como o App Router faz entre telas do grupo `(app)`. */
function go(view: ReturnType<typeof render>, to: string, content: React.ReactNode) {
  pathname = to;
  view.rerender(<AppFrame>{content}</AppFrame>);
}

/** Publica a ação da subpágina como Avisos faz, para o teste controlar quando a visita publica. */
function Publisher({ label }: { label: string }) {
  const [clicks, setClicks] = useState(0);
  return (
    <>
      <ShellSlots
        title="AVISOS"
        backHref="/"
        right={
          <button type="button" onClick={() => setClicks((n) => n + 1)}>
            {label}
          </button>
        }
      />
      <p>publicações: {clicks}</p>
    </>
  );
}

describe("Shell persistente entre telas (app-performance)", () => {
  it("Sino e cápsula sobrevivem à ida e volta da subpágina e ficam inacessíveis nela", () => {
    const view = render(
      <AppFrame>
        <p>Home</p>
      </AppFrame>,
    );
    const bellNode = view.container.querySelector<HTMLElement>('[data-testid="bell"]')!;
    const capsule = view.container.querySelector<HTMLElement>("[data-nav-capsule]")!;
    expect(bell.mounts).toBe(1);
    expect(bellNode.textContent).toBe("3");

    go(view, "/rankings", <p>Rankings</p>);
    expect(view.container.querySelector('[data-testid="bell"]')).toBe(bellNode);
    expect(view.container.querySelector("[data-nav-capsule]")).toBe(capsule);
    expect(capsule.style.transform).toBe("translateX(200%)");

    // Avisos: moldura padrão continua montada, mas hidden — sem layout, foco ou árvore acessível.
    go(view, "/avisos", <p>Avisos</p>);
    expect(view.container.querySelector('[data-testid="bell"]')).toBe(bellNode);
    expect(view.container.querySelector("[data-nav-capsule]")).toBe(capsule);
    expect(bellNode.closest("header")?.hasAttribute("hidden")).toBe(true);
    expect(capsule.closest("nav")?.hasAttribute("hidden")).toBe(true);
    expect(screen.queryByRole("button", { name: "Avisos, 3 não lidos" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Principal" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "AVISOS" })).toBeTruthy();
    expect(bell.mounts).toBe(1);

    // Volta à tela principal: mesmos nós, mesma contagem, cápsula no item ativo.
    go(view, "/", <p>Home de volta</p>);
    expect(view.container.querySelector('[data-testid="bell"]')).toBe(bellNode);
    expect(view.container.querySelector("[data-nav-capsule]")).toBe(capsule);
    expect(bell.mounts).toBe(1);
    expect(screen.getByRole("button", { name: "Avisos, 3 não lidos" })).toBe(bellNode);
    expect(bellNode.textContent).toBe("3");
    expect(capsule.style.transform).toBe("translateX(0%)");
  });

  it("Avisos é subpágina: título, voltar e ação publicada; sino e barra seguem acessíveis só fora", () => {
    pathname = "/avisos";
    render(
      <AppFrame>
        <Publisher label="Marcar lidas" />
      </AppFrame>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "AVISOS" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Voltar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Marcar lidas" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Principal" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Avisos, 3 não lidos" })).toBeNull();
  });

  it("Publicação vale só para a visita: revisitar sem publicador usa o fallback e não mostra ação antiga", () => {
    const view = render(
      <AppFrame>
        <Publisher label="Marcar lidas" />
      </AppFrame>,
    );
    go(view, "/avisos", <Publisher label="Marcar lidas" />);
    expect(screen.getByRole("button", { name: "Marcar lidas" })).toBeTruthy();

    // Sai para uma rota principal sem publicador.
    go(view, "/rankings", <p>Rankings</p>);
    expect(screen.queryByRole("button", { name: "Marcar lidas" })).toBeNull();

    // Revisita Avisos antes de a página publicar: título do fallback, sem a ação da visita anterior.
    go(view, "/avisos", <p>ainda sem publicador</p>);
    expect(screen.getByRole("heading", { level: 1, name: "AVISOS" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Marcar lidas" })).toBeNull();

    // A nova visita publica a própria ação.
    view.rerender(
      <AppFrame>
        <Publisher label="Marcar lidas" />
      </AppFrame>,
    );
    expect(screen.getByRole("button", { name: "Marcar lidas" })).toBeTruthy();
  });

  it("Sino sem provider de slots continua inerte (teste isolado de página)", () => {
    expect(() => render(<ShellSlots title="AVISOS" right={<button type="button">Marcar lidas</button>} />)).not.toThrow();
    expect(screen.queryByRole("button", { name: "Marcar lidas" })).toBeNull();
  });

  it("Sino recebe identidade nova quando usuário ou grupo muda (moldura duradoura)", () => {
    const view = render(
      <AppFrame>
        <p>Home</p>
      </AppFrame>,
    );
    expect(bell.mounts).toBe(1);

    session.user = { id: "u2", displayName: "Outra pessoa", memberships: [] };
    view.rerender(
      <AppFrame>
        <p>Home</p>
      </AppFrame>,
    );
    expect(bell.mounts).toBe(2);

    session.group = { id: "g2" };
    view.rerender(
      <AppFrame>
        <p>Home</p>
      </AppFrame>,
    );
    expect(bell.mounts).toBe(3);
  });

  it("Cápsula desliza: o mesmo elemento muda de posição com a transição de 200 ms", () => {
    const view = render(
      <AppFrame>
        <p>Home</p>
      </AppFrame>,
    );
    const capsule = view.container.querySelector<HTMLElement>("[data-nav-capsule]")!;
    expect(capsule.style.transform).toBe("translateX(0%)");

    go(view, "/perfil", <p>Perfil</p>);

    const moved = view.container.querySelector<HTMLElement>("[data-nav-capsule]")!;
    expect(moved).toBe(capsule);
    expect(moved.style.transform).toBe("translateX(300%)");
    expect(moved.className).toContain("fa-nav-capsule");
    // ui-motion: --duration-base = 200ms, usada pela transição da cápsula.
    expect(css).toMatch(/--duration-base:\s*200ms;/);
    expect(css).toMatch(/\.fa-nav-capsule\s*\{\s*transition:\s*transform var\(--duration-base\)/);
  });
});

describe("Recuperação de erro inicial de sessão na moldura compartilhada (6.1)", () => {
  it("fora da Home, erro de sessão sem usuário mantém a rota, oferece Tentar de novo, sinaliza a tentativa, chama refresh uma vez e volta a renderizar os filhos após sucesso", async () => {
    pathname = "/rankings";
    session.user = null;
    session.loading = false;
    session.error = "A API demorou para responder. Tente de novo.";
    let resolveRefresh!: (value: void) => void;
    const refreshAttempt = new Promise<void>((resolve) => {
      resolveRefresh = resolve;
    });
    session.refresh.mockReturnValue(refreshAttempt);

    const view = render(
      <AppFrame>
        <p>Conteúdo protegido</p>
      </AppFrame>,
    );

    // A rota autenticada não é trocada pelo /login nem fica só nos filhos: a moldura comum
    // mostra a recuperação no lugar do conteúdo enquanto não há usuário confirmado.
    expect(screen.queryByText("Conteúdo protegido")).toBeNull();
    const retry = screen.getByRole("button", { name: "Tentar de novo" });
    fireEvent.click(retry);

    // Uma única tentativa, sinalizada em voo no próprio botão.
    expect(session.refresh).toHaveBeenCalledTimes(1);
    expect(retry).toHaveProperty("disabled", true);
    expect(retry.getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText("Conteúdo protegido")).toBeNull();

    // O refresh conclui e a sessão publica usuário sem erro: os filhos voltam a renderizar.
    session.user = { id: "u1", displayName: "Lucas 7", memberships: [] };
    session.error = null;
    await act(async () => {
      resolveRefresh();
      await refreshAttempt;
    });
    view.rerender(
      <AppFrame>
        <p>Conteúdo protegido</p>
      </AppFrame>,
    );
    expect(screen.getByText("Conteúdo protegido")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(session.refresh).toHaveBeenCalledTimes(1);
  });

  it("em subpágina fora da Home, a moldura comum também oferece Tentar de novo em vez dos filhos", () => {
    pathname = "/admin/fila";
    session.user = null;
    session.loading = false;
    session.error = "A API demorou para responder. Tente de novo.";

    render(
      <AppFrame>
        <p>Conteúdo protegido</p>
      </AppFrame>,
    );

    expect(screen.queryByText("Conteúdo protegido")).toBeNull();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
    expect(session.refresh).not.toHaveBeenCalled();
  });

  it("na Home, erro de sessão sem usuário não duplica o Tentar de novo (a Home já tem o dela)", () => {
    pathname = "/";
    session.user = null;
    session.loading = false;
    session.error = "A API demorou para responder. Tente de novo.";

    render(
      <AppFrame>
        <p>Conteúdo da Home</p>
      </AppFrame>,
    );

    // A moldura deixa os filhos renderizarem: quem mostra a recuperação é a própria Home.
    expect(screen.getByText("Conteúdo da Home")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(session.refresh).not.toHaveBeenCalled();
  });

  it("401 real (sem usuário e sem erro) não vira Tentar de novo da moldura", () => {
    pathname = "/avisos";
    session.user = null;
    session.loading = false;
    session.error = null;

    render(
      <AppFrame>
        <p>Conteúdo protegido</p>
      </AppFrame>,
    );

    // Sessão confirmadamente anônima não é erro recuperável da moldura: os filhos renderizam
    // e o encaminhamento ao Login continua sendo o do `useSession` da página.
    expect(screen.getByText("Conteúdo protegido")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(session.refresh).not.toHaveBeenCalled();
  });
});
