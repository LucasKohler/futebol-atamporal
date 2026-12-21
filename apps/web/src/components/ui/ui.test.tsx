// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Button,
  ButtonPair,
  Card,
  Chip,
  ConfirmDialog,
  EmptyState,
  RankList,
  RankRow,
  RoleBadge,
  ScreenTitle,
  Select,
  StatCard,
  StatusBadge,
  StickyTable,
  TimeField,
  ToastProvider,
  ToggleBadge,
  useToast,
} from "./index";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Button", () => {
  it.each(["primary", "secondary", "ghost", "danger"] as const)("%s tem alvo mínimo de 44 px e anel de foco", (variant) => {
    render(<Button variant={variant}>Ação</Button>);
    const cls = screen.getByRole("button", { name: "Ação" }).className;
    expect(cls).toContain("min-h-touch");
    expect(cls).toContain("focus-visible:outline-focus");
  });

  it("modo jogo usa alvo de 56 px", () => {
    render(<Button variant="game">João</Button>);
    expect(screen.getByRole("button").className).toContain("min-h-touch-game");
  });

  it("primário é pílula dourada com brilho", () => {
    render(<Button>Confirmar presença</Button>);
    const cls = screen.getByRole("button").className;
    for (const c of ["rounded-full", "bg-action", "text-fg-on-brand", "shadow-glow-primary"]) expect(cls).toContain(c);
  });

  it("loading desabilita e marca aria-busy", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Salvar
      </Button>,
    );
    const b = screen.getByRole("button");
    expect(b).toHaveProperty("disabled", true);
    expect(b.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("type padrão é button (não envia formulário por acidente)", () => {
    render(<Button>Ok</Button>);
    expect(screen.getByRole("button").getAttribute("type")).toBe("button");
  });

  it("Par de botões secundários em uma linha: ícone de 18 px e rótulo sem quebra", () => {
    render(
      <ButtonPair>
        <Button variant="secondary-compact" icon="content_copy">
          Copiar resumo
        </Button>
        <Button variant="secondary-compact" icon="tune">
          Editar partida
        </Button>
      </ButtonPair>,
    );
    const pair = screen.getByRole("button", { name: "Copiar resumo" }).parentElement!;
    expect(pair.className).toContain("grid-cols-2");
    for (const button of screen.getAllByRole("button")) {
      expect(button.className).toContain("whitespace-nowrap");
      expect(button.querySelector("svg")?.getAttribute("width")).toBe("18");
    }
  });
});

describe("Chip", () => {
  it("ativo é dourado com aria-pressed e mostra a contagem", () => {
    render(
      <Chip active count={5}>
        Mensalistas
      </Chip>,
    );
    const chip = screen.getByRole("button");
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(chip.className).toContain("bg-action");
    expect(chip.textContent).toContain("(5)");
  });

  it("inativo tem contorno", () => {
    render(<Chip>Todos</Chip>);
    expect(screen.getByRole("button").getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button").className).toContain("border-line-control");
  });
});

describe("StatusBadge", () => {
  it.each([
    ["success", "bg-success-bg"],
    ["warning", "bg-warning-bg"],
    ["danger", "bg-danger-bg"],
    ["info", "bg-info-bg"],
  ] as const)("%s usa fundo tingido e raio de selo", (tone, bg) => {
    render(<StatusBadge tone={tone}>Pago</StatusBadge>);
    const el = screen.getByText("Pago").closest("span")!;
    expect(el.className).toContain(bg);
    expect(el.className).toContain("rounded-badge");
  });
});

describe("Card, StatCard e ScreenTitle", () => {
  it("card padrão tem raio 16, borda sutil e padding 16", () => {
    render(<Card data-testid="c">x</Card>);
    const cls = screen.getByTestId("c").className;
    for (const c of ["rounded-card", "border-line-subtle", "bg-card", "p-4"]) expect(cls).toContain(c);
  });

  it("Card em destaque com borda dourada: gold-700 e brilho, nunca borda clara", () => {
    render(
      <Card tone="hero" data-testid="c">
        x
      </Card>,
    );
    const cls = screen.getByTestId("c").className;
    expect(cls).toContain("var(--brand-deep)");
    expect(cls).toContain("shadow-elevation-2");
    expect(cls).not.toContain("border-line-subtle");
    expect(cls).not.toContain("border-action/40");
  });

  it("StatCard com rótulo em cima: rótulo overline acima do valor Barlow, com borda", () => {
    render(<StatCard value="4" label="Gols no mês" />);
    const label = screen.getByText("Gols no mês");
    const value = screen.getByText("4");
    expect(label.nextElementSibling).toBe(value);
    expect(label.className).toContain("text-overline");
    expect(value.className).toContain("font-display");
    expect(value.className).toContain("tabular-nums");
    const card = label.parentElement!;
    expect(card.className).toContain("border-line-subtle");
    expect(card.className).toContain("bg-card");
  });

  it("Título de tela sem destaque indevido: highlight não sai dourado por padrão", () => {
    render(<ScreenTitle title="PRÓXIMA" highlight="PELADA" overline="LISTA DA PARTIDA" />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("PRÓXIMA PELADA");
    expect(h1.className).toContain("text-fg");
    expect(h1.querySelector(".text-fg-brand")).toBeNull();
  });

  it("ScreenTitle destaca a palavra-chave em dourado quando a tela pede", () => {
    render(<ScreenTitle title="CENTRAL DO" highlight="ADMIN" highlightBrand overline="PAINEL DO ADMIN" />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("CENTRAL DO ADMIN");
    expect(screen.getByText("ADMIN").className).toContain("text-fg-brand");
  });
});

describe("RoleBadge", () => {
  it("Selo de papel do jogador: contorno dourado, fundo tingido e ponto antes do texto", () => {
    render(<RoleBadge>Jogador · Linha</RoleBadge>);
    const badge = screen.getByText("Jogador · Linha");
    expect(badge.className).toContain("var(--brand-deep)");
    expect(badge.className).toContain("bg-selected");
    expect(badge.className).toContain("text-fg-brand");
    const dot = badge.firstElementChild as HTMLElement;
    expect(dot.className).toContain("bg-action");
    expect(dot.className).toContain("rounded-full");
  });
});

describe("RankRow", () => {
  it("Linhas de ranking em contêiner: surface-subtle, divisórias e posição em Barlow itálico", () => {
    render(
      <RankList aria-label="Artilharia">
        <RankRow position={1} name="Administrador" value={3} leader />
        <RankRow position={2} name="Fábio" value={2} />
        <RankRow position={3} name="Henrique" value={2} />
        <RankRow position={4} name="Kaique" value={1} />
      </RankList>,
    );
    const list = screen.getByRole("list", { name: "Artilharia" });
    expect(list.className).toContain("bg-subtle");
    expect(list.className).toContain("divide-y");
    expect(list.className).toContain("divide-line-subtle");
    expect(list.className).toContain("border-line-subtle");
    const first = screen.getAllByRole("listitem")[0];
    const position = within(first).getByText("1º");
    expect(position.className).toContain("font-display");
    expect(position.className).toContain("italic");
  });

  it("líder tem faixa dourada e o jogador logado o selo Você", () => {
    render(
      <ul>
        <RankRow position={1} name="Administrador" value={3} leader />
        <RankRow position={7} name="Lucas 7" value={1} isMe />
      </ul>,
    );
    const [leader, me] = screen.getAllByRole("listitem");
    expect(leader.className).toContain("border-l-action");
    expect(leader.textContent).toContain("1º");
    expect(me.textContent).toContain("Você");
  });

  it("nome longo quebra linha, sem reticências", () => {
    render(
      <ul>
        <RankRow position={2} name="Um apelido realmente muito comprido" value={2} />
      </ul>,
    );
    const name = screen.getByText(/Um apelido/);
    expect(name.className).toContain("break-words");
    expect(name.className).not.toContain("truncate");
  });
});

describe("StickyTable", () => {
  it("primeira coluna fica fixa e a região rola na horizontal", () => {
    render(
      <StickyTable
        caption="Tabela do dia"
        rowKey={(r) => r.cor}
        rows={[{ cor: "Laranja", j: 2 }]}
        columns={[
          { key: "cor", header: "Cor", cell: (r) => r.cor },
          { key: "j", header: "J", cell: (r) => r.j, numeric: true },
        ]}
      />,
    );
    expect(screen.getByRole("region", { name: "Tabela do dia" }).className).toContain("overflow-x-auto");
    expect(screen.getByRole("rowheader", { name: "Laranja" }).className).toContain("sticky");
  });
});

describe("ConfirmDialog", () => {
  it("abre como alertdialog com foco na ação segura; Esc cancela", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog open title="Sair da lista?" confirmLabel="Confirmar saída" cancelLabel="Manter minha vaga" onConfirm={onConfirm} onCancel={onCancel}>
        Sua vaga vai para o primeiro da fila.
      </ConfirmDialog>,
    );
    const dlg = screen.getByRole("alertdialog", { name: "Sair da lista?" });
    expect(dlg.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement?.textContent).toBe("Manter minha vaga");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar saída" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("fechado não renderiza nada", () => {
    render(<ConfirmDialog open={false} title="X" confirmLabel="Ok" onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("destrutiva usa o botão de perigo", () => {
    render(<ConfirmDialog open tone="danger" title="Remover?" confirmLabel="Remover" onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole("button", { name: "Remover" }).getAttribute("data-variant")).toBe("danger");
  });
});

describe("Toast", () => {
  function Trigger() {
    const { show } = useToast();
    return (
      <>
        <button onClick={() => show("Primeiro", "success")}>a</button>
        <button onClick={() => show("Segundo", "error")}>b</button>
      </>
    );
  }

  it("um por tela: o segundo substitui o primeiro; some sozinho", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider durationMs={1000}>
        <Trigger />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText("a"));
    fireEvent.click(screen.getByText("b"));
    expect(screen.queryByText("Primeiro")).toBeNull();
    expect(screen.getByText("Segundo")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(screen.queryByText("Segundo")).toBeNull();
  });

  it("fora do provider não quebra", () => {
    render(<Trigger />);
    fireEvent.click(screen.getByText("a"));
  });
});

describe("Select e TimeField", () => {
  it("Select usa CustomSelect em folha: valor inicial, opções e evento com target.value", () => {
    const onChange = vi.fn();
    const { container } = render(
      <Select label="Dia da semana" defaultValue="1" onChange={onChange}>
        <option value="1">Terça-feira</option>
        <option value="2">Quarta-feira</option>
      </Select>,
    );
    expect(container.querySelector("select")).toBeNull();
    const combobox = screen.getByRole("combobox", { name: "Dia da semana" });
    expect(combobox.id).toBeTruthy();
    expect(combobox.textContent).toContain("Terça-feira");
    for (const c of ["rounded-control", "border-line-control", "bg-subtle", "min-h-touch"]) {
      expect(combobox.className).toContain(c);
    }
    expect(combobox.querySelector('[data-icon="expand_more"]')).not.toBeNull();

    fireEvent.click(combobox);
    const listbox = screen.getByRole("listbox");
    expect(listbox.getAttribute("aria-multiselectable")).toBe("false");
    fireEvent.click(within(listbox).getByRole("option", { name: "Quarta-feira" }));

    expect(onChange).toHaveBeenCalledTimes(1);
    const event = onChange.mock.calls[0][0] as { target: { value: string } };
    expect(event.target.value).toBe("2");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Dia da semana" }).textContent).toContain("Quarta-feira");
  });

  it("Select controlado atualiza o valor exibido e preserva id, aria-label e disabled", () => {
    function Controlled() {
      const [value, setValue] = useState("1");
      return (
        <Select id="dia" aria-label="Dia selecionado" label="Dia da semana" value={value} onChange={(event) => setValue(event.target.value)}>
          <option value="1">Terça-feira</option>
          <option value="2">Quarta-feira</option>
        </Select>
      );
    }
    const { rerender } = render(<Controlled />);
    const combobox = screen.getByRole("combobox", { name: "Dia selecionado" });
    expect(combobox.id).toBe("dia");
    expect(combobox.textContent).toContain("Terça-feira");

    fireEvent.click(combobox);
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Quarta-feira" }));
    expect(screen.getByRole("combobox", { name: "Dia selecionado" }).textContent).toContain("Quarta-feira");

    rerender(
      <Select label="Dia da semana" disabled value="1" onChange={() => {}}>
        <option value="1">Terça-feira</option>
      </Select>,
    );
    const disabled = screen.getByRole("combobox", { name: "Dia da semana" });
    expect(disabled.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(disabled);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Select com name e required participa de FormData e da validação nativa sem select", () => {
    const { container } = render(
      <form>
        <Select label="Dia" name="dia" required defaultValue="" onChange={() => {}}>
          <option value="">Escolha</option>
          <option value="1">Terça-feira</option>
        </Select>
      </form>,
    );
    expect(container.querySelector("select")).toBeNull();
    const form = container.querySelector("form")!;
    const input = container.querySelector('input[name="dia"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.required).toBe(true);
    expect(input.value).toBe("");
    expect(form.checkValidity()).toBe(false);

    fireEvent.click(screen.getByRole("combobox", { name: "Dia" }));
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Terça-feira" }));

    expect(input.value).toBe("1");
    expect(form.checkValidity()).toBe(true);
    expect(new FormData(form).get("dia")).toBe("1");
  });

  it("Select required ignora valor removido das options: checkValidity falso e FormData sem o valor antigo", () => {
    const { container, rerender } = render(
      <form>
        <Select label="Dia" name="dia" required defaultValue="2" onChange={() => {}}>
          <option value="1">Terça-feira</option>
          <option value="2">Quarta-feira</option>
        </Select>
      </form>,
    );
    const form = container.querySelector("form")!;
    expect(form.checkValidity()).toBe(true);
    expect(new FormData(form).get("dia")).toBe("2");

    rerender(
      <form>
        <Select label="Dia" name="dia" required defaultValue="2" onChange={() => {}}>
          <option value="1">Terça-feira</option>
        </Select>
      </form>,
    );
    const combobox = screen.getByRole("combobox", { name: "Dia" });
    expect(combobox.textContent).not.toContain("Quarta-feira");
    expect(combobox.getAttribute("data-state")).toBe("empty");
    let valid = true;
    act(() => {
      valid = form.checkValidity();
    });
    expect(valid).toBe(false);
    expect(new FormData(form).get("dia")).toBe("");
  });

  it("Select required vazio: submissão inválida foca o combobox, marca aria-invalid até escolher opção válida", () => {
    const onSubmit = vi.fn();
    const { container } = render(
      <form onSubmit={onSubmit}>
        <Select label="Dia" name="dia" required defaultValue="" onChange={() => {}}>
          <option value="">Escolha</option>
          <option value="1">Terça-feira</option>
        </Select>
      </form>,
    );
    const form = container.querySelector("form")!;
    const input = container.querySelector('input[name="dia"]') as HTMLInputElement;
    const combobox = screen.getByRole("combobox", { name: "Dia" });
    expect(input.getAttribute("aria-hidden")).toBe("true");
    expect(combobox.getAttribute("aria-invalid")).toBeNull();

    act(() => {
      form.requestSubmit();
    });

    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(combobox);
    expect(document.activeElement).not.toBe(input);
    expect(combobox.getAttribute("aria-invalid")).toBe("true");

    fireEvent.click(combobox);
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Terça-feira" }));

    const updated = screen.getByRole("combobox", { name: "Dia" });
    expect(updated.getAttribute("aria-invalid")).toBeNull();
    expect(form.checkValidity()).toBe(true);
  });

  it("Select propaga disabled do optgroup para todas as opções filhas", () => {
    const onChange = vi.fn();
    render(
      <Select label="Dia" defaultValue="1" onChange={onChange}>
        <optgroup label="Semana" disabled>
          <option value="1">Terça-feira</option>
          <option value="2">Quarta-feira</option>
        </optgroup>
        <optgroup label="Fim de semana">
          <option value="6">Sábado</option>
        </optgroup>
      </Select>,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Dia" }));
    const listbox = screen.getByRole("listbox");
    const terca = within(listbox).getByRole("option", { name: "Terça-feira" });
    const quarta = within(listbox).getByRole("option", { name: "Quarta-feira" });
    expect(terca.getAttribute("aria-disabled")).toBe("true");
    expect(quarta.getAttribute("aria-disabled")).toBe("true");
    expect(within(listbox).getByRole("option", { name: "Sábado" }).getAttribute("aria-disabled")).toBeNull();

    fireEvent.click(quarta);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("TimeField usa input type=time, relógio do tema e indicador nativo transparente", () => {
    render(<TimeField label="Horário" value="12:00" onChange={() => {}} />);
    const input = screen.getByLabelText("Horário") as HTMLInputElement;
    expect(input.type).toBe("time");
    expect(input.value).toBe("12:00");
    expect(input.className).toContain("[&::-webkit-calendar-picker-indicator]:opacity-0");
    expect(input.className).toContain("rounded-control");
    const icon = input.parentElement!.querySelector('[data-icon="schedule"]');
    expect(icon).not.toBeNull();
    expect(icon!.getAttribute("class")).toContain("pointer-events-none");
  });

  it("Valor ausente: campo vazio, sem undefined nem null no texto", () => {
    const { container } = render(
      <div>
        <Select label="Multa (R$)" value="" onChange={() => {}}>
          <option value="">0,00</option>
        </Select>
        <TimeField label="Horário-limite" value="" onChange={() => {}} />
      </div>,
    );
    expect(container.textContent).not.toMatch(/undefined|null/);
    expect(screen.getByRole("combobox", { name: "Multa (R$)" }).textContent).toContain("0,00");
    expect((screen.getByLabelText("Horário-limite") as HTMLInputElement).value).toBe("");
  });
});

describe("ToggleBadge", () => {
  it("Selo clicável alterna estado: verde ligado, neutro desligado e aria-pressed", () => {
    render(<ToggleBadge defaultPressed onLabel="Ativa" offLabel="Inativa" />);
    const button = screen.getByRole("button", { name: "Ativa" });
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.className).toContain("bg-success-bg");
    expect(button.className).toContain("py-3.5");
    fireEvent.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.textContent).toBe("Inativa");
    expect(button.className).toContain("bg-raised");
    fireEvent.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.textContent).toBe("Ativa");
  });

  it("rótulos configuráveis mantêm o gênero do substantivo", () => {
    render(<ToggleBadge defaultPressed onLabel="Ativo" offLabel="Inativo" />);
    const button = screen.getByRole("button", { name: "Ativo" });
    fireEvent.click(button);
    expect(screen.getByRole("button", { name: "Inativo" })).toBe(button);
  });
});

describe("EmptyState", () => {
  it("ícone + título + texto", () => {
    render(<EmptyState title="Fila vazia">Ninguém aguardando vaga.</EmptyState>);
    expect(screen.getByText("Fila vazia")).toBeTruthy();
    expect(screen.getByText("Ninguém aguardando vaga.")).toBeTruthy();
  });
});
