// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AdminLoading } from "./AdminLoading";

afterEach(cleanup);

describe("AdminLoading (app-performance)", () => {
  it("Skeleton em vez de texto de carregamento", () => {
    render(<AdminLoading />);
    const status = screen.getByRole("status", { name: "Carregando o painel" });

    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText(/Carregando/)).toBeNull();
    expect(status.querySelector(".animate-spin")).toBeNull();
    expect(status.querySelectorAll(".fa-skeleton").length).toBeGreaterThanOrEqual(4);
  });

  it("rótulo próprio fica só para leitor de tela", () => {
    render(<AdminLoading label="Carregando dias de pelada…" />);
    expect(screen.getByRole("status", { name: "Carregando dias de pelada…" })).toBeTruthy();
    expect(screen.queryByText(/Carregando dias/)).toBeNull();
  });
});
