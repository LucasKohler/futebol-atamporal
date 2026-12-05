import { describe, expect, it } from "vitest";
import { bellLabel, bottomNavIndex, initials, NAV_ITEMS } from "./shell";

describe("barra inferior (app-navigation)", () => {
  it("4 itens na ordem Início, Partida, Rankings, Perfil", () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual(["Início", "Partida", "Rankings", "Perfil"]);
  });

  it.each([
    ["/", 0],
    ["/admin", 1],
    ["/admin/", 1],
    ["/admin/elenco", 1],
    ["/admin/mensalistas", 1],
    ["/admin/notificacoes", 1],
    ["/avisos", 0],
    ["/partida", 1],
    ["/admin/sorteio", 1],
    ["/admin/registro", 1],
    ["/rankings", 2],
    ["/perfil", 3],
    ["/pagamentos", 3],
  ] as const)("%s → item %i", (path, idx) => {
    expect(bottomNavIndex(path)).toBe(idx);
  });
});

describe("cabeçalho", () => {
  it.each([
    ["Lucas 7", "L7"],
    ["Edu", "ED"],
    ["Ana Paula Souza", "AS"],
    ["", "?"],
  ])("iniciais de %s = %s", (name, out) => expect(initials(name)).toBe(out));

  it("rótulo do sino com contador", () => {
    expect(bellLabel(0)).toBe("Avisos");
    expect(bellLabel(1)).toBe("Avisos, 1 não lido");
    expect(bellLabel(5)).toBe("Avisos, 5 não lidos");
  });
});
