#!/usr/bin/env node
/**
 * Pares lado a lado para a revisão visual do Stitch (change fidelidade-stitch-telas, tarefa 1.2).
 *
 * Para cada pasta de `references/stitch-export-2026-12/` (as 31 telas, ignorando os .md):
 * - renderiza `<pasta>/code.html` em 375 px de largura e grava a página inteira;
 * - lê a captura do app gerada por `e2e/stitch-review.spec.ts` (`<dir>/<pasta>.png`);
 * - compõe `<dir>/pairs/<pasta>.png` com o Stitch à esquerda e o app à direita, na mesma largura.
 *
 * Uso (o diretório é lido de STITCH_REVIEW_DIR ou do 1º argumento, relativo a apps/web):
 *
 *   npm --prefix apps/web run stitch:pairs                     # padrão: apps/web/stitch-review
 *   STITCH_REVIEW_DIR=stitch-review npm --prefix apps/web run stitch:pairs
 *   npm --prefix apps/web run stitch:pairs -- stitch-review
 *
 * Usa só o Chromium do @playwright/test já instalado (nenhuma dependência nova). As capturas do app
 * precisam existir antes: rode `playwright test stitch-review --project=mobile-375` com
 * STITCH_REVIEW_DIR apontando para a mesma pasta.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = resolve(SCRIPT_DIR, "..");
const REPO_ROOT = resolve(WEB_ROOT, "..", "..");
const STITCH_ROOT = join(REPO_ROOT, "references", "stitch-export-2026-12");
const VIEWPORT = { width: 375, height: 812 };

function resolveReviewDir() {
  const raw = process.env.STITCH_REVIEW_DIR ?? process.argv[2] ?? "stitch-review";
  return isAbsolute(raw) ? raw : resolve(WEB_ROOT, raw);
}

function listScreens() {
  return readdirSync(STITCH_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(STITCH_ROOT, entry.name, "code.html")))
    .map((entry) => entry.name)
    .sort();
}

function escapeHtml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function pairHtml(folder, stitchPng, appPng) {
  const label = escapeHtml(folder);
  const img = (alt, buffer) => `<img alt="${alt}" src="data:image/png;base64,${buffer.toString("base64")}">`;
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #0A0A0B; color: #D4D4D8; font: 600 12px/1.4 "Segoe UI", system-ui, sans-serif; }
  main { display: flex; align-items: flex-start; gap: 8px; padding: 8px; }
  figure { margin: 0; width: ${VIEWPORT.width}px; }
  figcaption { display: flex; justify-content: space-between; gap: 8px; padding: 0 2px 6px; }
  figcaption span:last-child { color: #8A8A94; font-weight: 400; }
  img { display: block; width: ${VIEWPORT.width}px; height: auto; background: #050506; }
</style></head>
<body><main>
  <figure><figcaption><span>Stitch</span><span>${label}</span></figcaption>${img("Referência do Stitch", stitchPng)}</figure>
  <figure><figcaption><span>App</span><span>${label}</span></figcaption>${img("Captura do app", appPng)}</figure>
</main></body></html>`;
}

async function main() {
  if (!existsSync(STITCH_ROOT)) {
    throw new Error(`Pasta de referências não encontrada: ${STITCH_ROOT}`);
  }
  const screens = listScreens();
  const reviewDir = resolveReviewDir();
  const pairsDir = join(reviewDir, "pairs");
  mkdirSync(pairsDir, { recursive: true });

  const browser = await chromium.launch();
  const referencePage = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const composePage = await browser.newPage({ viewport: { width: VIEWPORT.width * 2 + 24, height: 1000 }, deviceScaleFactor: 1 });

  const missing = [];
  let composed = 0;
  try {
    for (const folder of screens) {
      const appCapture = join(reviewDir, `${folder}.png`);
      if (!existsSync(appCapture)) {
        missing.push(folder);
        console.warn(`sem captura do app: ${appCapture}`);
        continue;
      }

      await referencePage.goto(pathToFileURL(join(STITCH_ROOT, folder, "code.html")).href, { waitUntil: "load" });
      await referencePage.evaluate(() => document.fonts.ready);
      await referencePage.waitForTimeout(800); // o Tailwind do CDN injeta o CSS depois do load
      const stitchPng = await referencePage.screenshot({ fullPage: true, animations: "disabled" });

      const appPng = readFileSync(appCapture);
      await composePage.setContent(pairHtml(folder, stitchPng, appPng), { waitUntil: "load" });
      await composePage.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
      await composePage.screenshot({ path: join(pairsDir, `${folder}.png`), fullPage: true });

      composed += 1;
      console.log(`par ${composed}/${screens.length}: ${folder}`);
    }
  } finally {
    await browser.close();
  }

  console.log(`\n${composed} par(es) em ${pairsDir}`);
  if (missing.length > 0) {
    console.error(`${missing.length} tela(s) sem captura do app: ${missing.join(", ")}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
