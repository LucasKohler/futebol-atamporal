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
  it("Sem chips de módulos", () => {
    render(
      <AdminShell moduleId="elenco" title="Elenco & Notas" description="Busque um jogador para editar apelido, notas de linha e goleiro e vínculo.">
        <p>conteúdo</p>
      </AdminShell>,
    );

    const trail = screen.getByRole("navigation", { name: "Trilha" });
    const title = screen.getByRole("heading", { name: "ELENCO & NOTAS" });
    const description = screen.getByText(/Busque um jogador/);

    expect(comesBefore(trail, title)).toBe(true);
    expect(comesBefore(title, description)).toBe(true);

    // A navegação entre módulos é a lista "MÓDULOS DO GRUPO" da Central.
    expect(screen.queryByRole("navigation", { name: "Módulos do admin" })).toBeNull();
    for (const label of ["Central", "Lista & Presença", "Sorteio 3 Cores", "Súmula do dia", "Mensalidades & Pix", "Notificações"]) {
      expect(screen.queryByRole("link", { name: label })).toBeNull();
    }

    // Só a trilha navegável: Admin → /admin.
    expect(within(trail).getAllByRole("link").map((link) => link.textContent?.trim())).toEqual(["Admin"]);
  });

  it("módulo sem descrição própria usa a descrição do catálogo", () => {
    pathname = "/admin/mensalistas";
    render(
      <AdminShell moduleId="mensalistas" title="Mensalidades & Pix">
        <p>conteúdo</p>
      </AdminShell>,
    );

    expect(screen.getByText("Diárias, baixas, devoluções e vínculos")).toBeTruthy();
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
    // Sem descrição própria, a etapa não herda a do catálogo.
    expect(screen.queryByText("Laranja, Vermelho e Verde equilibrados, trocas e escalação para o WhatsApp.")).toBeNull();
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

    const trail = screen.getByRole("navigation", { name: "Trilha" });
    expect(trail.textContent).toContain("Mensalidades & Pix");
    expect(within(trail).getByRole("link", { name: "Admin" }).getAttribute("href")).toBe("/admin");
    expect(screen.queryByRole("navigation", { name: "Módulos do admin" })).toBeNull();
  });

  it("hideNav esconde a trilha da Central", () => {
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
