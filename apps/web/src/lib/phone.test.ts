import { describe, expect, it } from "vitest";
import { formatPhone } from "./phone";

describe("formatPhone", () => {
  it("Celular no Elenco: 11999991012 vira (11) 99999-1012", () => {
    expect(formatPhone("11999991012")).toBe("(11) 99999-1012");
    expect(formatPhone("11999991012", "compact")).toBe("11 99999-1012");
    expect(formatPhone("1199999999", "compact")).toBe("11 9999-9999");
  });

  it("celular de 11 dígitos usa a máscara (11) 98888-0000", () => {
    expect(formatPhone("11988880000")).toBe("(11) 98888-0000");
  });

  it("fixo de 10 dígitos usa a máscara (11) 9999-9999", () => {
    expect(formatPhone("1199999999")).toBe("(11) 9999-9999");
  });

  it("entrada já mascarada é normalizada", () => {
    expect(formatPhone("11 99999-9999")).toBe("(11) 99999-9999");
    expect(formatPhone("(11) 98888-0000")).toBe("(11) 98888-0000");
  });

  it("+55 é removido antes da máscara", () => {
    expect(formatPhone("+55 11 98888-0000")).toBe("(11) 98888-0000");
    expect(formatPhone("5511999991012")).toBe("(11) 99999-1012");
  });

  it("valor inválido volta como veio, nunca undefined/null", () => {
    expect(formatPhone("123")).toBe("123");
    expect(formatPhone("sem número")).toBe("sem número");
    expect(formatPhone("")).toBe("");
    expect(formatPhone(null)).toBe("");
    expect(formatPhone(undefined)).toBe("");
  });
});
