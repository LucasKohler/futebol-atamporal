import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import config from "../../tailwind.config";

/** ui-design-system: famílias tipográficas por papel e escala do design system. */
const theme = config.theme!.extend! as Record<string, Record<string, unknown>>;
const appDir = join(__dirname, "..", "app");
const layout = readFileSync(join(appDir, "layout.tsx"), "utf8");

function expectWoff2(relativePath: string) {
  const file = join(appDir, relativePath);
  expect(existsSync(file), `${relativePath} deve existir`).toBe(true);
  const bytes = readFileSync(file);
  expect(bytes.subarray(0, 4).toString("ascii")).toBe("wOF2");
  expect(bytes.length).toBeGreaterThan(1_000);
}

describe("fontes do design system", () => {
  it("layout carrega Barlow Condensed, Inter, Permanent Marker e Roboto Mono via next/font/local (sem Google Fonts remoto)", () => {
    expect(layout).toMatch(/import localFont from "next\/font\/local"/);
    expect(layout).not.toMatch(/next\/font\/google/);
    expect(layout).not.toMatch(/fonts\.googleapis|fonts\.gstatic|https?:\/\//);
    expect(layout.match(/localFont\(/g)).toHaveLength(4);
    for (const v of ["--font-inter", "--font-barlow", "--font-marker", "--font-roboto-mono"]) expect(layout).toContain(v);
  });

  it("todos os arquivos referenciados pelo layout são WOFF2 locais", () => {
    const paths = [...layout.matchAll(/(?:path|src): "([^"]+\.woff2)"/g)].map((match) => match[1]);
    expect(paths.length).toBeGreaterThanOrEqual(7);
    for (const path of paths) expectWoff2(path);
  });

  it("Barlow Condensed cobre 700/800 normal e itálico em arquivos locais", () => {
    for (const [file, weight, style] of [
      ["barlow-condensed-700-latin.woff2", "700", "normal"],
      ["barlow-condensed-800-latin.woff2", "800", "normal"],
      ["barlow-condensed-700-latin-italic.woff2", "700", "italic"],
      ["barlow-condensed-800-latin-italic.woff2", "800", "italic"],
    ]) {
      expectWoff2(`./fonts/barlow-condensed/${file}`);
      expect(layout).toContain(`path: "./fonts/barlow-condensed/${file}", weight: "${weight}", style: "${style}"`);
    }
  });

  it("Inter, Permanent Marker e Roboto Mono usam WOFF2 Latin locais", () => {
    expectWoff2("./fonts/inter/inter-latin.woff2");
    expectWoff2("./fonts/permanent-marker/permanent-marker-400-latin.woff2");
    expectWoff2("./fonts/roboto-mono/roboto-mono-400-latin.woff2");
    expect(layout).toMatch(/src: "\.\/fonts\/inter\/inter-latin\.woff2",\s*weight: "400 800"/);
    expect(layout).toContain('src: "./fonts/permanent-marker/permanent-marker-400-latin.woff2", weight: "400"');
    expect(layout).toContain('src: "./fonts/roboto-mono/roboto-mono-400-latin.woff2", weight: "400"');
  });

  it("licenças das fontes ficam versionadas junto dos arquivos", () => {
    for (const [folder, license, marker] of [
      ["barlow-condensed", "OFL.txt", "SIL OPEN FONT LICENSE Version 1.1"],
      ["inter", "OFL.txt", "SIL OPEN FONT LICENSE Version 1.1"],
      ["permanent-marker", "LICENSE.txt", "Apache License"],
      ["roboto-mono", "OFL.txt", "SIL OPEN FONT LICENSE Version 1.1"],
    ]) {
      const file = join(appDir, "fonts", folder, license);
      expect(existsSync(file), `${folder}/${license} deve existir`).toBe(true);
      expect(readFileSync(file, "utf8")).toContain(marker);
    }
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
