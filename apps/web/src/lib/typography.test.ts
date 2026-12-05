import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import config from "../../tailwind.config";

/** ui-design-system: famílias tipográficas por papel e escala do design system. */
const theme = config.theme!.extend! as Record<string, Record<string, unknown>>;
const layout = readFileSync(join(__dirname, "..", "app", "layout.tsx"), "utf8");

describe("fontes do design system", () => {
  it("layout carrega Barlow Condensed, Inter, Permanent Marker e Roboto Mono via next/font (sem CDN)", () => {
    expect(layout).toMatch(/import \{[^}]*Barlow_Condensed[^}]*Inter[^}]*Permanent_Marker[^}]*Roboto_Mono[^}]*\} from "next\/font\/google"/);
    for (const v of ["--font-inter", "--font-barlow", "--font-marker", "--font-roboto-mono"]) expect(layout).toContain(v);
    expect(layout).not.toMatch(/fonts\.googleapis|cdn\./);
  });

  it("Barlow inclui 700/800 e itálico", () => {
    expect(layout).toMatch(/Barlow_Condensed\(\{[\s\S]*weight: \["700", "800"\][\s\S]*style: \["normal", "italic"\]/);
  });

  it("famílias: sans=Inter, display=Barlow, marker, mono", () => {
    const ff = theme.fontFamily as Record<string, string[]>;
    expect(ff.sans[0]).toBe("var(--font-inter)");
    expect(ff.display[0]).toBe("var(--font-barlow)");
    expect(ff.marker[0]).toBe("var(--font-marker)");
    expect(ff.mono[0]).toBe("var(--font-roboto-mono)");
  });

  it("tema escuro no <body> e na cor da barra do navegador", () => {
    expect(layout).toContain("bg-page");
    expect(layout).toContain('themeColor: "#0a0a0b"');
  });
});

describe("escala tipográfica", () => {
  const fs = theme.fontSize as Record<string, [string, { lineHeight: string; fontWeight: string; letterSpacing?: string }]>;
  it.each([
    ["display-score", "47px", "47px", "800"],
    ["display-screen", "33px", "34px", "800"],
    ["display-card", "23px", "26px", "700"],
    ["display-hero", "32px", "32px", "800"],
    ["display-brand", "21px", "24px", "800"],
    ["display-stat", "26px", "28px", "800"],
    ["brush", "42px", "44px", "400"],
    ["title-lg", "28px", "36px", "600"],
    ["title", "20px", "28px", "600"],
    ["subtitle", "16px", "24px", "600"],
    ["body-lg", "16px", "24px", "400"],
    ["body", "14px", "20px", "400"],
    ["body-strong", "14px", "20px", "600"],
    ["button", "14px", "20px", "600"],
    ["label", "12px", "16px", "600"],
    ["caption", "12px", "16px", "400"],
    ["overline", "10px", "12px", "800"],
    ["code", "14px", "20px", "400"],
  ])("%s = %s/%s peso %s", (name, size, lh, weight) => {
    expect(fs[name]).toBeDefined();
    expect(fs[name][0]).toBe(size);
    expect(fs[name][1].lineHeight).toBe(lh);
    expect(fs[name][1].fontWeight).toBe(weight);
  });
});
