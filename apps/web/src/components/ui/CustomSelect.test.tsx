// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomSelect, type CustomSelectOption } from "./CustomSelect";

afterEach(cleanup);

const OPTIONS: CustomSelectOption[] = [
  {
    id: "ana",
    label: "Ana Paula",
    description: "3 gols",
    photoUrl: "/ana.png",
    teamColor: "Verde",
    teamName: "Time Verde",
    group: { name: "Time Verde", color: "Verde" },
  },
  {
    id: "duda",
    label: "Duda",
    photoUrl: null,
    teamColor: "Verde",
    teamName: "Time Verde",
    group: { name: "Time Verde", color: "Verde" },
  },
  {
    id: "beto",
    label: "Beto Silva",
    photoUrl: null,
    teamColor: "Vermelho",
    teamName: "Time Vermelho",
    group: { name: "Time Vermelho", color: "Vermelho" },
    icon: "sports_handball",
  },
  {
    id: "caio",
    label: "Caio",
    photoUrl: null,
    teamColor: "Preto",
    teamName: "Time Preto",
    group: { name: "Time Preto", color: "Preto" },
  },
];

function SingleHarness({
  initial = "",
  onChange = () => {},
}: {
  initial?: string;
  onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <CustomSelect
      mode="single"
      label="Prêmio"
      title="Prêmio"
      placeholder="Escolha o jogador"
      emptyLabel="Sem prêmio"
      searchable
      searchPlaceholder="Buscar jogador"
      noResultsLabel="Nenhum jogador encontrado"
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
  initial = [],
  maxSelections = 2,
  onChange = () => {},
}: {
  initial?: string[];
  maxSelections?: number;
  onChange?: (value: string[]) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <CustomSelect
      mode="multi"
      label="Melhores"
      title="Melhores"
      placeholder="Escolha os jogadores"
      searchable
      searchPlaceholder="Buscar jogador"
      options={OPTIONS}
      maxSelections={maxSelections}
      value={value}
      onChange={(next) => {
        onChange(next);
        setValue(next);
      }}
    />
  );
}

describe("CustomSelect modo single", () => {
  it("gatilho vazio, aberto com borda/anel dourado e expand_less; escolher confirma e fecha", () => {
    const onChange = vi.fn();
    render(<SingleHarness onChange={onChange} />);

    const trigger = screen.getByRole("combobox", { name: "Prêmio" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-controls")).toBeNull();
    expect(trigger.className).toContain("min-h-touch");
    expect(trigger.textContent).toContain("Escolha o jogador");
    expect(trigger.querySelector('[data-icon="expand_more"]')).toBeTruthy();

    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Prêmio" });
    const listbox = within(dialog).getByRole("listbox");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-controls")).toBe(listbox.id);
    expect(listbox.getAttribute("aria-multiselectable")).toBe("false");
    expect(trigger.className).toContain("border-action");
    expect(trigger.className).toContain("ring-focus");
    expect(trigger.querySelector('[data-icon="expand_less"]')).toBeTruthy();

    const ana = within(listbox).getByRole("option", { name: /Ana Paula/ });
    expect(ana.getAttribute("aria-selected")).toBe("false");
    expect(ana.className).toContain("min-h-touch");
    expect(ana.querySelector("img")?.getAttribute("src")).toBe("/ana.png");
    expect(within(ana).getByText("3 gols").className).toContain("text-caption");
    expect(within(ana).getByText("3 gols").className).toContain("text-fg-secondary");
    expect(ana.querySelector("[data-team-dot]")).toBeTruthy();
    expect(within(ana).getByText("Verde", { selector: ".sr-only" })).toBeTruthy();
    expect(within(dialog).queryByText("(Verde)")).toBeNull();

    fireEvent.click(ana);

    expect(onChange).toHaveBeenCalledWith("ana");
    expect(screen.queryByRole("dialog")).toBeNull();

    const filled = screen.getByRole("combobox", { name: "Prêmio" });
    expect(filled.textContent).toContain("Ana Paula");
    expect(filled.querySelector("img")?.getAttribute("src")).toBe("/ana.png");
    expect(filled.querySelector("[data-team-dot]")).toBeTruthy();
    expect(within(filled).getByText("Verde", { selector: ".sr-only" })).toBeTruthy();
    expect(screen.queryByText("(Verde)")).toBeNull();
  });

  it("clicar no rótulo do campo foca o gatilho", () => {
    render(<SingleHarness />);
    const trigger = screen.getByRole("combobox", { name: "Prêmio" });
    const label = screen.getByText("Prêmio", { selector: "label" });
    expect(document.activeElement).not.toBe(trigger);
    fireEvent.click(label);
    expect(document.activeElement).toBe(trigger);
  });

  it("agrupa opções não adjacentes do mesmo time em um único grupo preservando a ordem de primeira aparição", () => {
    const interleaved: CustomSelectOption[] = [OPTIONS[0], OPTIONS[3], OPTIONS[1], OPTIONS[2]];
    render(<CustomSelect mode="single" label="Prêmio" title="Prêmio" options={interleaved} value="" onChange={() => {}} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Prêmio" }));
    const listbox = screen.getByRole("listbox");
    const groups = within(listbox).getAllByRole("group");

    expect(groups).toHaveLength(3);
    expect(groups.map((group) => within(group).getAllByRole("option").map((option) => option.getAttribute("data-option-id")))).toEqual([
      ["ana", "duda"],
      ["caio"],
      ["beto"],
    ]);
    expect(within(groups[0]).getByText("Time Verde")).toBeTruthy();
    expect(within(groups[1]).getByText("Time Preto")).toBeTruthy();
    expect(within(groups[2]).getByText("Time Vermelho")).toBeTruthy();
  });

  it("gatilho preenchido sem foto usa iniciais e mostra ícone opcional de goleiro", () => {
    render(<SingleHarness initial="beto" />);

    const trigger = screen.getByRole("combobox", { name: "Prêmio" });
    expect(trigger.querySelector("img")).toBeNull();
    expect(within(trigger).getByText("BS")).toBeTruthy();
    expect(trigger.querySelector('[data-icon="sports_handball"]')).toBeTruthy();
    expect(trigger.querySelector("[data-team-dot]")).toBeTruthy();
  });

  it("opção selecionada tem fundo de destaque, borda dourada e check dourado", () => {
    render(<SingleHarness initial="ana" />);
    fireEvent.click(screen.getByRole("combobox", { name: "Prêmio" }));

    const ana = within(screen.getByRole("listbox")).getByRole("option", { name: /Ana Paula/ });
    expect(ana.getAttribute("aria-selected")).toBe("true");
    expect(ana.className).toContain("bg-selected");
    expect(ana.className).toContain("border-action-primary");
    const check = ana.querySelector('[data-icon="check"]');
    expect(check).toBeTruthy();
    expect(check?.getAttribute("class")).toContain("text-fg-brand");
  });

  it("agrupa com TeamDot + nome em uppercase, busca filtra e sem resultado mostra search_off com limpar busca", () => {
    render(<SingleHarness />);
    fireEvent.click(screen.getByRole("combobox", { name: "Prêmio" }));
    const listbox = screen.getByRole("listbox");

    const header = within(listbox).getByText("Time Verde");
    expect(header.className).toContain("uppercase");
    expect(header.parentElement?.querySelector("[data-team-dot]")).toBeTruthy();

    const search = screen.getByPlaceholderText("Buscar jogador");
    fireEvent.change(search, { target: { value: "beto" } });
    expect(within(listbox).queryByText("Ana Paula")).toBeNull();
    expect(within(listbox).getByText("Beto Silva")).toBeTruthy();

    fireEvent.change(search, { target: { value: "zzz" } });
    expect(within(listbox).queryAllByRole("option")).toHaveLength(0);
    expect(within(listbox).getByText("Nenhum jogador encontrado")).toBeTruthy();
    expect(listbox.querySelector('[data-icon="search_off"]')).toBeTruthy();

    const clear = screen.getByRole("button", { name: "Limpar busca" });
    expect(clear.className).toContain("min-h-touch");
    fireEvent.click(clear);
    expect((search as HTMLInputElement).value).toBe("");
    expect(within(listbox).getByText("Ana Paula")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Limpar busca" })).toBeNull();
  });

  it("emptyLabel oferece opção para limpar e fecha", () => {
    const onChange = vi.fn();
    render(<SingleHarness initial="ana" onChange={onChange} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Prêmio" }));

    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Sem prêmio" }));

    expect(onChange).toHaveBeenCalledWith("");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Prêmio" }).textContent).toContain("Escolha o jogador");
  });

  it("sem opções disponíveis mostra person_search e mensagem configurável", () => {
    render(
      <CustomSelect
        mode="single"
        label="Prêmio"
        title="Prêmio"
        options={[]}
        value=""
        onChange={() => {}}
        emptyOptionsLabel="Nenhum jogador disponível."
      />,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Prêmio" }));

    expect(screen.getByText("Nenhum jogador disponível.")).toBeTruthy();
    expect(screen.getByRole("dialog").querySelector('[data-icon="person_search"]')).toBeTruthy();
  });

  it("desabilitado não abre a folha", () => {
    render(
      <CustomSelect mode="single" label="Prêmio" options={OPTIONS} value="" onChange={() => {}} disabled />,
    );
    const trigger = screen.getByRole("combobox", { name: "Prêmio" });
    expect(trigger.getAttribute("aria-disabled")).toBe("true");
    expect(trigger.getAttribute("tabindex")).toBe("-1");
    fireEvent.click(trigger);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("CustomSelect modo multi", () => {
  it("mostra badge n/max, subtítulo, checkbox circular, bloqueia o limite e confirma no rodapé", () => {
    const onChange = vi.fn();
    render(<MultiHarness onChange={onChange} />);

    const trigger = screen.getByRole("combobox", { name: "Melhores" });
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Melhores" });
    expect(within(dialog).getByText("0/2").className).toContain("tabular-nums");
    expect(within(dialog).getByText("Escolha até 2")).toBeTruthy();
    const listbox = within(dialog).getByRole("listbox");
    expect(listbox.getAttribute("aria-multiselectable")).toBe("true");

    let ana = within(listbox).getByRole("option", { name: /Ana Paula/ });
    const checkbox = ana.querySelector("[data-checkbox]")!;
    expect(checkbox.className).toContain("rounded-full");
    expect(checkbox.className).toContain("border-line-control");

    fireEvent.click(ana);
    expect(onChange).not.toHaveBeenCalled();
    expect(within(dialog).getByText("1/2")).toBeTruthy();
    ana = within(screen.getByRole("listbox")).getByRole("option", { name: /Ana Paula/ });
    expect(ana.getAttribute("aria-selected")).toBe("true");
    expect(ana.querySelector("[data-checkbox]")!.className).toContain("border-action");
    expect(ana.querySelector("[data-checkbox]")!.className).toContain("bg-action");
    expect(ana.querySelector('[data-checkbox] [data-icon="check"]')).toBeTruthy();

    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Beto Silva/ }));
    expect(within(dialog).getByText("2/2")).toBeTruthy();

    const caio = within(screen.getByRole("listbox")).getByRole("option", { name: /Caio/ });
    expect(caio.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(caio);
    expect(caio.getAttribute("aria-selected")).toBe("false");
    expect(within(dialog).getByText("2/2")).toBeTruthy();

    const confirm = within(dialog).getByRole("button", { name: "Confirmar (2)" });
    expect(confirm.className).toContain("min-h-touch");
    fireEvent.click(confirm);

    expect(onChange).toHaveBeenCalledWith(["ana", "beto"]);
    expect(screen.queryByRole("dialog")).toBeNull();
    const updated = screen.getByRole("combobox", { name: "Melhores" });
    expect(updated.querySelectorAll("[data-chip]")).toHaveLength(2);
    expect(within(updated).getByText("Ana Paula")).toBeTruthy();
    expect(within(updated).getByText("Beto Silva")).toBeTruthy();
  });

  it("fechar sem confirmar descarta edição e Escape devolve o foco ao gatilho", () => {
    const onChange = vi.fn();
    render(<MultiHarness initial={["ana"]} onChange={onChange} />);

    const trigger = screen.getByRole("combobox", { name: "Melhores" });
    fireEvent.click(trigger);
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Caio/ }));
    expect(within(screen.getByRole("dialog")).getByText("2/2")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.querySelectorAll("[data-chip]")).toHaveLength(1);

    fireEvent.click(trigger);
    expect(within(screen.getByRole("dialog")).getByText("1/2")).toBeTruthy();
    const caio = within(screen.getByRole("listbox")).getByRole("option", { name: /Caio/ });
    expect(caio.getAttribute("aria-selected")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("remove do rascunho IDs que saíram de options: não contam no limite e não vão no Confirmar", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <CustomSelect mode="multi" label="Melhores" title="Melhores" options={OPTIONS} maxSelections={2} value={[]} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Melhores" }));
    const dialog = screen.getByRole("dialog", { name: "Melhores" });
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Ana Paula/ }));
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Beto Silva/ }));
    expect(within(dialog).getByText("2/2")).toBeTruthy();

    rerender(
      <CustomSelect
        mode="multi"
        label="Melhores"
        title="Melhores"
        options={OPTIONS.filter((option) => option.id !== "beto")}
        maxSelections={2}
        value={[]}
        onChange={onChange}
      />,
    );

    expect(within(screen.getByRole("dialog")).getByText("1/2")).toBeTruthy();
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirmar (1)" })).toBeTruthy();
    const caio = within(screen.getByRole("listbox")).getByRole("option", { name: /Caio/ });
    expect(caio.getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(caio);
    expect(within(screen.getByRole("dialog")).getByText("2/2")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirmar (2)" }));

    expect(onChange).toHaveBeenCalledWith(["ana", "caio"]);
  });

  it("chips no gatilho do multi têm botão remover acessível que atualiza sem abrir a folha", () => {
    const onChange = vi.fn();
    render(<MultiHarness initial={["ana", "beto"]} onChange={onChange} />);

    const trigger = screen.getByRole("combobox", { name: "Melhores" });
    expect(trigger.querySelectorAll("[data-chip]")).toHaveLength(2);

    const remove = within(trigger).getByRole("button", { name: "Remover Ana Paula" });
    expect(remove.className).toContain("min-h-touch");
    fireEvent.click(remove);

    expect(onChange).toHaveBeenCalledWith(["beto"]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Melhores" }).querySelectorAll("[data-chip]")).toHaveLength(1);
  });

  it("teclado: setas/Home/End navegam, Espaço/Enter marcam e Escape fecha devolvendo o foco", () => {
    render(<MultiHarness />);
    const trigger = screen.getByRole("combobox", { name: "Melhores" });
    fireEvent.click(trigger);

    const listbox = screen.getByRole("listbox");
    const options = within(listbox).getAllByRole("option");
    expect(options).toHaveLength(4);
    expect(document.activeElement).toBe(options[0]);

    fireEvent.keyDown(options[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(options[1]);
    fireEvent.keyDown(options[1], { key: "End" });
    expect(document.activeElement).toBe(options[3]);
    fireEvent.keyDown(options[3], { key: "Home" });
    expect(document.activeElement).toBe(options[0]);

    fireEvent.keyDown(options[0], { key: " " });
    expect(within(screen.getByRole("listbox")).getAllByRole("option")[0].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(options[0], { key: "Enter" });
    expect(within(screen.getByRole("listbox")).getAllByRole("option")[0].getAttribute("aria-selected")).toBe("false");

    fireEvent.keyDown(options[0], { key: "ArrowUp" });
    expect(document.activeElement).toBe(within(screen.getByRole("listbox")).getAllByRole("option")[3]);

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
