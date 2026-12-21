// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlayerSelect, type PlayerOption } from "./PlayerSelect";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const OPTIONS: PlayerOption[] = [
  { id: "ana", name: "Ana Paula", photoUrl: "/ana.png", teamColor: "Verde", teamName: "Time Verde", subtitle: "3 gols" },
  { id: "beto", name: "Beto Silva", teamColor: "Vermelho", teamName: "Time Vermelho", subtitle: "2 defesas", isGoalkeeper: true },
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
  maxSelections,
}: {
  onChange?: (value: string[]) => void;
  initial?: string[];
  maxSelections?: number;
}) {
  const [value, setValue] = useState(initial);
  return (
    <PlayerSelect
      mode="multi"
      label="Prêmio"
      placeholder="Escolha os jogadores"
      emptyLabel="Sem prêmio"
      maxSelections={maxSelections}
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
  it("abre a folha agrupada por time com foto/iniciais, bolinha sr-only e escolhe fechando", () => {
    render(<SingleHarness />);

    const trigger = screen.getByRole("combobox", { name: "Prêmio" });
    expect(trigger.getAttribute("aria-haspopup")).toBe("listbox");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.textContent).toContain("Escolha o jogador");

    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Prêmio" });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-controls")).toBe(within(dialog).getByRole("listbox").id);
    expect(within(dialog).getByPlaceholderText("Buscar jogador")).toBeTruthy();

    const header = within(dialog).getByText("Time Verde");
    expect(header.className).toContain("uppercase");
    expect(header.parentElement?.querySelector("[data-team-dot]")).toBeTruthy();

    const ana = within(dialog).getByRole("option", { name: /Ana Paula/ });
    const img = ana.querySelector("img");
    expect(img).toBeTruthy();
    expect(img?.getAttribute("alt")).toBe("");
    expect(img?.className).toContain("object-cover");
    expect(within(ana).getByText("3 gols").className).toContain("text-caption");
    expect(within(ana).getByText("3 gols").className).toContain("text-fg-secondary");
    expect(ana.querySelector("[data-team-dot]")).toBeTruthy();
    expect(within(ana).getByText("Verde", { selector: ".sr-only" })).toBeTruthy();
    expect(within(dialog).queryByText("(Verde)")).toBeNull();

    const beto = within(dialog).getByRole("option", { name: /Beto Silva/ });
    expect(beto.querySelector("img")).toBeNull();
    expect(within(beto).getByText("BS")).toBeTruthy();
    expect(beto.querySelector('[data-icon="sports_handball"]')).toBeTruthy();
    expect(within(beto).getByText("Vermelho", { selector: ".sr-only" })).toBeTruthy();

    const caio = within(dialog).getByRole("option", { name: /Caio/ });
    expect(within(caio).getByText("C")).toBeTruthy();

    fireEvent.click(ana);

    expect(screen.queryByRole("dialog")).toBeNull();
    const updated = screen.getByRole("combobox", { name: "Prêmio" });
    expect(updated.getAttribute("aria-expanded")).toBe("false");
    expect(updated.textContent).toContain("Ana Paula");
    expect(updated.querySelector("img")?.getAttribute("src")).toBe("/ana.png");
    expect(updated.querySelector("[data-team-dot]")).toBeTruthy();
    expect(within(updated).getByText("Verde", { selector: ".sr-only" })).toBeTruthy();
  });

  it("busca filtra e sem resultado mostra a mensagem de jogador encontrada", () => {
    render(<SingleHarness />);
    fireEvent.click(screen.getByRole("combobox", { name: "Prêmio" }));

    const search = screen.getByPlaceholderText("Buscar jogador");
    fireEvent.change(search, { target: { value: "beto" } });
    expect(screen.queryByText("Ana Paula")).toBeNull();
    expect(screen.getByText("Beto Silva")).toBeTruthy();

    fireEvent.change(search, { target: { value: "ninguém" } });
    expect(screen.getByText("Nenhum jogador encontrado")).toBeTruthy();
    expect(screen.getByRole("dialog").querySelector('[data-icon="search_off"]')).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect((search as HTMLInputElement).value).toBe("");
    expect(screen.getByText("Ana Paula")).toBeTruthy();
  });

  it("oferece a opção emptyLabel para limpar o valor", () => {
    const onChange = vi.fn();
    render(<SingleHarness initial="ana" onChange={onChange} />);

    fireEvent.click(screen.getByRole("combobox", { name: "Prêmio" }));
    const clear = within(screen.getByRole("listbox")).getByRole("option", { name: "Sem prêmio" });
    expect(clear.getAttribute("aria-selected")).toBe("false");

    fireEvent.click(clear);

    expect(onChange).toHaveBeenCalledWith("");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Prêmio" }).textContent).toContain("Escolha o jogador");
  });

  it("ícone de goleiro aparece no gatilho depois de escolher um goleiro", () => {
    render(<SingleHarness />);
    fireEvent.click(screen.getByRole("combobox", { name: "Prêmio" }));
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Beto Silva/ }));

    const trigger = screen.getByRole("combobox", { name: "Prêmio" });
    expect(trigger.querySelector('[data-icon="sports_handball"]')).toBeTruthy();
    expect(within(trigger).getByText("BS")).toBeTruthy();
  });
});

describe("PlayerSelect modo multi", () => {
  it("respeita maxSelections, mostra chips e confirma no rodapé", () => {
    const onChange = vi.fn();
    render(<MultiHarness onChange={onChange} maxSelections={2} />);

    const trigger = screen.getByRole("combobox", { name: "Prêmio" });
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Prêmio" });
    expect(within(dialog).getByText("Escolha até 2")).toBeTruthy();
    expect(within(dialog).getByText("0/2")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("option", { name: /Ana Paula/ }));
    expect(within(dialog).getByText("1/2")).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("option", { name: /Beto Silva/ }));
    expect(within(dialog).getByText("2/2")).toBeTruthy();

    const caio = within(dialog).getByRole("option", { name: /Caio/ });
    fireEvent.click(caio);
    expect(caio.getAttribute("aria-selected")).toBe("false");

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar (2)" }));
    expect(onChange).toHaveBeenLastCalledWith(["ana", "beto"]);
    expect(screen.queryByRole("dialog")).toBeNull();

    let updated = screen.getByRole("combobox", { name: "Prêmio" });
    expect(updated.querySelectorAll("[data-chip]")).toHaveLength(2);
    expect(within(updated).getByText("Ana Paula")).toBeTruthy();
    expect(within(updated).getByText("Beto Silva")).toBeTruthy();

    fireEvent.click(within(updated).getByRole("button", { name: "Remover Ana Paula" }));
    expect(onChange).toHaveBeenLastCalledWith(["beto"]);
    expect(screen.queryByRole("dialog")).toBeNull();
    updated = screen.getByRole("combobox", { name: "Prêmio" });
    expect(updated.querySelectorAll("[data-chip]")).toHaveLength(1);
  });

  it("Escape fecha devolvendo o foco ao gatilho e descarta a edição não confirmada", () => {
    const onChange = vi.fn();
    render(<MultiHarness initial={["ana"]} maxSelections={2} onChange={onChange} />);

    const trigger = screen.getByRole("combobox", { name: "Prêmio" });
    fireEvent.click(trigger);
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Beto Silva/ }));
    expect(within(screen.getByRole("dialog")).getByText("2/2")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(onChange).not.toHaveBeenCalled();
    expect(trigger.querySelectorAll("[data-chip]")).toHaveLength(1);

    fireEvent.click(trigger);
    expect(within(screen.getByRole("dialog")).getByText("1/2")).toBeTruthy();
    expect(
      within(screen.getByRole("listbox")).getByRole("option", { name: /Beto Silva/ }).getAttribute("aria-selected"),
    ).toBe("false");
  });

  it("desabilitado não abre a folha", () => {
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
    const trigger = screen.getByRole("combobox", { name: "Prêmio" });
    expect(trigger.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(trigger);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("PlayerSelect teclado e fallback de avatar", () => {
  it("navega com setas/Home/End pelo listbox", () => {
    render(<SingleHarness />);
    fireEvent.click(screen.getByRole("combobox", { name: "Prêmio" }));

    const listbox = screen.getByRole("listbox");
    const options = within(listbox).getAllByRole("option");
    expect(document.activeElement).toBe(options[0]);
    fireEvent.keyDown(options[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(options[1]);
    fireEvent.keyDown(options[1], { key: "End" });
    expect(document.activeElement).toBe(options[options.length - 1]);
    fireEvent.keyDown(options[options.length - 1], { key: "Home" });
    expect(document.activeElement).toBe(options[0]);
  });

  it("na opção usa iniciais quando a foto falha e volta a tentar quando photoUrl muda", () => {
    const onChange = vi.fn();
    const props = {
      mode: "single" as const,
      label: "Prêmio",
      placeholder: "Escolha",
      emptyLabel: "Sem prêmio",
      value: "",
      onChange,
    };
    const withPhoto = (photoUrl: string) => <PlayerSelect {...props} options={[{ ...OPTIONS[0], photoUrl }]} />;
    const { rerender } = render(withPhoto("/ana.png"));

    fireEvent.click(screen.getByRole("combobox", { name: "Prêmio" }));
    let option = within(screen.getByRole("listbox")).getByRole("option", { name: /Ana Paula/ });
    expect(option.querySelector("img")?.getAttribute("src")).toBe("/ana.png");

    fireEvent.error(option.querySelector("img")!);
    option = within(screen.getByRole("listbox")).getByRole("option", { name: /Ana Paula/ });
    expect(option.querySelector("img")).toBeNull();
    expect(within(option).getByText("AP")).toBeTruthy();

    rerender(withPhoto("/ana-2.png"));
    option = within(screen.getByRole("listbox")).getByRole("option", { name: /Ana Paula/ });
    expect(option.querySelector("img")?.getAttribute("src")).toBe("/ana-2.png");
  });

  it("no gatilho usa iniciais quando a foto selecionada falha", () => {
    render(<SingleHarness />);
    fireEvent.click(screen.getByRole("combobox", { name: "Prêmio" }));
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Ana Paula/ }));

    let trigger = screen.getByRole("combobox", { name: "Prêmio" });
    const img = trigger.querySelector("img");
    expect(img).toBeTruthy();
    fireEvent.error(img!);

    trigger = screen.getByRole("combobox", { name: "Prêmio" });
    expect(trigger.querySelector("img")).toBeNull();
    expect(within(trigger).getByText("AP")).toBeTruthy();
  });

  it("no chip do modo multi usa iniciais quando a foto falha", () => {
    render(<MultiHarness initial={["ana"]} />);

    const chip = screen.getByRole("combobox", { name: "Prêmio" }).querySelector("[data-chip]") as HTMLElement;
    const img = chip.querySelector("img");
    expect(img).toBeTruthy();
    fireEvent.error(img!);

    const updatedChip = screen
      .getByRole("combobox", { name: "Prêmio" })
      .querySelector("[data-chip]") as HTMLElement;
    expect(updatedChip.querySelector("img")).toBeNull();
    expect(within(updatedChip).getByText("AP")).toBeTruthy();
  });
});
