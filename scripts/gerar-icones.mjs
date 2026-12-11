#!/usr/bin/env node
// Gera os ícones PWA do protótipo A (openspec/changes/ux-fluidez-pos-deploy/prototipos/A-icone-do-app.html).
// O SVG da quadra e o monograma "FA" vêm do protótipo; o Playwright (dependência de apps/web) renderiza
// cada composição num viewport quadrado e grava o PNG no tamanho exato.
//
// Uso (da raiz do repo): node scripts/gerar-icones.mjs
// Saída: apps/web/public/icons/{icon-192,icon-512,icon-maskable-512,apple-touch-icon,badge-96}.png
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const webDir = join(root, "apps", "web");
const outDir = join(webDir, "public", "icons");
const changeName = "ux-fluidez-pos-deploy";
const changesDir = join(root, "openspec", "changes");
const prototype = join("prototipos", "A-icone-do-app.html");
const activePrototype = join(changesDir, changeName, prototype);
const archiveDir = join(changesDir, "archive");
const archivedChange = existsSync(activePrototype) ? undefined : readdirSync(archiveDir)
  .find((entry) => entry.endsWith(`-${changeName}`) && existsSync(join(archiveDir, entry, prototype)));
const protoPath = archivedChange ? join(archiveDir, archivedChange, prototype) : activePrototype;
const fontPath = join(
  webDir,
  "src",
  "app",
  "fonts",
  "barlow-condensed",
  "barlow-condensed-800-latin-italic.woff2",
);

const BRAND = "#FFC20E";
const BACKGROUND = "#0A0A0B";

/** Playwright é dependência de apps/web; resolve a partir do package.json do app. */
function loadPlaywright() {
  const fromWeb = createRequire(pathToFileURL(join(webDir, "package.json")).href);
  for (const name of ["@playwright/test", "playwright", "playwright-core"]) {
    try {
      const mod = fromWeb(name);
      if (mod.chromium) return mod.chromium;
    } catch {
      // tenta o próximo pacote
    }
  }
  throw new Error(
    "Playwright não encontrado em apps/web. Rode `npm --prefix apps/web ci` antes de gerar os ícones.",
  );
}

/** Extrai o SVG da quadra do protótipo A (primeiro viewBox 0 0 120 120). */
function artSvgFromPrototype() {
  const html = readFileSync(protoPath, "utf8");
  const match = html.match(/<svg\b[^>]*viewBox="0 0 120 120"[^>]*>[\s\S]*?<\/svg>/i);
  if (!match) throw new Error(`SVG da quadra não encontrado em ${protoPath}`);
  const inner = match[0].replace(/^<svg\b[^>]*>/i, "").replace(/<\/svg>\s*$/i, "");
  // Sem class/aria do Tailwind do protótipo: o enquadramento vem do CSS da composição.
  return `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${inner}</svg>`;
}

const fontBase64 = readFileSync(fontPath).toString("base64");
const artSvg = artSvgFromPrototype();

/**
 * Composição de um ícone.
 * No maskable a arte e o monograma ficam dentro da área segura de 80% (o launcher recorta o anel externo).
 * No badge não entra a quadra: só o monograma branco sobre fundo transparente, como no protótipo A.
 * @param {object} opts
 * @param {number} opts.size lado em px
 * @param {boolean} [opts.maskable] arte dentro da área segura de 80%
 * @param {boolean} [opts.transparent] fundo transparente (badge)
 * @param {string} [opts.textColor] cor do monograma
 */
function iconHtml({ size, maskable = false, transparent = false, textColor = BRAND }) {
  const background = transparent ? "transparent" : BACKGROUND;
  const safeInset = maskable ? "10%" : "0";
  const artWidth = maskable ? 90 : 82;
  const artOffset = maskable ? -5 : -8;
  // No maskable o "safe" mede 80% do lado; o monograma acompanha essa caixa.
  const box = maskable ? size * 0.8 : size;
  const fontSize = box * (transparent ? 0.48 : maskable ? 0.47 : 0.43);
  const art = transparent ? "" : `<div class="art">${artSvg}</div>`;
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><style>
  @font-face {
    font-family: "Barlow Condensed";
    font-style: italic;
    font-weight: 800;
    src: url(data:font/woff2;base64,${fontBase64}) format("woff2");
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${size}px; height: ${size}px; background: ${background}; overflow: hidden; }
  .icon { position: relative; width: 100%; height: 100%; background: ${background}; overflow: hidden; }
  .safe { position: absolute; inset: ${safeInset}; }
  .art {
    position: absolute; width: ${artWidth}%; aspect-ratio: 1 / 1;
    right: ${artOffset}%; bottom: ${artOffset}%;
    color: ${BRAND}; opacity: 0.3;
  }
  .art svg { display: block; width: 100%; height: 100%; }
  .fa {
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
    font-family: "Barlow Condensed", sans-serif; font-style: italic; font-weight: 800;
    font-size: ${fontSize.toFixed(2)}px;
    line-height: 1; letter-spacing: -0.02em; color: ${textColor};
    -webkit-font-smoothing: antialiased; user-select: none;
  }
</style></head>
<body><div class="icon"><div class="safe">${art}<div class="fa">FA</div></div></div></body></html>`;
}

const ICONS = [
  { file: "icon-192.png", size: 192 },
  { file: "icon-512.png", size: 512 },
  { file: "icon-maskable-512.png", size: 512, maskable: true },
  { file: "apple-touch-icon.png", size: 180 },
  { file: "badge-96.png", size: 96, transparent: true, textColor: "#FFFFFF" },
];

/** Lê largura/altura do IHDR do PNG para conferir o resultado. */
function pngSize(buffer) {
  const signature = buffer.readUInt32BE(0);
  if (signature !== 0x89504e47) throw new Error("arquivo gerado não é um PNG");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

const chromium = loadPlaywright();
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
try {
  for (const icon of ICONS) {
    const page = await browser.newPage({
      viewport: { width: icon.size, height: icon.size },
      deviceScaleFactor: 1,
    });
    try {
      await page.setContent(iconHtml(icon), { waitUntil: "load" });
      await page.evaluate(async () => {
        await document.fonts.ready;
        if (!document.fonts.check('italic 800 20px "Barlow Condensed"')) {
          throw new Error("fonte Barlow Condensed itálico 800 não carregou");
        }
      });
      const png = await page.screenshot({
        clip: { x: 0, y: 0, width: icon.size, height: icon.size },
        omitBackground: icon.transparent === true,
      });
      const { width, height } = pngSize(png);
      if (width !== icon.size || height !== icon.size) {
        throw new Error(`${icon.file}: esperado ${icon.size}×${icon.size}, gerado ${width}×${height}`);
      }
      const outPath = join(outDir, icon.file);
      writeFileSync(outPath, png);
      console.log(`✔ ${icon.file} — ${width}×${height}`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}

console.log(`\n${ICONS.length} ícones gerados em apps/web/public/icons`);
