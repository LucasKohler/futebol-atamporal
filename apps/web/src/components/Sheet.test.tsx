// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Sheet } from "./Sheet";

afterEach(cleanup);

describe("Sheet foco", () => {
  it("Tab a partir de elemento com tabindex=-1 dentro da folha vai ao primeiro tabulável e Shift+Tab ao último", () => {
    render(
      <Sheet title="Opções" onClose={() => {}}>
        <div tabIndex={-1} data-testid="opcao-focavel">
          Opção
        </div>
        <button type="button">Confirmar</button>
      </Sheet>,
    );
    const dialog = screen.getByRole("dialog", { name: "Opções" });
    const first = within(dialog).getByRole("button", { name: "Fechar" });
    const last = within(dialog).getByRole("button", { name: "Confirmar" });
    const option = screen.getByTestId("opcao-focavel");

    option.focus();
    expect(document.activeElement).toBe(option);
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    option.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });
});
