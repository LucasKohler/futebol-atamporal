import { describe, expect, it } from "vitest";
import type { PlayerRole } from "./api";
import { formatRating, validateRatings } from "./ratings";

describe("validateRatings", () => {
  it("accepts zero and keeps an empty goalkeeper rating as null", () => {
    expect(validateRatings({ lineRating: "0", canPlayGoalkeeper: true, goalkeeperRating: "" })).toEqual({
      ok: true,
      value: { lineRating: 0, canPlayGoalkeeper: true, goalkeeperRating: null },
    });
    expect(validateRatings({ lineRating: "7,5", canPlayGoalkeeper: true, goalkeeperRating: "0" })).toEqual({
      ok: true,
      value: { lineRating: 7.5, canPlayGoalkeeper: true, goalkeeperRating: 0 },
    });
  });

  it("omits primaryRole when it is not provided", () => {
    const result = validateRatings({ lineRating: "6", canPlayGoalkeeper: true, goalkeeperRating: "" });
    expect(result).toEqual({
      ok: true,
      value: { lineRating: 6, canPlayGoalkeeper: true, goalkeeperRating: null },
    });
    expect(result.ok && Object.hasOwn(result.value, "primaryRole")).toBe(false);
  });

  it("includes Line when explicitly provided as primary role", () => {
    expect(validateRatings({ lineRating: "6", canPlayGoalkeeper: true, goalkeeperRating: "", primaryRole: "Line" })).toEqual({
      ok: true,
      value: { lineRating: 6, canPlayGoalkeeper: true, goalkeeperRating: null, primaryRole: "Line" },
    });
  });

  it("keeps Goalkeeper as primary role when the player is apt to play goalkeeper", () => {
    expect(validateRatings({ lineRating: "6", canPlayGoalkeeper: true, goalkeeperRating: "", primaryRole: "Goalkeeper" })).toEqual({
      ok: true,
      value: { lineRating: 6, canPlayGoalkeeper: true, goalkeeperRating: null, primaryRole: "Goalkeeper" },
    });
  });

  it("requires goalkeeper aptitude to set Goalkeeper as primary role", () => {
    const result = validateRatings({ lineRating: "6", canPlayGoalkeeper: false, goalkeeperRating: "", primaryRole: "Goalkeeper" });
    expect(result).toEqual({ ok: false, error: expect.stringContaining("Apto para o gol") });
  });

  it("rejects an invalid primary role", () => {
    const result = validateRatings({
      lineRating: "6",
      canPlayGoalkeeper: true,
      goalkeeperRating: "",
      primaryRole: "Defender" as PlayerRole,
    });
    expect(result.ok).toBe(false);
  });

  it.each(["-1", "10.01", "11", "abc", "5.555"])("rejects line rating %s", (value) => {
    expect(validateRatings({ lineRating: value, canPlayGoalkeeper: false, goalkeeperRating: "" }).ok).toBe(false);
  });

  it("requires a line rating", () => {
    expect(validateRatings({ lineRating: " ", canPlayGoalkeeper: false, goalkeeperRating: "" }).ok).toBe(false);
  });

  it("requires goalkeeper aptitude to store a goalkeeper rating", () => {
    const result = validateRatings({ lineRating: "5", canPlayGoalkeeper: false, goalkeeperRating: "8" });
    expect(result).toEqual({ ok: false, error: expect.stringContaining("Apto para o gol") });
  });
});

describe("formatRating", () => {
  it("distinguishes absent from zero", () => {
    expect(formatRating(null)).toBe("sem nota");
    expect(formatRating(0)).toBe("0");
    expect(formatRating(7.25)).toBe("7,25");
  });
});
