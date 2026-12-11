// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Skeleton, SkeletonCard } from "./Skeleton";

const css = readFileSync(join(__dirname, "..", "..", "app", "globals.css"), "utf8");
const reducedMotion = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));

afterEach(cleanup);

describe("Skeleton (ui-motion)", () => {
  it("Skeleton sem movimento", () => {
    // O bloco usa os tokens existentes: #27272C em 1400 ms e animação desligada com menos movimento.
    expect(css).toContain("--ink-800: #27272c;");
    expect(css).toMatch(/--duration-shimmer:\s*1400ms;/);
    expect(css).toMatch(/\.fa-skeleton\s*\{[\s\S]*?background-color:\s*var\(--ink-800\);/);
    expect(css).toMatch(/\.fa-skeleton\s*\{[\s\S]*?animation:\s*fa-shimmer var\(--duration-shimmer\) linear infinite;/);
    expect(reducedMotion).toMatch(/\.fa-skeleton,[\s\S]*?animation:\s*none !important;/);

    const { container } = render(<Skeleton />);
    const block = container.firstElementChild as HTMLElement;
    expect(block.className).toContain("fa-skeleton");
    expect(block.className).toContain("bg-raised");
    expect(block.getAttribute("aria-hidden")).toBe("true");
  });

  it("contêiner anuncia aria-busy e rótulo acessível; blocos ficam decorativos", () => {
    render(<SkeletonCard lines={2} label="Carregando elenco" />);
    const status = screen.getByRole("status", { name: "Carregando elenco" });
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.querySelectorAll('[aria-hidden="true"]')).toHaveLength(3);
  });
});
