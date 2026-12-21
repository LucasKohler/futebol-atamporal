// @vitest-environment jsdom
import { useState } from "react";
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

  it("Escape fecha só a folha do topo e Tab fica preso nela", () => {
    function NestedSheets() {
      const [parentOpen, setParentOpen] = useState(true);
      const [childOpen, setChildOpen] = useState(false);
      return (
        <>
          {parentOpen ? (
            <Sheet title="Folha pai" onClose={() => setParentOpen(false)}>
              <button type="button" onClick={() => setChildOpen(true)}>
                Abrir filha
              </button>
              {childOpen ? (
                <Sheet title="Folha filha" onClose={() => setChildOpen(false)}>
                  <button type="button">Ação filha</button>
                </Sheet>
              ) : null}
            </Sheet>
          ) : null}
        </>
      );
    }

    render(<NestedSheets />);
    const parent = screen.getByRole("dialog", { name: "Folha pai" });
    const openChild = within(parent).getByRole("button", { name: "Abrir filha" });
    openChild.focus();
    fireEvent.click(openChild);

    const child = screen.getByRole("dialog", { name: "Folha filha" });
    const childClose = within(child).getByRole("button", { name: "Fechar" });
    const childAction = within(child).getByRole("button", { name: "Ação filha" });

    childAction.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(childClose);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Folha filha" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Folha pai" })).toBeTruthy();
    expect(document.activeElement).toBe(openChild);
  });

  it("ao fechar a folha, o foco volta para o botão que a abriu", () => {
    function SingleSheet() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Abrir folha
          </button>
          {open ? (
            <Sheet title="Nova folha" onClose={() => setOpen(false)}>
              <button type="button">Confirmar</button>
            </Sheet>
          ) : null}
        </>
      );
    }

    render(<SingleSheet />);
    const trigger = screen.getByRole("button", { name: "Abrir folha" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Nova folha" });
    expect(document.activeElement).toBe(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Fechar" }));

    expect(screen.queryByRole("dialog", { name: "Nova folha" })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
