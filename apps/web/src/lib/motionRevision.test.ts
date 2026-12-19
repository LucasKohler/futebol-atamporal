import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MOTION_MS,
  SUMULA_MAX_MS,
  canUseEmphasis,
  cascadeDelays,
  shouldAnimateHero,
  transitionFor,
  type MotionKind,
} from "./motion";

/** ui-motion — references/stitch-export-2026-12/anima_es_movimento_revis_o.md */
const css = readFileSync(join(__dirname, "..", "app", "globals.css"), "utf8");

describe("tokens de movimento (revisão Stitch 12/2026)", () => {
  it("durações do design system, incluindo ambient, shimmer e stagger", () => {
    expect(MOTION_MS).toEqual({
      instant: 80,
      fast: 120,
      base: 200,
      slow: 280,
      exit: 160,
      celebrate: 480,
      ambient: 2400,
      shimmer: 1400,
      stagger: 40,
    });
  });

  it.each([
    ["duration-ambient", "2400ms"],
    ["duration-shimmer", "1400ms"],
    ["duration-stagger", "40ms"],
  ])("--%s existe no :root com %s", (name, value) => {
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- nome e valor vêm da tabela fixa deste teste.
    expect(css).toMatch(new RegExp(`--${name}:\\s*${value};`));
  });

  it.each([
    "fa-score-digit-up",
    "fa-score-digit-down",
    "fa-team-flash",
    "fa-cascade-in",
    "fa-celebrate-pop",
    "fa-celebrate-ring",
    "fa-field-shake",
    "fa-stadium-light",
    "fa-shimmer",
    "fa-verify-dot",
    "fa-menu-in",
    "fa-toast-in",
    "fa-toast-out",
    "fa-row-move",
    "fa-pop-bump",
    "fa-stage-in",
    "fa-promote-glow",
  ])("keyframe %s existe", (name) => {
    expect(css).toContain(`@keyframes ${name}`);
  });

  it("menos movimento troca tudo por fade de 120 ms e para loops (luz do estádio fixa em 0,28)", () => {
    const reduced = css.slice(css.indexOf("prefers-reduced-motion: reduce"));
    expect(reduced).toMatch(/fa-reduced-fade/);
    expect(css).toContain("@keyframes fa-reduced-fade");
    expect(reduced).toMatch(/--stadium-light-opacity:\s*0?\.28/);
  });
});

describe("regras invioláveis", () => {
  it("emphasis só em durações ≥ 200 ms", () => {
    expect(canUseEmphasis(120)).toBe(false);
    expect(canUseEmphasis(199)).toBe(false);
    expect(canUseEmphasis(200)).toBe(true);
    expect(canUseEmphasis(480)).toBe(true);
  });

  it("revelação das 3 camisas: Laranja 0, Vermelho 40, Verde 80 ms, tudo dentro de 280 ms", () => {
    const delays = cascadeDelays(3);
    expect(delays).toEqual([0, 40, 80]);
    expect(Math.max(...delays) + MOTION_MS.base).toBeLessThanOrEqual(280);
  });

  it("cascada longa nunca passa do teto da súmula", () => {
    const delays = cascadeDelays(30);
    expect(Math.max(...delays) + MOTION_MS.base).toBeLessThanOrEqual(SUMULA_MAX_MS);
  });

  const kinds: MotionKind[] = [
    "press",
    "hover",
    "sheet-open",
    "sheet-close",
    "toast-in",
    "toast-out",
    "menu-open",
    "menu-close",
    "stage",
    "celebrate",
    "score",
    "cascade",
    "nav-capsule",
  ];

  it("saída sempre mais rápida que a entrada", () => {
    expect(transitionFor("sheet-close", false).durationMs).toBeLessThan(transitionFor("sheet-open", false).durationMs);
    expect(transitionFor("toast-out", false).durationMs).toBeLessThan(transitionFor("toast-in", false).durationMs);
    expect(transitionFor("menu-close", false).durationMs).toBeLessThan(transitionFor("menu-open", false).durationMs);
  });

  it("valores da referência", () => {
    expect(transitionFor("sheet-open", false)).toMatchObject({ durationMs: 280, easing: "enter" });
    expect(transitionFor("sheet-close", false)).toMatchObject({ durationMs: 160, easing: "exit" });
    expect(transitionFor("celebrate", false)).toMatchObject({ durationMs: 480, easing: "emphasis" });
    expect(transitionFor("press", false)).toMatchObject({ durationMs: 120, easing: "standard" });
    expect(transitionFor("hover", false)).toMatchObject({ durationMs: 80, easing: "standard" });
    expect(transitionFor("nav-capsule", false)).toMatchObject({ durationMs: 200, easing: "standard" });
    expect(transitionFor("stage", false)).toMatchObject({ durationMs: 280, easing: "emphasis" });
    expect(transitionFor("menu-close", false)).toMatchObject({ durationMs: 80, easing: "exit" });
  });

  it.each(kinds)("emphasis nunca abaixo de 200 ms (%s)", (kind) => {
    const t = transitionFor(kind, false);
    if (t.easing === "emphasis") expect(t.durationMs).toBeGreaterThanOrEqual(200);
  });

  it.each(kinds)("menos movimento vira fade de 120 ms sem transform (%s)", (kind) => {
    expect(transitionFor(kind, true)).toEqual({ durationMs: 120, easing: "standard", fadeOnly: true });
  });

  it("súmula: placar e cascata cabem em 300 ms", () => {
    expect(transitionFor("score", false).durationMs).toBeLessThanOrEqual(SUMULA_MAX_MS);
    expect(transitionFor("score", false).easing).not.toBe("emphasis");
  });
});

describe("Hero anima só na 1ª abertura da sessão ou ao mudar de etapa", () => {
  function memoryStore() {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  }

  it("primeira vez anima; voltar à Home na mesma etapa não anima", () => {
    const s = memoryStore();
    expect(shouldAnimateHero(s, "confirm")).toBe(true);
    expect(shouldAnimateHero(s, "confirm")).toBe(false);
  });

  it("mudança de etapa anima de novo", () => {
    const s = memoryStore();
    shouldAnimateHero(s, "confirm");
    expect(shouldAnimateHero(s, "play")).toBe(true);
    expect(shouldAnimateHero(s, "play")).toBe(false);
  });

  it("sem storage (modo privado) anima sem lançar erro", () => {
    expect(shouldAnimateHero(null, "confirm")).toBe(true);
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(shouldAnimateHero(broken, "confirm")).toBe(true);
  });
});
