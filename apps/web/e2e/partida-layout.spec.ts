import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createState, MOCK_NOW, mockApi } from "./fixtures/mock-api";

/**
 * Regressão visual da tela /partida do admin com inscrições abertas (375 px da referência):
 *
 * 1. O banner "Etapa 1 de 4 · Gerenciar rodada" (`AdminRoundBar`) grudava no topo ao rolar
 *    (`sticky top-14 z-20`); ele precisa sair naturalmente da viewport, sem derrubar o
 *    cabeçalho global nem a navegação inferior.
 * 2. O rótulo CONFIRMADOS do primeiro `StatCard` transbordava o próprio cartão em
 *    320/360/375 px; o texto medido com `Range` tem de caber inteiro (uma linha) dentro
 *    da borda do seu cartão, mantendo a grade de 3 legível e alinhada.
 *
 * Comparação geométrica (caixas do `Range`), sem snapshot de fonte:
 *
 *   npm --prefix apps/web run test:e2e -- partida-layout --project=mobile-375
 *
 * Com `E2E_LAYOUT_SHOTS_DIR` definido, grava `partida-<largura>-topo.png` e
 * `partida-<largura>-scrolled.png` nesse diretório para o orquestrador conferir.
 */

const FIXED_NOW = new Date(MOCK_NOW);
const WIDTHS = [320, 360, 375] as const;
const SHOTS_DIR = process.env.E2E_LAYOUT_SHOTS_DIR;

type Box = { top: number; bottom: number; left: number; right: number; width: number; height: number };

type StatGeometry = {
  label: string;
  card: Box;
  text: Box;
  rects: number;
  lines: number;
};

/** Admin ativo com a lista aberta (mesma simulação das capturas do Stitch), na tela /partida. */
async function openAdminMatch(page: Page) {
  const state = createState({ authenticated: true, stage: "registration-open" });
  state.user.memberships[0].role = "Admin";
  state.group.role = "Admin";
  await mockApi(page, state);
  await page.clock.setFixedTime(FIXED_NOW);
  await page.goto("/partida", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("GERENCIAR LISTA").first()).toBeVisible();
  await expect(page.getByText("CONFIRMADOS", { exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/**
 * Mede cada rótulo dos três StatCards com `Range` sobre o nó de texto e compara com a
 * borda do cartão pai (`Range.getBoundingClientRect()` é a caixa de layout do texto, não
 * a caixa do elemento — é ela que denuncia o transbordo do rótulo mais comprido).
 */
async function measureStats(page: Page): Promise<StatGeometry[]> {
  return page.evaluate(() => {
    const toBox = (rect: DOMRect): StatGeometry["card"] => ({
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
      width: rect.width,
      height: rect.height,
    });
    const labels = [...document.querySelectorAll("span")]
      .filter((el) => ["CONFIRMADOS", "LIVRES", "NA FILA"].includes(el.textContent?.trim() ?? ""))
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    return labels.map((label) => {
      const card = label.parentElement!;
      const textNode = [...label.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
      const range = document.createRange();
      if (textNode) range.selectNodeContents(textNode);
      else range.selectNodeContents(label);
      const text = toBox(range.getBoundingClientRect());
      const rects = range.getClientRects().length;
      return { label: label.textContent?.trim() ?? "", card: toBox(card.getBoundingClientRect()), text, rects, lines: rects };
    });
  });
}

async function bannerBox(page: Page): Promise<Box> {
  const banner = page.getByRole("navigation", { name: "Atalhos do admin" });
  await expect(banner).toBeVisible();
  return banner.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right, width: rect.width, height: rect.height };
  });
}

async function shot(page: Page, width: number, phase: "topo" | "scrolled") {
  if (!SHOTS_DIR) return;
  mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOTS_DIR, `partida-${width}-${phase}.png`), animations: "disabled" });
}

test.describe("/partida admin · banner sai ao rolar e CONFIRMADOS cabe no cartão", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "mobile-375", "as medições rodam no viewport mobile-375");
  });

  for (const width of WIDTHS) {
    test(`${width}px · rótulos dentro dos cartões e banner rolando para fora`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 812 });
      await openAdminMatch(page);

      // --- Grade de 3 StatCards: texto inteiro dentro da borda do próprio cartão. ---
      const stats = await measureStats(page);
      console.log(`PARTIDA_LAYOUT ${width}px ${JSON.stringify(stats)}`);
      expect(stats.map((stat) => stat.label)).toEqual(["CONFIRMADOS", "LIVRES", "NA FILA"]);
      for (const stat of stats) {
        // Tolerância de 0,5 px: a caixa do Range é a caixa de layout do texto.
        expect(stat.text.left, `${stat.label} vaza pela esquerda em ${width}px`).toBeGreaterThanOrEqual(stat.card.left + 0.5);
        expect(stat.text.right, `${stat.label} vaza pela direita em ${width}px`).toBeLessThanOrEqual(stat.card.right - 0.5);
        expect(stat.text.top, `${stat.label} vaza pelo topo em ${width}px`).toBeGreaterThanOrEqual(stat.card.top + 0.5);
        expect(stat.text.bottom, `${stat.label} vaza pela base em ${width}px`).toBeLessThanOrEqual(stat.card.bottom - 0.5);
      }
      const confirmed = stats[0];
      // "Inteiro" é uma linha só: quebrar CONFIRMADOS em duas linhas mudaria a leitura da grade.
      expect(confirmed.rects, "CONFIRMADOS tem de ficar numa linha só").toBe(1);
      // Grade de 3 legível: cartões alinhados no topo, mesma altura e da esquerda para a direita.
      expect(stats[1].card.top).toBeCloseTo(stats[0].card.top, 1);
      expect(stats[2].card.top).toBeCloseTo(stats[0].card.top, 1);
      expect(stats[1].card.height).toBeCloseTo(stats[0].card.height, 1);
      expect(stats[2].card.height).toBeCloseTo(stats[0].card.height, 1);
      expect(stats[1].card.left).toBeGreaterThan(stats[0].card.left);
      expect(stats[2].card.left).toBeGreaterThan(stats[1].card.left);

      // --- Banner: deslocamento real negativo ao rolar (sai da viewport, não gruda). ---
      const before = await bannerBox(page);
      await shot(page, width, "topo");
      const scrollDelta = await page.evaluate(() => {
        const target = Math.min(600, document.documentElement.scrollHeight - window.innerHeight);
        window.scrollTo(0, target);
        return window.scrollY;
      });
      expect(scrollDelta, "a página precisa rolar para o teste valer").toBeGreaterThan(200);
      // Espera a rolagem assentar antes de medir de novo.
      await expect
        .poll(async () => (await bannerBox(page)).top, { message: "o banner precisa subir ao rolar" })
        .toBeLessThan(before.top - 100);
      const after = await bannerBox(page);
      console.log(`PARTIDA_BANNER ${width}px before=${JSON.stringify(before)} after=${JSON.stringify(after)} scrollY=${scrollDelta}`);
      expect(after.top).toBeLessThan(before.top - 100);
      // O deslocamento acompanha a rolagem: nada de efeito grudento segurando o banner.
      expect(before.top - after.top).toBeGreaterThanOrEqual(scrollDelta - 20);
      // Saída completa da viewport: a base do banner passa do topo (não basta descer 100 px).
      expect(after.bottom, "o banner precisa sair inteiro da viewport ao rolar").toBeLessThanOrEqual(0);

      // A moldura global continua: cabeçalho no topo e navegação inferior visíveis.
      const chrome = await page.evaluate(() => {
        const header = document.querySelector("header:not([hidden])")?.getBoundingClientRect();
        const nav = document.querySelector('nav[aria-label="Principal"]')?.getBoundingClientRect();
        return {
          headerTop: header?.top ?? null,
          headerBottom: header?.bottom ?? null,
          navBottom: nav?.bottom ?? null,
          viewportHeight: window.innerHeight,
        };
      });
      expect(chrome.headerTop).toBeLessThanOrEqual(0.5);
      expect(chrome.navBottom).toBeGreaterThanOrEqual(chrome.viewportHeight - 0.5);

      await shot(page, width, "scrolled");
    });
  }
});
