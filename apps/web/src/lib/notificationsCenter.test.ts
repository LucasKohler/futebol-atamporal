import { describe, expect, it } from "vitest";
import { CATEGORY_SYMBOL, groupByPeriod, plainTitle } from "./notifications";

describe("Central de avisos", () => {
  const now = Date.parse("2026-12-04T15:00:00Z");
  const at = (minAgo: number) => new Date(now - minAgo * 60_000).toISOString();

  it("agrupa últimas 24 horas e anteriores", () => {
    const groups = groupByPeriod([{ id: "a", createdAt: at(1) }, { id: "b", createdAt: at(60 * 25) }, { id: "c", createdAt: at(3) }], now);
    expect(groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ["Últimas 24 horas", ["a", "c"]],
      ["Anteriores", ["b"]],
    ]);
  });

  it("sem avisos não gera grupo", () => {
    expect(groupByPeriod([], now)).toEqual([]);
  });

  it("título sem o emoji do servidor", () => {
    expect(plainTitle("⚽ Lista da pelada liberada!")).toBe("Lista da pelada liberada!");
    expect(plainTitle("Pix confirmado")).toBe("Pix confirmado");
  });

  it("toda categoria conhecida tem ícone de linha", () => {
    for (const c of ["MatchOpen", "WaitlistPromoted", "DrawPublished", "MatchCompleted", "RegistrationReminder", "PaymentReminder", "AdminBroadcast"])
      expect(CATEGORY_SYMBOL[c]).toBeTruthy();
  });
});
