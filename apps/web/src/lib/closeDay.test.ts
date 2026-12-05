import { describe, expect, it } from "vitest";
import { feeLaunchSummary, presenceSummary } from "./closeDay";

const p = (id: string, present = true, playedGoalkeeper = false) => ({ playerProfileId: id, present, playedGoalkeeper });

describe("Fim e melhores", () => {
  it("só avulsos presentes recebem diária; mensalistas ativos não", () => {
    const players = [p("a"), p("b"), p("c"), p("m1"), p("m2"), p("x", false)];
    expect(feeLaunchSummary(players, new Set(["m1", "m2"]), 25)).toEqual({ casual: 3, monthly: 2, fee: 25 });
  });

  it("sem dados de vínculo não inventa número", () => {
    expect(feeLaunchSummary([p("a")], null, 25)).toEqual({ casual: null, monthly: null, fee: 25 });
  });

  it("resumo de presença", () => {
    expect(presenceSummary([p("a", true, true), p("b"), p("c", false)])).toBe("2 presentes · 1 no gol");
  });
});
