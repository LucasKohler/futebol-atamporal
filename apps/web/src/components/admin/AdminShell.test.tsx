// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/admin/elenco";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/useSession", () => ({
  useSession: () => ({
    user: { id: "u1", displayName: "Lucas 7", memberships: [] },
    group: { id: "g1" },
    loading: false,
    isAdmin: true,
  }),
}));
// O foco aqui é a moldura do admin; o AppShell tem teste próprio.
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { AdminShell } from "./AdminShell";
import { StatusBadge } from "./AdminCard";

/** A está antes de B no documento (o que a leitura em sequência e o teste de ordem enxergam). */
const comesBefore = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

afterEach(cleanup);
beforeEach(() => {
  pathname = "/admin/elenco";
});

describe("AdminShell (app-navigation)", () => {
  it("Chips depois do título", () => {
    render(
      <AdminShell moduleId="elenco" title="Elenco & Notas" description="Busque um jogador para editar apelido, notas de linha e goleiro e vínculo.">
        <p>conteúdo</p>
      </AdminShell>,
    );

    const trail = screen.getByRole("navigation", { name: "Trilha" });
    const title = screen.getByRole("heading", { name: "ELENCO & NOTAS" });
    const description = screen.getByText(/Busque um jogador/);
    const chips = screen.getByRole("navigation", { name: "Módulos do admin" });

    expect(comesBefore(trail, title)).toBe(true);
    expect(comesBefore(title, description)).toBe(true);
    expect(comesBefore(description, chips)).toBe(true);

    // Chips gerados do registro atual, sem ícone.
    expect(within(chips).getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Central",
      "Lista & Presença",
      "Sorteio 3 Cores",
      "Súmula do dia",
      "Elenco & Notas",
      "Mensalidades & Pix",
      "Notificações",
    ]);
    expect(chips.querySelectorAll("svg")).toHaveLength(0);

    // Quebram linha (flex-wrap), sem rolagem horizontal.
    const list = chips.querySelector("ul")!;
    expect(list.className).toContain("flex-wrap");
    expect(chips.className).not.toContain("overflow-x-auto");

    // Ativo com o dourado do Stitch (fundo tingido, borda e texto dourados).
    const active = within(chips).getByRole("link", { name: "Elenco & Notas" });
    expect(active.getAttribute("aria-current")).toBe("page");
    expect(active.className).toContain("border-action/40");
    expect(active.className).toContain("bg-selected");
    expect(active.className).toContain("text-fg-brand");
  });

  it("Etapa do dia na trilha", () => {
    render(
      <AdminShell
        moduleId="sorteio"
        title="Sorteio 3 Cores"
        stage={{ step: 2, label: "Sorteio", badge: <StatusBadge tone="success">Confirmado</StatusBadge> }}
      >
        <p>conteúdo</p>
      </AdminShell>,
    );

    const trail = screen.getByRole("navigation", { name: "Trilha" });
    expect(trail.textContent).toContain("ETAPA 2 DE 4 · SORTEIO");
    expect(within(trail).getByText("Confirmado")).toBeTruthy();
    expect(within(trail).getByRole("link", { name: "Admin" }).getAttribute("href")).toBe("/admin");

    // A etapa substitui a trilha comum e não mostra os chips do Stitch.
    expect(comesBefore(trail, screen.getByRole("heading", { name: "SORTEIO 3 CORES" }))).toBe(true);
    expect(screen.queryByRole("navigation", { name: "Módulos do admin" })).toBeNull();
  });

  it("Voltar à Central pela trilha", () => {
    render(
      <AdminShell moduleId="elenco" title="Elenco & Notas">
        <p>conteúdo</p>
      </AdminShell>,
    );

    const trail = screen.getByRole("navigation", { name: "Trilha" });
    expect(within(trail).getByRole("link", { name: "Admin" }).getAttribute("href")).toBe("/admin");
    expect(trail.textContent).toContain("Elenco & Notas");
  });

  it("módulo por rota quando o id da página é legado", () => {
    // /admin/mensalistas usa moduleId="mensalistas" no page; o registro conhece "mensalidades".
    pathname = "/admin/mensalistas";
    render(
      <AdminShell moduleId="mensalistas" title="Mensalidades & Pix">
        <p>conteúdo</p>
      </AdminShell>,
    );

    expect(screen.getByRole("navigation", { name: "Trilha" }).textContent).toContain("Mensalidades & Pix");
    const active = within(screen.getByRole("navigation", { name: "Módulos do admin" })).getByRole("link", { name: "Mensalidades & Pix" });
    expect(active.getAttribute("aria-current")).toBe("page");
  });

  it("hideNav esconde a trilha e os chips da Central", () => {
    render(
      <AdminShell title="Central do admin" hideNav>
        <p>conteúdo</p>
      </AdminShell>,
    );

    expect(screen.queryByRole("navigation", { name: "Trilha" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Módulos do admin" })).toBeNull();
    expect(screen.getByRole("heading", { name: "CENTRAL DO ADMIN" })).toBeTruthy();
  });
});
