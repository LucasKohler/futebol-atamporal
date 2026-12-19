// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RowMenu } from "./RowMenu";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mockRect(button: HTMLElement, partial: Partial<DOMRect>) {
  const rect = {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    toJSON: () => ({}),
    ...partial,
  } as DOMRect;
  vi.spyOn(button, "getBoundingClientRect").mockReturnValue(rect);
}

function setViewport(width: number, height: number) {
  const originalWidth = window.innerWidth;
  const originalHeight = window.innerHeight;
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: height });
  return () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: originalWidth });
    Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: originalHeight });
  };
}

function renderMenu({ closeOnSelect = false, onAction = vi.fn() } = {}) {
  const view = render(
    <div className="overflow-hidden" data-testid="clipping-parent">
      <RowMenu label="Mais ações" closeOnSelect={closeOnSelect}>
        <button type="button" onClick={onAction}>
          Gerar Pix
        </button>
        <button type="button" onClick={onAction}>
          Isentar
        </button>
      </RowMenu>
    </div>,
  );
  return { ...view, onAction };
}

function menuFor(trigger: HTMLElement): HTMLElement {
  const id = trigger.getAttribute("aria-controls");
  expect(id).toBeTruthy();
  const menu = document.getElementById(id!);
  expect(menu).toBeTruthy();
  return menu!;
}

describe("RowMenu em portal", () => {
  it("renderiza o painel aberto em document.body, fora do container com overflow-hidden", () => {
    renderMenu();
    const parent = screen.getByTestId("clipping-parent");
    const trigger = screen.getByRole("button", { name: "Mais ações" });

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const menu = menuFor(trigger);
    expect(parent.className).toContain("overflow-hidden");
    expect(parent.contains(menu)).toBe(false);
    expect(menu.parentElement).toBe(document.body);
    expect(menu.className).toContain("fixed");
    expect(menu.className).toContain("z-50");
    expect(menu.style.position).toBe("fixed");
    expect(within(menu).getByRole("button", { name: "Gerar Pix" })).toBeTruthy();
    expect(within(menu).getByRole("button", { name: "Isentar" })).toBeTruthy();
  });

  it("mantém as opções acessíveis e clicáveis, fechando com closeOnSelect", () => {
    const { onAction } = renderMenu({ closeOnSelect: true });
    const trigger = screen.getByRole("button", { name: "Mais ações" });
    fireEvent.click(trigger);

    const menu = menuFor(trigger);
    const option = within(menu).getByRole("button", { name: "Gerar Pix" });

    // mousedown dentro do painel não fecha (o painel está fora do rootRef no DOM).
    fireEvent.mouseDown(option);
    expect(menu.isConnected).toBe(true);

    fireEvent.click(option);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Gerar Pix" })).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("move o foco para a primeira opção focável ao abrir", () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Mais ações" });
    fireEvent.click(trigger);

    const menu = menuFor(trigger);
    const first = within(menu).getByRole("button", { name: "Gerar Pix" });
    expect(document.activeElement).toBe(first);
  });

  it("ignora Escape quando o foco está em um diálogo externo", () => {
    render(
      <div>
        <RowMenu label="Mais ações">
          <button type="button">Gerar Pix</button>
        </RowMenu>
        <div role="dialog" aria-label="Diálogo externo">
          <button type="button">Cancelar diálogo</button>
        </div>
      </div>,
    );
    const trigger = screen.getByRole("button", { name: "Mais ações" });
    fireEvent.click(trigger);
    const menu = menuFor(trigger);
    expect(menu.isConnected).toBe(true);

    const external = screen.getByRole("button", { name: "Cancelar diálogo" });
    external.focus();
    expect(document.activeElement).toBe(external);
    fireEvent.keyDown(external, { key: "Escape" });

    expect(menu.isConnected).toBe(true);
    expect(within(menu).getByRole("button", { name: "Gerar Pix" })).toBeTruthy();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(external);
  });

  it("ignora Escape com defaultPrevented", () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Mais ações" });
    fireEvent.click(trigger);

    const menu = menuFor(trigger);
    const option = within(menu).getByRole("button", { name: "Gerar Pix" });
    const prevent = (e: KeyboardEvent) => e.preventDefault();
    option.addEventListener("keydown", prevent);
    try {
      fireEvent.keyDown(option, { key: "Escape" });
    } finally {
      option.removeEventListener("keydown", prevent);
    }

    expect(menu.isConnected).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("fecha ao clicar fora e ao pressionar Escape, devolvendo o foco ao botão acionador", () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Mais ações" });

    fireEvent.click(trigger);
    expect(menuFor(trigger).isConnected).toBe(true);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("button", { name: "Gerar Pix" })).toBeNull();

    fireEvent.click(trigger);
    const menu = menuFor(trigger);
    const option = within(menu).getByRole("button", { name: "Gerar Pix" });
    option.focus();
    expect(document.activeElement).toBe(option);

    const windowKeydown = vi.fn();
    window.addEventListener("keydown", windowKeydown);
    try {
      fireEvent.keyDown(option, { key: "Escape" });
    } finally {
      window.removeEventListener("keydown", windowKeydown);
    }

    expect(windowKeydown).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Gerar Pix" })).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
  });

  it("inverte o menu para cima quando o botão está próximo ao rodapé da viewport", () => {
    const restoreViewport = setViewport(400, 600);
    try {
      renderMenu();
      const trigger = screen.getByRole("button", { name: "Mais ações" });
      mockRect(trigger, { x: 300, y: 540, left: 300, right: 340, top: 540, bottom: 580, width: 40, height: 40 });

      fireEvent.click(trigger);

      const menu = menuFor(trigger);
      expect(menu.style.position).toBe("fixed");
      // Acima do botão: bottom = innerHeight - rect.top + 4 = 600 - 540 + 4 = 64.
      expect(menu.style.bottom).toBe("64px");
      expect(menu.style.top).toBe("");
      expect(menu.style.right).toBe("60px");
      expect(menu.className).toContain("origin-bottom-right");
      expect(menu.className).not.toContain("origin-top-right");
    } finally {
      restoreViewport();
    }
  });

  it("usa a altura medida do painel para decidir o flip", () => {
    const restoreViewport = setViewport(400, 600);
    try {
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(100);
      renderMenu();
      const trigger = screen.getByRole("button", { name: "Mais ações" });
      mockRect(trigger, { x: 300, y: 390, left: 300, right: 340, top: 390, bottom: 430, width: 40, height: 40 });

      fireEvent.click(trigger);

      const menu = menuFor(trigger);
      // Com 100px medidos cabe abaixo; com o fallback de 200px teria invertido.
      expect(menu.style.top).toBe("434px");
      expect(menu.style.bottom).toBe("");
      expect(menu.className).toContain("origin-top-right");
      expect(menu.className).not.toContain("origin-bottom-right");
    } finally {
      restoreViewport();
    }
  });

  it("vira para acima no resize mesmo com offsetHeight truncado pelo maxHeight anterior", () => {
    const restoreViewport = setViewport(400, 200);
    let offsetHeight = 220;
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => offsetHeight);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(220);
    try {
      renderMenu();
      const trigger = screen.getByRole("button", { name: "Mais ações" });
      mockRect(trigger, { x: 300, y: 70, left: 300, right: 340, top: 70, bottom: 118, width: 40, height: 48 });

      fireEvent.click(trigger);

      const menu = menuFor(trigger);
      // Abre abaixo porque há mais espaço abaixo (66px) que acima (54px), limitado pelo maxHeight.
      expect(menu.style.top).toBe("122px");
      expect(menu.style.bottom).toBe("");
      expect(menu.style.maxHeight).toBe("70px");
      expect(menu.className).toContain("origin-top-right");

      // Depois do primeiro posicionamento o maxHeight trunca o offsetHeight em 70px,
      // mas o conteúdo natural ainda tem 220px (scrollHeight).
      offsetHeight = 70;
      setViewport(400, 420);
      mockRect(trigger, { x: 300, y: 250, left: 300, right: 340, top: 250, bottom: 298, width: 40, height: 48 });
      fireEvent(window, new Event("resize"));

      // Com 220px não cabe abaixo (106px livres) e cabe inteiro acima (234px livres).
      expect(menu.style.top).toBe("");
      expect(menu.style.bottom).toBe("174px");
      expect(menu.style.maxHeight).toBe("238px");
      expect(menu.className).toContain("origin-bottom-right");
      expect(menu.className).not.toContain("origin-top-right");
    } finally {
      restoreViewport();
    }
  });

  it("não abre acima quando não cabe abaixo e o espaço acima é menor que o de baixo", () => {
    const restoreViewport = setViewport(400, 300);
    try {
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(250);
      renderMenu();
      const trigger = screen.getByRole("button", { name: "Mais ações" });
      mockRect(trigger, { x: 300, y: 40, left: 300, right: 340, top: 40, bottom: 80, width: 40, height: 40 });

      fireEvent.click(trigger);

      const menu = menuFor(trigger);
      expect(menu.style.top).toBe("84px");
      expect(menu.style.bottom).toBe("");
      expect(menu.style.maxHeight).toBe("208px");
      expect(menu.className).toContain("origin-top-right");
      expect(menu.className).not.toContain("origin-bottom-right");
      expect(menu.className).toContain("overflow-y-auto");
    } finally {
      restoreViewport();
    }
  });

  it("não vaza pelo topo ao abrir acima sem caber inteiro", () => {
    const restoreViewport = setViewport(400, 300);
    try {
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
      renderMenu();
      const trigger = screen.getByRole("button", { name: "Mais ações" });
      mockRect(trigger, { x: 300, y: 200, left: 300, right: 340, top: 200, bottom: 240, width: 40, height: 40 });

      fireEvent.click(trigger);

      const menu = menuFor(trigger);
      // Não cabe inteiro em nenhum lado e há mais espaço acima: abre acima,
      // limitado ao topo da viewport (rect.top - 4 - 8 = 188px), sem vazar.
      expect(menu.style.top).toBe("");
      expect(menu.style.bottom).toBe("104px");
      expect(menu.style.maxHeight).toBe("188px");
      expect(menu.className).toContain("origin-bottom-right");
      expect(menu.className).not.toContain("origin-top-right");
    } finally {
      restoreViewport();
    }
  });

  it("abre acima com altura limitada e rolagem interna em viewport muito baixa", () => {
    const restoreViewport = setViewport(400, 260);
    try {
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(220);
      renderMenu();
      const trigger = screen.getByRole("button", { name: "Mais ações" });
      mockRect(trigger, { x: 300, y: 150, left: 300, right: 340, top: 150, bottom: 190, width: 40, height: 40 });

      fireEvent.click(trigger);

      const menu = menuFor(trigger);
      // Não cabe abaixo (54px livres) nem acima (134px), mas há mais espaço acima.
      expect(menu.style.top).toBe("");
      expect(menu.style.bottom).toBe("114px");
      expect(menu.style.maxHeight).toBe("138px");
      expect(menu.className).toContain("origin-bottom-right");
      expect(menu.className).not.toContain("origin-top-right");
      expect(menu.className).toContain("overflow-y-auto");
    } finally {
      restoreViewport();
    }
  });

  it("abre abaixo do botão quando há espaço na viewport", () => {
    const restoreViewport = setViewport(400, 600);
    try {
      renderMenu();
      const trigger = screen.getByRole("button", { name: "Mais ações" });
      mockRect(trigger, { x: 300, y: 40, left: 300, right: 340, top: 40, bottom: 80, width: 40, height: 40 });

      fireEvent.click(trigger);

      const menu = menuFor(trigger);
      expect(menu.style.top).toBe("84px");
      expect(menu.style.bottom).toBe("");
      expect(menu.style.right).toBe("60px");
      expect(menu.className).toContain("origin-top-right");
      expect(menu.className).not.toContain("origin-bottom-right");
    } finally {
      restoreViewport();
    }
  });
});
