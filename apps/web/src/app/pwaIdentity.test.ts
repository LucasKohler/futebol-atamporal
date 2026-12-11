import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import manifest from "./manifest";

// next/font/local exige a transformação do Next no build; para ler o viewport do layout no Vitest basta o stub.
vi.mock("next/font/local", () => ({ default: () => ({ variable: "--font-mock" }) }));

import { metadata, viewport } from "./layout";

const iconsDir = join(__dirname, "..", "..", "public", "icons");

function pngSize(file: string) {
  const bytes = readFileSync(join(iconsDir, file));
  expect(bytes.subarray(0, 8).toString("hex"), `${file} deve ser PNG`).toBe("89504e470d0a1a0a");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe("pwa-identity: ícones do app", () => {
  it("manifesto declara 192, 512 e maskable 512 com ?v=2, tamanhos e purpose corretos", () => {
    const icons = manifest().icons ?? [];
    expect(icons).toEqual(
      expect.arrayContaining([
        { src: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icons/icon-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icons/icon-maskable-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ]),
    );
  });

  it("arquivos do manifesto existem em public/icons com as dimensões declaradas", () => {
    for (const [file, size] of [
      ["icon-192.png", 192],
      ["icon-512.png", 512],
      ["icon-maskable-512.png", 512],
    ] as const) {
      expect(pngSize(file)).toEqual({ width: size, height: size });
    }
  });

  it("layout versiona os três ícones e mantém o apple-touch-icon 180 e o badge 96", () => {
    const icons = metadata.icons as
      | {
          icon?: Array<{ url: string; sizes?: string; type?: string }>;
          apple?: Array<{ url: string; sizes?: string; type?: string }>;
        }
      | undefined;
    expect(icons?.icon).toEqual(
      expect.arrayContaining([
        { url: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
        { url: "/icons/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
      ]),
    );
    expect(icons?.apple).toEqual(
      expect.arrayContaining([{ url: "/icons/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" }]),
    );
    expect(pngSize("apple-touch-icon.png")).toEqual({ width: 180, height: 180 });
    expect(pngSize("badge-96.png")).toEqual({ width: 96, height: 96 });
  });
});

describe("pwa-identity: cores do sistema", () => {
  it("manifesto usa #0A0A0B em theme_color e background_color", () => {
    const m = manifest();
    expect(String(m.theme_color).toUpperCase()).toBe("#0A0A0B");
    expect(String(m.background_color).toUpperCase()).toBe("#0A0A0B");
  });

  it("viewport do layout declara themeColor #0A0A0B", () => {
    expect(String(viewport.themeColor).toUpperCase()).toBe("#0A0A0B");
  });
});
