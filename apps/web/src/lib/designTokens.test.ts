import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Design system "Futebol Atemporal" (references/stitch-export-2026-12/design_system_futebol_atemporal.md).
 * Fonte de verdade dos tokens: variáveis CSS no :root de src/app/globals.css.
 */
const SRC = join(__dirname, "..");
const css = readFileSync(join(SRC, "app", "globals.css"), "utf8");

/** Lê o primeiro bloco `:root { ... }` e resolve `var(--x)` recursivamente. */
function rootVars(text: string): Record<string, string> {
  const start = text.indexOf(":root");
  const open = text.indexOf("{", start);
  let depth = 0;
  let end = open;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    if (text[i] === "}" && --depth === 0) {
      end = i;
      break;
    }
  }
  const body = text.slice(open + 1, end).replace(/\/\*[\s\S]*?\*\//g, "");
  const vars: Record<string, string> = {};
  for (const m of body.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) vars[m[1]] = m[2].trim();
  return vars;
}

const vars = rootVars(css);
function token(name: string, seen = new Set<string>()): string {
  const raw = vars[name];
  if (raw === undefined) throw new Error(`token --${name} ausente em globals.css`);
  const ref = /^var\(--([a-z0-9-]+)\)$/i.exec(raw);
  if (!ref) return raw;
  if (seen.has(name)) throw new Error(`ciclo em --${name}`);
  seen.add(name);
  return token(ref[1], seen);
}

const norm = (v: string) => v.trim().toLowerCase();

const SEMANTIC: Record<string, string> = {
  "bg-page": "#0a0a0b",
  surface: "#1c1c20",
  "surface-subtle": "#121214",
  "surface-raised": "#27272c",
  "surface-selected": "#2b2105",
  "text-primary": "#f5f5f4",
  "text-secondary": "#c8c8d0",
  "text-muted": "#a1a1aa",
  "text-placeholder": "#8a8a94",
  "text-on-brand": "#050506",
  "text-on-color": "#ffffff",
  "text-brand": "#ffc20e",
  "border-subtle": "#3a3a41",
  "border-control": "#6e6e78",
  "focus-ring": "#ffdf5e",
  "action-primary": "#ffc20e",
  "action-primary-pressed": "#f0a800",
  "action-danger": "#dc2626",
  "brand-highlight": "#ffdf5e",
  "brand-deep": "#c98500",
  "success-text": "#4ade80",
  "success-bg": "#0d2617",
  "warning-text": "#ffa94d",
  "warning-bg": "#2e1b07",
  "danger-text": "#f87171",
  "danger-bg": "#2d1113",
  "info-text": "#d4d4d8",
  "info-bg": "#27272c",
  "team-orange": "#ff6a13",
  "team-orange-text": "#ffa94d",
  "team-red": "#ef4444",
  "team-red-text": "#f87171",
  "team-black": "#0a0a0a",
  "team-green": "#22c55e",
  "team-green-text": "#4ade80",
  "podium-gold": "#ffc20e",
  "podium-silver": "#c9cdd2",
  "podium-bronze": "#f08c1a",
};

function hexToRgb(hex: string): [number, number, number] {
  const h = norm(hex).replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

describe("tokens semânticos do tema escuro", () => {
  it.each(Object.entries(SEMANTIC))("--%s = %s", (name, value) => {
    expect(norm(token(name))).toBe(value);
  });

  it("scrim é preto a 64%", () => {
    expect(norm(token("scrim")).replace(/\s/g, "")).toMatch(/^(#000000a3|rgba\(0,0,0,0?\.64\))$/);
  });

  it("tokens de movimento do design system", () => {
    expect(token("duration-instant")).toBe("80ms");
    expect(token("duration-fast")).toBe("120ms");
    expect(token("duration-base")).toBe("200ms");
    expect(token("duration-slow")).toBe("280ms");
    expect(token("duration-exit")).toBe("160ms");
    expect(token("duration-celebrate")).toBe("480ms");
  });
});

describe("contraste WCAG AA dos pares de tokens", () => {
  const pairs: [string, string][] = [
    ["text-primary", "bg-page"],
    ["text-primary", "surface"],
    ["text-secondary", "surface"],
    ["text-muted", "surface"],
    ["text-muted", "bg-page"],
    ["text-on-brand", "action-primary"],
    ["text-brand", "surface"],
    ["success-text", "success-bg"],
    ["warning-text", "warning-bg"],
    ["danger-text", "danger-bg"],
    ["info-text", "info-bg"],
    ["team-orange-text", "surface"],
    ["team-red-text", "surface"],
    ["team-red-text", "bg-page"],
    ["team-green-text", "surface"],
  ];
  it.each(pairs)("%s sobre %s ≥ 4,5:1", (fg, bg) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });
});

/* ---------- Varredura das telas ---------- */

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

const FILES = [...walk(join(SRC, "app")), ...walk(join(SRC, "components"))];
const rel = (p: string) => relative(SRC, p).replace(/\\/g, "/");

/** Cor arbitrária do Tailwind: bg-[#..], text-[#..], border-[#..], from-[#..] etc. */
const ARBITRARY_COLOR = /\b[a-z-]+-\[#[0-9a-fA-F]{3,8}\]/;
/** Aliases Material 3 antigos que o tema escuro remove. */
const M3_ALIAS =
  /\b(?:bg|text|border|ring|outline|fill|stroke|from|to|via|divide|placeholder|decoration|shadow)-(?:on-surface(?:-variant)?|on-background|surface-container(?:-lowest|-low|-high|-highest)?|surface-variant|pitch-green-container|on-primary|secondary-container|on-secondary-container|error-container|on-error-container|outline-variant|outline|primary|secondary|error|surface|background)\b/;

/**
 * Exceções temporárias: arquivos ainda não migrados ao tema novo.
 * A lista SÓ PODE ENCOLHER — cada grupo do tasks.md remove os arquivos que migrou.
 * A tarefa 15.1 zera a lista.
 */
export const PENDING_MIGRATION = new Set<string>([
]);

function offenders(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const f of FILES) {
    const text = readFileSync(f, "utf8");
    const hits: string[] = [];
    for (const [label, re] of [
      ["cor arbitrária", ARBITRARY_COLOR],
      ["alias Material 3", M3_ALIAS],
    ] as const) {
      const m = re.exec(text);
      if (m) hits.push(`${label}: ${m[0]}`);
    }
    if (hits.length) out.set(rel(f), hits);
  }
  return out;
}

describe("telas usam só tokens do design system", () => {
  const found = offenders();

  it("nenhum arquivo fora da lista de exceções usa literal de cor ou alias Material 3", () => {
    const unexpected = [...found].filter(([f]) => !PENDING_MIGRATION.has(f)).map(([f, h]) => `${f} → ${h.join("; ")}`);
    expect(unexpected).toEqual([]);
  });

  it("a lista de exceções não guarda arquivo já migrado (ela só encolhe)", () => {
    const stale = [...PENDING_MIGRATION].filter((f) => !found.has(f));
    expect(stale).toEqual([]);
  });
});

/** Detecta `<select>` nativo em JSX pela AST (ignora comentários e strings; enxerga JSX em texto JSX). */
function hasNativeSelect(fileName: string, source: string): boolean {
  const sourceFile = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const visit = (node: ts.Node): boolean => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      ts.isIdentifier(node.tagName) &&
      node.tagName.text === "select"
    ) {
      return true;
    }
    let found = false;
    ts.forEachChild(node, (child) => {
      if (visit(child)) {
        found = true;
        return true;
      }
      return undefined;
    });
    return found;
  };
  return visit(sourceFile);
}

describe("seletores sem <select> nativo", () => {
  it("nenhum arquivo de produção em src usa <select>", () => {
    const offenders = walk(SRC)
      .filter((file) => hasNativeSelect(file, readFileSync(file, "utf8")))
      .map(rel);
    expect(offenders).toEqual([]);
  });

  it("AST distingue <select> nativo de comentários, strings e do componente <Select>", () => {
    expect(hasNativeSelect("arquivo.tsx", 'const texto = "<select>"; // <select />')).toBe(false);
    expect(hasNativeSelect("arquivo.tsx", "export const A = () => <Select label=\"x\" />;")).toBe(false);
    expect(hasNativeSelect("arquivo.tsx", "export const A = () => <div>// <select /></div>;")).toBe(true);
    expect(hasNativeSelect("arquivo.tsx", "export const A = () => <select />;")).toBe(true);
  });
});

describe("tema sem aliases Material 3 (15.1)", () => {
  it("a lista de exceções está vazia", () => {
    expect([...PENDING_MIGRATION]).toEqual([]);
  });

  it("tailwind.config não expõe mais os nomes antigos e registra as 4 cores dos times", async () => {
    const config = (await import("../../tailwind.config")).default;
    const colors = (config.theme!.extend as { colors: Record<string, unknown> }).colors;
    for (const old of ["background", "on-background", "surface", "on-surface", "on-surface-variant", "surface-container", "pitch-green-container", "primary", "secondary", "error", "outline", "outline-variant"])
      expect(Object.keys(colors)).not.toContain(old);
    const team = colors.team as unknown as Record<string, (o: { opacityValue?: string | number }) => string>;
    for (const name of ["red", "red-text", "orange", "green", "black"]) expect(team[name]({})).toBe(`var(--team-${name})`);
  });

  it("modificador de opacidade gera a cor do token, em vez de cair na borda clara padrão", async () => {
    const config = (await import("../../tailwind.config")).default;
    const css = (
      await postcss([
        tailwindcss({ ...config, content: [{ raw: '<i class="border border-warning/40 bg-page/85 bg-card from-selected">' }] }),
      ]).process("@tailwind base; @tailwind utilities;", { from: undefined })
    ).css;
    expect(css).toMatch(/\.border-warning\\\/40\s*{\s*border-color: color-mix\(in srgb, var\(--warning-text\) calc\(0\.4 \* 100%\), transparent\)/);
    expect(css).toContain(".bg-page\\/85");
    expect(css).toMatch(/\.bg-card\s*{[^}]*background-color: var\(--surface\)/);
    // `border` sem cor usa a borda do tema.
    expect(css).toMatch(/border-color: var\(--border-subtle\)/);
  });
});
