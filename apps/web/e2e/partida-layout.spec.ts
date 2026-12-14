import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createState, MOCK_NOW, mockApi } from "./fixtures/mock-api";

/**
 * Regressão visual da tela /partida do admin (320/360/375 px):
 * 1. O banner (`AdminRoundBar`) precisa sair da viewport ao rolar, sem derrubar a moldura.
 * 2. Rótulos dos StatCards inteiros (1 linha) dentro dos cartões, também com fonte raiz
 *    20/24 px (só aqui); na fonte padrão, os 3 cartões seguem em uma linha.
 * 3. Moldura global colada e visível no topo/rodapé da viewport.
 *
 *   npm --prefix apps/web run test:e2e -- partida-layout --project=mobile-375
 * Com E2E_LAYOUT_SHOTS_DIR, grava partida-<largura>-topo.png / -scrolled.png.
 */

const FIXED_NOW = new Date(MOCK_NOW);
const WIDTHS = [320, 360, 375] as const;
/** 16 = fonte raiz padrão (sem estilo inline); 20/24 = ampliação explícita só deste teste. */
const ROOT_FONT_SIZES = [16, 20, 24] as const;
const SHOTS_DIR = process.env.E2E_LAYOUT_SHOTS_DIR;

type Box = { top: number; bottom: number; left: number; right: number; width: number; height: number };

type StatGeometry = {
  label: string;
  card: Box;
  text: Box;
  rects: number;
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
  // Aguarda o combobox (carga do histórico) antes de medir.
  await expect(page.getByRole("combobox", { name: /Partida para administrar/ })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** Mede cada rótulo com Range (caixa do texto) contra a borda do cartão pai.
 * Ordem do DOM: na quebra de linha, ordenar por left embaralharia os rótulos. */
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
    const labels = [...document.querySelectorAll("span")].filter((el) =>
      ["CONFIRMADOS", "LIVRES", "NA FILA"].includes(el.textContent?.trim() ?? ""),
    );
    return labels.map((label) => {
      const card = label.parentElement!;
      const textNode = [...label.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
      const range = document.createRange();
      if (textNode) range.selectNodeContents(textNode);
      else range.selectNodeContents(label);
      const text = toBox(range.getBoundingClientRect());
      const rects = range.getClientRects().length;
      return { label: label.textContent?.trim() ?? "", card: toBox(card.getBoundingClientRect()), text, rects };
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

      // Rótulos inteiros (1 linha) nos cartões, sem sobreposição entre vizinhos, em toda fonte raiz.
      for (const rootFontSize of ROOT_FONT_SIZES) {
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size === 16 ? "" : `${size}px`;
        }, rootFontSize);
        const stats = await measureStats(page);
        console.log(`PARTIDA_LAYOUT ${width}px root=${rootFontSize}px ${JSON.stringify(stats)}`);
        expect(stats.map((stat) => stat.label), `rótulos em ${width}px root=${rootFontSize}px`).toEqual([
          "CONFIRMADOS",
          "LIVRES",
          "NA FILA",
        ]);
        for (const stat of stats) {
          const where = `${stat.label} em ${width}px root=${rootFontSize}px`;
          // Tolerância de 0,5 px: a caixa do Range é a caixa de layout do texto.
          expect(stat.text.left, `${where} vaza pela esquerda`).toBeGreaterThanOrEqual(stat.card.left + 0.5);
          expect(stat.text.right, `${where} vaza pela direita`).toBeLessThanOrEqual(stat.card.right - 0.5);
          expect(stat.text.top, `${where} vaza pelo topo`).toBeGreaterThanOrEqual(stat.card.top + 0.5);
          expect(stat.text.bottom, `${where} vaza pela base`).toBeLessThanOrEqual(stat.card.bottom - 0.5);
          // "Inteiro" é uma linha só, para todos os rótulos e em qualquer fonte raiz.
          expect(stat.rects, `${where} tem de ficar numa linha só`).toBe(1);
          expect(stat.card.left, `${where}: cartão fora da viewport pela esquerda`).toBeGreaterThanOrEqual(-0.5);
          expect(stat.card.right, `${where}: cartão fora da viewport pela direita`).toBeLessThanOrEqual(width + 0.5);
        }
        for (let i = 1; i < stats.length; i++) {
          const prev = stats[i - 1].card;
          const next = stats[i].card;
          // Mesma linha: prev.right <= next.left; linha nova: next.top >= prev.bottom.
          if (Math.abs(next.top - prev.top) < 1) {
            expect(prev.right, `cartões vizinhos se sobrepõem em ${width}px root=${rootFontSize}px`).toBeLessThanOrEqual(
              next.left + 0.5,
            );
          } else {
            expect(next.top, `linha seguinte sobrepõe a anterior em ${width}px root=${rootFontSize}px`).toBeGreaterThanOrEqual(
              prev.bottom - 0.5,
            );
          }
        }
        if (rootFontSize === 16) {
          // Fonte padrão: 3 colunas numa linha só (mesmo topo/altura).
          expect(stats[1].card.top).toBeCloseTo(stats[0].card.top, 1);
          expect(stats[2].card.top).toBeCloseTo(stats[0].card.top, 1);
          expect(stats[1].card.height).toBeCloseTo(stats[0].card.height, 1);
          expect(stats[2].card.height).toBeCloseTo(stats[0].card.height, 1);
        }
      }
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "";
      });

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

      // Moldura: colada nos dois lados (bilateral) e visível na viewport.
      const header = await page.locator("header:not([hidden])").boundingBox();
      const nav = await page.locator('nav[aria-label="Principal"]').boundingBox();
      const viewportHeight = page.viewportSize()?.height ?? NaN;
      expect(Math.abs((header?.y ?? NaN) - 0), "cabeçalho global longe do topo").toBeLessThanOrEqual(0.5);
      expect(Math.abs((nav ? nav.y + nav.height : NaN) - viewportHeight), "navegação global longe do rodapé").toBeLessThanOrEqual(0.5);
      expect(header ? header.y + header.height : NaN, "cabeçalho global fora da viewport").toBeGreaterThan(0);
      expect(nav?.y ?? NaN, "navegação global fora da viewport").toBeLessThan(viewportHeight);

      await shot(page, width, "scrolled");
    });
  }
});
