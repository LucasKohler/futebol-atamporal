import { describe, expect, it } from "vitest";
import { openingText } from "./openings";

describe("Aberturas da lista", () => {
  it("próxima abertura no fuso do grupo", () => {
    expect(openingText("2026-12-08T15:00:00Z", "America/Sao_Paulo")).toBe("Terça, 08/12 · 12:00");
  });
  it("sem agenda mostra traço", () => {
    expect(openingText(null, "America/Sao_Paulo")).toBe("—");
  });
});
