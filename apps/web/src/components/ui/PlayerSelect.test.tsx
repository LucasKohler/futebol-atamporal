// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlayerSelect, type PlayerOption } from "./PlayerSelect";

afterEach(cleanup);

const OPTIONS: PlayerOption[] = [
  { id: "ana", name: "Ana Paula", photoUrl: "/ana.png", teamColor: "Verde", teamName: "Time Verde", subtitle: "3 gols" },
  { id: "beto", name: "Beto Silva", teamColor: "Vermelho", teamName: "Time Vermelho", subtitle: "2 defesas" },
  { id: "caio", name: "Caio", teamColor: "Preto", teamName: "Time Preto" },
];

function SingleHarness({
  onChange = () => {},
  initial = "",
}: {
  onChange?: (value: string) => void;
  initial?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <PlayerSelect
      mode="single"
      label="Prêmio"
      placeholder="Escolha o jogador"
      emptyLabel="Sem prêmio"
      options={OPTIONS}
      value={value}
      onChange={(next) => {
        onChange(next);
        setValue(next);
      }}
    />
  );
}

function MultiHarness({
  onChange = () => {},
  initial = [],
}: {
  onChange?: (value: string[]) => void;
  initial?: string[];
}) {
  const [value, setValue] = useState(initial);
  return (
    <PlayerSelect
      mode="multi"
      label="Prêmio"
      placeholder="Escolha os jogadores"
      emptyLabel="Sem prêmio"
      options={OPTIONS}
      value={value}
      onChange={(next) => {
        onChange(next);
        setValue(next);
      }}
    />
  );
}

describe("PlayerSelect modo single", () => {
  it("abre o listbox em portal, mostra foto/iniciais e bolinha com sr-only sem texto redundante", () => {
    render(<SingleHarness />);

    const trigger = screen.getByRole("button", { name: /Prêmio: Escolha o jogador/ });
    expect(trigger.getAttribute("aria-haspopup")).toBe("listbox");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const listbox = screen.getByRole("listbox");
    expect(listbox.parentElement).toBe(document.body);
    expect(listbox.className).toContain("fixed");
    expect(listbox.className).toContain("z-50");
    expect(listbox.getAttribute("aria-multiselectable")).toBe("false");

    const ana = within(listbox).getByRole("option", { name: /Ana Paula/ });
    const img = ana.querySelector("img");
    expect(img).toBeTruthy();
    expect(img?.getAttribute("alt")).toBe("");
    expect(img?.className).toContain("object-cover");
    expect(within(ana).getByText("3 gols").className).toContain("text-caption");
    expect(within(ana).getByText("3 gols").className).toContain("text-fg-secondary");
    expect(ana.querySelector("[data-team-dot]")).toBeTruthy();
    expect(within(ana).getByText("Verde", { selector: ".sr-only" })).toBeTruthy();
    expect(screen.queryByText("(Verde)")).toBeNull();

    const beto = within(listbox).getByRole("option", { name: /Beto Silva/ });
    expect(beto.querySelector("img")).toBeNull();
    expect(within(beto).getByText("BS")).toBeTruthy();
    expect(within(beto).getByText("Vermelho", { selector: ".sr-only" })).toBeTruthy();
    expect(screen.queryByText("(Vermelho)")).toBeNull();
  });

  it("seleciona um jogador, atualiza o gatilho e fecha o painel automaticamente", () => {
    const onChange = vi.fn();
    render(<SingleHarness onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: /Prêmio: Escolha o jogador/ }));
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Ana Paula/ }));

    expect(onChange).toHaveBeenCalledWith("ana");
    expect(screen.queryByRole("listbox")).toBeNull();

    const updated = screen.getByRole("button", { name: /Prêmio: Ana Paula/ });
    expect(updated.getAttribute("aria-expanded")).toBe("false");
    expect(updated.textContent).toContain("Ana Paula");
    expect(updated.querySelector("img")?.getAttribute("src")).toBe("/ana.png");
    expect(updated.querySelector("[data-team-dot]")).toBeTruthy();
    expect(within(updated).getByText("Verde", { selector: ".sr-only" })).toBeTruthy();
  });

  it("oferece a opção emptyLabel para limpar o valor", () => {
    const onChange = vi.fn();
    render(<SingleHarness initial="ana" onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: /Prêmio: Ana Paula/ }));
    const listbox = screen.getByRole("listbox");
    const clear = within(listbox).getByRole("option", { name: "Sem prêmio" });
    expect(clear.getAttribute("aria-selected")).toBe("false");

    fireEvent.click(clear);

    expect(onChange).toHaveBeenCalledWith("");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("button", { name: /Prêmio: Escolha o jogador/ })).toBeTruthy();
  });
});

describe("PlayerSelect modo multi", () => {
  it("mantém o painel aberto ao marcar, mostra chips e permite desmarcar e limpar para Sem prêmio", () => {
    const onChange = vi.fn();
    render(<MultiHarness onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: /Prêmio: Sem prêmio/ }));
    let listbox = screen.getByRole("listbox");
    expect(listbox.getAttribute("aria-multiselectable")).toBe("true");

    fireEvent.click(within(listbox).getByRole("option", { name: /Ana Paula/ }));
    expect(onChange).toHaveBeenLastCalledWith(["ana"]);
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(within(screen.getByRole("listbox")).getByRole("option", { name: /Ana Paula/ }).getAttribute("aria-selected")).toBe("true");

    listbox = screen.getByRole("listbox");
    fireEvent.click(within(listbox).getByRole("option", { name: /Beto Silva/ }));
    expect(onChange).toHaveBeenLastCalledWith(["ana", "beto"]);
    expect(screen.getByRole("listbox")).toBeTruthy();

    const betoOption = within(screen.getByRole("listbox")).getByRole("option", { name: /Beto Silva/ });
    expect(betoOption.getAttribute("aria-selected")).toBe("true");
    expect(betoOption.className).toContain("bg-selected");
    expect(betoOption.className).toContain("border-action-primary");
    expect(betoOption.querySelector('[data-icon="check"]')).toBeTruthy();

    let trigger = screen.getByRole("button", { name: /Prêmio: Ana Paula, Beto Silva/ });
    expect(trigger.querySelectorAll("[data-chip]")).toHaveLength(2);
    expect(within(trigger).getByText("Ana Paula")).toBeTruthy();
    expect(within(trigger).getByText("Beto Silva")).toBeTruthy();

    fireEvent.click(within(trigger).getByRole("button", { name: "Remover Ana Paula" }));
    expect(onChange).toHaveBeenLastCalledWith(["beto"]);
    expect(screen.getByRole("listbox")).toBeTruthy();
    trigger = screen.getByRole("button", { name: /Prêmio: Beto Silva/ });
    expect(trigger.querySelectorAll("[data-chip]")).toHaveLength(1);
    expect(within(screen.getByRole("listbox")).getByRole("option", { name: /Ana Paula/ }).getAttribute("aria-selected")).toBe("false");

    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Beto Silva/ }));
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Prêmio: Sem prêmio/ })).toBeTruthy();

    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Ana Paula/ }));
    expect(onChange).toHaveBeenLastCalledWith(["ana"]);
    listbox = screen.getByRole("listbox");
    const clear = within(listbox).getByRole("option", { name: "Sem prêmio" });
    expect(clear.getAttribute("aria-selected")).toBe("false");

    fireEvent.click(clear);
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Prêmio: Sem prêmio/ })).toBeTruthy();
  });
});

describe("PlayerSelect teclado e fechamento", () => {
  it("navega com setas/Home/End, fecha com Escape devolvendo o foco e fecha ao clicar fora", () => {
    render(<SingleHarness />);
    const trigger = screen.getByRole("button", { name: /Prêmio: Escolha o jogador/ });
    fireEvent.click(trigger);

    const listbox = screen.getByRole("listbox");
    const options = within(listbox).getAllByRole("option");
    expect(document.activeElement).toBe(options[0]);

    fireEvent.keyDown(listbox, { key: "ArrowDown" });
    expect(document.activeElement).toBe(options[1]);
    fireEvent.keyDown(listbox, { key: "End" });
    expect(document.activeElement).toBe(options[options.length - 1]);
    fireEvent.keyDown(listbox, { key: "Home" });
    expect(document.activeElement).toBe(options[0]);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    expect(screen.getByRole("listbox")).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(trigger);
    expect(screen.getByRole("listbox")).toBeTruthy();
    fireEvent.click(document.body);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("desabilitado não abre o painel", () => {
    render(
      <PlayerSelect
        mode="single"
        label="Prêmio"
        options={OPTIONS}
        value=""
        onChange={() => {}}
        emptyLabel="Sem prêmio"
        disabled
      />,
    );
    const trigger = screen.getByRole("button", { name: /Prêmio: Sem prêmio/ });
    expect(trigger).toHaveProperty("disabled", true);
    fireEvent.click(trigger);
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
