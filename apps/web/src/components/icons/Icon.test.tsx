// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Icon } from "./Icon";
import { ICON_PATHS } from "./iconPaths";

afterEach(cleanup);

describe("Icon (Material Symbols Outlined inline)", () => {
  it("decorativo por padrão: aria-hidden e tamanho reservado de 20 px", () => {
    const { container } = render(<Icon name="home" />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("width")).toBe("20");
    expect(svg.getAttribute("height")).toBe("20");
    expect(svg.querySelector("path")!.getAttribute("d")).toBe(ICON_PATHS.home);
  });

  it("com label vira imagem acessível", () => {
    const { getByRole } = render(<Icon name="notifications" label="Avisos" />);
    expect(getByRole("img", { name: "Avisos" })).toBeTruthy();
  });

  it("filled usa a versão preenchida quando existe e cai na de linha quando não", () => {
    const { container, rerender } = render(<Icon name="home" filled />);
    expect(container.querySelector("path")!.getAttribute("d")).toBe(ICON_PATHS["home-fill"]);
    rerender(<Icon name="shuffle" filled />);
    expect(container.querySelector("path")!.getAttribute("d")).toBe(ICON_PATHS.shuffle);
  });

  it("todos os ícones usados nas telas de referência existem", () => {
    for (const n of ["sports_soccer", "leaderboard", "person", "qr_code_2", "emoji_events", "undo", "swap_vert", "wifi_off"])
      expect(ICON_PATHS).toHaveProperty(n);
  });
});
