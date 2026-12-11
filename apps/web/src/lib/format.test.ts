import { describe, expect, it } from "vitest";
import { peladaName } from "./format";

describe("peladaName", () => {
  it("usa o título salvo e descarta espaços nas pontas", () => {
    expect(peladaName({ title: "  Pelada dos Amigos  ", startsAt: "2026-12-12T23:00:00Z" })).toBe("Pelada dos Amigos");
  });

  it("nome padrão pelo dia: sábado sem título vira Pelada de sábado", () => {
    expect(peladaName({ title: null, startsAt: "2026-12-12T23:00:00Z" })).toBe("Pelada de sábado");
  });

  it("partida de sábado sem título: título vazio usa Pelada de sábado", () => {
    expect(peladaName({ title: "", startsAt: "2026-12-12T23:00:00Z" })).toBe("Pelada de sábado");
  });

  it("23:30 BRT de sexta continua sexta", () => {
    // 2026-12-12T02:30:00Z = sexta 11/12 às 23:30 em America/Sao_Paulo.
    expect(peladaName({ title: null, startsAt: "2026-12-12T02:30:00Z" })).toBe("Pelada de sexta");
  });

  it("título só com espaços cai no nome padrão pelo dia", () => {
    expect(peladaName({ title: "   ", startsAt: "2026-12-12T23:00:00Z" })).toBe("Pelada de sábado");
  });
});
