import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test, type BrowserContext, type Locator, type Page, type TestInfo } from "@playwright/test";
import { MOCK_NOW } from "./fixtures/mock-api";
import {
  createAdminPartidaState,
  createBoardState,
  createElencoFuncaoState,
  createJogadorListaGoleirosState,
  createJogadorSemAptidaoState,
  mockGoleirosApi,
} from "./fixtures/goleiros-seletores";

/**
 * Prova visual lado a lado (390 px) da change goleiros-lista-e-seletores.
 *
 * Uso (o diretório de saída é obrigatório; sem ele o spec é pulado; caminhos relativos partem de
 * apps/web, o cwd dos scripts npm):
 *
 *   GOLEIROS_REVIEW_DIR=../../.agents/tmp/goleiros-review npm --prefix apps/web run test:e2e -- \
 *     goleiros-seletores-fidelity.spec.ts --project=mobile-375
 *
 * Protótipos: `GOLEIROS_PROTOTYPES_DIR`, depois `openspec/changes/goleiros-lista-e-seletores/prototipos`,
 * qualquer `openspec/changes/archive/*-goleiros-lista-e-seletores/prototipos` e, por fim,
 * `.agents/tmp/prototipos`.
 *
 * O que é gravado em `<GOLEIROS_REVIEW_DIR>`:
 * - as 8 telas implementadas (`04s-G`, `04s-H`, `04a-G`, `09-G` e as 4 do board de seletores);
 * - `<dir>/pairs/<nome>.png` com o protótipo à esquerda e a implementação à direita (390 px cada).
 *
 * Regras:
 * - Roda só com `GOLEIROS_REVIEW_DIR` definido e só no projeto `mobile-375`.
 * - A API é simulada em memória por `fixtures/goleiros-seletores` (sem API real).
 * - Tela final sem skeleton, sem alerta de erro de carga, sem "Application error" e sem erros de
 *   console ou de página.
 */

const REVIEW_DIR = process.env.GOLEIROS_REVIEW_DIR ? resolve(process.cwd(), process.env.GOLEIROS_REVIEW_DIR) : null;
const FIXED_NOW = new Date(MOCK_NOW);
const VIEWPORT = { width: 390, height: 844 } as const;

const BOARD_HTML = "board-seletores.html";
const BOARD_PNG = "board-seletores.png";

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function resolvePrototypesDir(): string | null {
  const repoRoot = resolve(process.cwd(), "..", "..");
  const configured = process.env.GOLEIROS_PROTOTYPES_DIR?.trim();
  if (configured) {
    const candidates = [resolve(process.cwd(), configured)];
    if (!isAbsolute(configured)) candidates.push(resolve(repoRoot, configured));
    const found = candidates.find((candidate) => isDirectory(candidate));
    if (!found) {
      throw new Error(`GOLEIROS_PROTOTYPES_DIR não existe: ${configured} (tentado: ${candidates.join(", ")})`);
    }
    return found;
  }
  const candidates: string[] = [
    join(repoRoot, "openspec", "changes", "goleiros-lista-e-seletores", "prototipos"),
  ];
  const archiveDir = join(repoRoot, "openspec", "changes", "archive");
  if (existsSync(archiveDir)) {
    for (const entry of readdirSync(archiveDir).filter((name) => name.endsWith("-goleiros-lista-e-seletores")).sort()) {
      candidates.push(join(archiveDir, entry, "prototipos"));
    }
  }
  candidates.push(join(repoRoot, ".agents", "tmp", "prototipos"));
  return candidates.find((candidate) => isDirectory(candidate)) ?? null;
}

let cachedPrototypesDir: string | null | undefined;

function getPrototypesDir(): string | null {
  if (cachedPrototypesDir === undefined) cachedPrototypesDir = resolvePrototypesDir();
  return cachedPrototypesDir;
}

function hasExplicitPrototypesDir(): boolean {
  return Boolean(process.env.GOLEIROS_PROTOTYPES_DIR?.trim());
}

function findPrototypeFile(name: string): string | null {
  const dir = getPrototypesDir();
  if (!dir) return null;
  const candidates = [
    join(dir, name),
    join(dir, "novas", name),
    join(dir, "seletores", name),
    join(dir, "prototipos", name),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

function reviewDir(): string {
  return REVIEW_DIR!;
}

// ---------- Esperas, erros e acabamento ----------

async function expectNoApplicationError(page: Page) {
  await expect(page.getByText(/Application error/i)).toHaveCount(0);
  const body = await page.evaluate(() => document.body.innerText);
  expect(body, 'a tela capturada não pode mostrar "Application error"').not.toMatch(/Application error/i);
}

async function expectNoLoadingState(page: Page) {
  await expect(page.locator('[role="status"][aria-label^="Carregando"]:visible')).toHaveCount(0);
  await expect(page.locator(".fa-skeleton:visible")).toHaveCount(0);
  const loadAlert = page
    .locator('[role="alert"]:visible')
    .filter({ hasText: /não foi possível|erro|falha|falhou|indisponível|sem conexão|conexão com o servidor/i });
  await expect(loadAlert, "a tela capturada não pode mostrar alerta de erro de carregamento").toHaveCount(0);
}

async function freezeChrome(page: Page) {
  await page
    .addStyleTag({
      content: `
        nextjs-portal { display: none !important; }
        nav[aria-label="Principal"] { position: static !important; }
        [data-sticky-save] { position: static !important; }
      `,
    })
    .catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
}

async function settle(page: Page) {
  await freezeChrome(page);
  await page.waitForTimeout(700);
}

function trackProblems(page: Page) {
  const problems = { consoleErrors: [] as string[], pageErrors: [] as string[], httpErrors: [] as string[] };
  page.on("console", (message) => {
    if (message.type() === "error") problems.consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => problems.pageErrors.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) problems.httpErrors.push(`${response.status()} ${response.request().method()} ${response.url()}`);
  });
  return problems;
}

function expectNoProblems(problems: ReturnType<typeof trackProblems>) {
  expect(problems.pageErrors, "a tela não pode ter erro de página").toEqual([]);
  expect(problems.httpErrors, "a tela não pode ter requisição HTTP com erro").toEqual([]);
  expect(problems.consoleErrors, "a tela não pode ter erro de console").toEqual([]);
}

// ---------- Protótipos e composição lado a lado ----------

async function renderPrototypeHtml(context: BrowserContext, htmlPath: string): Promise<Buffer> {
  const page = await context.newPage();
  try {
    await page.setViewportSize({ width: VIEWPORT.width, height: VIEWPORT.height });
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load", timeout: 60_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1200);
    return await page.screenshot({ type: "png", fullPage: true, animations: "disabled" });
  } finally {
    await page.close();
  }
}

async function prototypeBuffer(context: BrowserContext, baseName: string): Promise<Buffer | null> {
  const html = findPrototypeFile(`${baseName}.html`);
  if (html) return renderPrototypeHtml(context, html);
  const png = findPrototypeFile(`${baseName}.png`);
  if (png) return readFileSync(png);
  if (!hasExplicitPrototypesDir()) return null;
  throw new Error(
    `Protótipo de ${baseName} não encontrado em ${getPrototypesDir() ?? "(nenhum diretório de protótipos localizado)"}`,
  );
}

const boardReferenceCache = new Map<number, Buffer>();

async function cropBoardPngFallback(context: BrowserContext, boardPng: string, index: number): Promise<Buffer> {
  const page = await context.newPage();
  try {
    const b64 = readFileSync(boardPng).toString("base64");
    const dataUrl = await page.evaluate(
      async ({ source, panelIndex }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${source}`;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = 390;
        canvas.height = 884;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("canvas indisponível");
        ctx.fillStyle = "#0A0A0B";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        // Board 1440×1000: px 24 + centralização de 4 painéis de 332 px com gap de 16 px; frame em y=133.
        const x = 32 + panelIndex * 348;
        ctx.drawImage(img, x, 133, 332, 752, 0, 0, 390, 884);
        return canvas.toDataURL("image/png");
      },
      { source: b64, panelIndex: index },
    );
    return Buffer.from(dataUrl.split(",")[1] ?? "", "base64");
  } finally {
    await page.close();
  }
}

/** Referência de uma das 4 telas do board, renderizando o HTML em 390×884 (ou recortando o PNG). */
async function boardReference(context: BrowserContext, index: number): Promise<Buffer | null> {
  const cached = boardReferenceCache.get(index);
  if (cached) return cached;
  const htmlPath = findPrototypeFile(BOARD_HTML);
  const pngPath = findPrototypeFile(BOARD_PNG);
  if (!htmlPath && !pngPath) {
    if (!hasExplicitPrototypesDir()) return null;
    throw new Error(`Board de seletores não encontrado em ${getPrototypesDir() ?? "(nenhum diretório de protótipos localizado)"}`);
  }
  let buffer: Buffer | null = null;
  if (htmlPath) {
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === "rgb(10, 10, 11)", null, {
        timeout: 15_000,
      });
      const article = page.locator("article").nth(index);
      await article.evaluate((element) => {
        const wrap = element.querySelector(":scope > div:last-child") as HTMLElement | null;
        const frame = wrap?.firstElementChild as HTMLElement | null;
        if (wrap && frame) {
          wrap.style.width = "390px";
          wrap.style.height = "884px";
          frame.style.transform = "none";
        }
      });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(600);
      buffer = await article.locator(":scope > div:last-child").screenshot({ type: "png", animations: "disabled" });
    } catch (error) {
      console.warn(`board-seletores.html não renderizou; usando recorte do PNG: ${error instanceof Error ? error.message : error}`);
    } finally {
      await page.close();
    }
  }
  if (!buffer) {
    if (!pngPath) throw new Error("board-seletores.html falhou e board-seletores.png não existe");
    buffer = await cropBoardPngFallback(context, pngPath, index);
  }
  boardReferenceCache.set(index, buffer);
  return buffer;
}

function pairHtml(prototype: Buffer, app: Buffer) {
  const image = (alt: string, data: Buffer) => `<img alt="${alt}" src="data:image/png;base64,${data.toString("base64")}">`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #050506; color: #F5F5F4; font-family: Inter, system-ui, sans-serif; font-size: 12px; }
  main { display: flex; align-items: flex-start; gap: 8px; padding: 8px; }
  figure { margin: 0; width: ${VIEWPORT.width}px; }
  figcaption { display: flex; justify-content: space-between; gap: 8px; padding: 0 2px 6px; }
  figcaption span:last-child { color: #8A8A94; font-weight: 400; }
  img { display: block; width: ${VIEWPORT.width}px; height: auto; background: #050506; }
</style></head>
<body><main>
  <figure><figcaption><span>Protótipo</span><span data-label></span></figcaption>${image("Protótipo de referência", prototype)}</figure>
  <figure><figcaption><span>App</span><span data-label></span></figcaption>${image("Captura do app", app)}</figure>
</main></body></html>`;
}

async function controlScreenshot(page: Page, locator: Locator): Promise<Buffer> {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error("controle sem caixa visível para captura");
  const margin = 6;
  return await page.screenshot({
    type: "png",
    animations: "disabled",
    clip: {
      x: Math.max(0, Math.floor(box.x - margin)),
      y: Math.max(0, Math.floor(box.y - margin)),
      width: Math.ceil(box.width + margin * 2),
      height: Math.ceil(box.height + margin * 2),
    },
  });
}

async function writePair(context: BrowserContext, label: string, prototype: Buffer, app: Buffer, outPath: string) {
  const composer = await context.newPage();
  try {
    await composer.setViewportSize({ width: VIEWPORT.width * 2 + 24, height: 900 });
    await composer.setContent(pairHtml(prototype, app), { waitUntil: "load" });
    await composer.locator("[data-label]").evaluateAll((labels, text) => {
      labels.forEach((element) => {
        element.textContent = text;
      });
    }, label);
    await composer.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
    await composer.screenshot({ path: outPath, fullPage: true, animations: "disabled" });
  } finally {
    await composer.close();
  }
}

async function captureNewScreen(page: Page, testInfo: TestInfo, name: string, prototypeBase: string) {
  const dir = reviewDir();
  mkdirSync(dir, { recursive: true });
  await settle(page);
  await expectNoApplicationError(page);
  await expectNoLoadingState(page);
  const appPng = await page.screenshot({ fullPage: true, animations: "disabled" });
  const appPath = join(dir, `${name}.png`);
  writeFileSync(appPath, appPng);
  testInfo.attachments.push({ name, path: appPath, contentType: "image/png" });
  if (!getPrototypesDir()) return;
  const prototype = await prototypeBuffer(page.context(), prototypeBase);
  if (!prototype) return;
  const pairsDir = join(dir, "pairs");
  mkdirSync(pairsDir, { recursive: true });
  const pairPath = join(pairsDir, `${name}.png`);
  await writePair(page.context(), name, prototype, appPng, pairPath);
  testInfo.attachments.push({ name: `${name}-pair`, path: pairPath, contentType: "image/png" });
}

async function captureBoardScreen(
  page: Page,
  testInfo: TestInfo,
  name: string,
  boardIndex: number,
  appPng?: Buffer,
) {
  const dir = reviewDir();
  mkdirSync(dir, { recursive: true });
  await settle(page);
  await expectNoApplicationError(page);
  await expectNoLoadingState(page);
  const png = appPng ?? (await page.screenshot({ fullPage: false, animations: "disabled" }));
  const appPath = join(dir, `${name}.png`);
  writeFileSync(appPath, png);
  testInfo.attachments.push({ name, path: appPath, contentType: "image/png" });
  if (!getPrototypesDir()) return;
  const prototype = await boardReference(page.context(), boardIndex);
  if (!prototype) return;
  const pairsDir = join(dir, "pairs");
  mkdirSync(pairsDir, { recursive: true });
  const pairPath = join(pairsDir, `${name}.png`);
  await writePair(page.context(), name, prototype, png, pairPath);
  testInfo.attachments.push({ name: `${name}-pair`, path: pairPath, contentType: "image/png" });
}

// ---------- Composição dos estados do CustomSelect (Tela 4) ----------

type StatePart = { label: string; png: Buffer };

async function composeStates(context: BrowserContext, parts: StatePart[]): Promise<Buffer> {
  const page = await context.newPage();
  try {
    await page.setViewportSize({ width: VIEWPORT.width, height: VIEWPORT.height });
    const figures = parts
      .map(
        (part) => `<figure><figcaption>${part.label}</figcaption><img alt="${part.label}" src="data:image/png;base64,${part.png.toString("base64")}"></figure>`,
      )
      .join("\n");
    await page.setContent(
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
        * { box-sizing: border-box; }
        html, body { margin: 0; background: #0A0A0B; color: #F5F5F4; font-family: Inter, system-ui, sans-serif; }
        main { width: 390px; padding: 24px 16px; display: flex; flex-direction: column; gap: 16px; }
        h2 { margin: 0; font-family: "Barlow Condensed", Inter, sans-serif; font-size: 24px; line-height: 28px; font-weight: 800; font-style: italic; text-transform: uppercase; }
        figure { margin: 0; display: flex; flex-direction: column; gap: 4px; }
        figcaption { font-size: 12px; line-height: 16px; font-weight: 600; letter-spacing: 0.4px; text-transform: uppercase; color: #A1A1AA; }
        img { display: block; max-width: 100%; height: auto; align-self: flex-start; border-radius: 12px; }
      </style></head><body><main><h2>Estados do componente</h2>${figures}</main></body></html>`,
      { waitUntil: "load" },
    );
    await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
    return await page.locator("main").screenshot({ type: "png", animations: "disabled" });
  } finally {
    await page.close();
  }
}

// ---------- Testes ----------

test.describe("Goleiros e seletores · fidelidade visual em 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(({}, info) => {
    test.skip(!REVIEW_DIR, "defina GOLEIROS_REVIEW_DIR para gerar as capturas da revisão");
    test.skip(info.project.name !== "mobile-375", "as capturas da revisão rodam só no projeto mobile-375");
  });

  test("04s-G · jogador na lista de goleiros", async ({ page }) => {
    test.setTimeout(120_000);
    const problems = trackProblems(page);
    await mockGoleirosApi(page, createJogadorListaGoleirosState());
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/partida", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("PRÓXIMA PELADA").first()).toBeVisible();
    await expect(page.getByText("Pelada de Hoje · Quinta Ao Vivo (3 Cores)").first()).toBeVisible();
    await expect(page.getByText("Você está na lista de linha · Avulso")).toBeVisible();
    await expect(page.getByText("12/14 vagas · fila 2")).toBeVisible();
    await expect(page.getByText("2/3 vagas · fila 1")).toBeVisible();
    await expect(page.getByRole("button", { name: /Entrar na lista de goleiros/ })).toBeEnabled();
    await expect(page.getByText("Você é apto para o gol: fica em uma lista por vez.")).toBeVisible();
    await expect(page.getByText("Goleiros confirmados (2)")).toBeVisible();
    await expect(page.getByText("Fila de goleiros (1)")).toBeVisible();
    await expect(page.getByText("LABUBÔNICO")).toBeVisible();
    await expect(page.getByText("ZÉ DA LUVA")).toBeVisible();
    await captureNewScreen(page, test.info(), "04s-G-partida-jogador-lista-goleiros", "04s-G-partida-jogador-lista-goleiros");
    expectNoProblems(problems);
  });

  test("04s-H · jogador sem aptidão para o gol", async ({ page }) => {
    test.setTimeout(120_000);
    const problems = trackProblems(page);
    await mockGoleirosApi(page, createJogadorSemAptidaoState());
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/partida", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("PRÓXIMA PELADA").first()).toBeVisible();
    await expect(page.getByText("Pelada de Hoje · Quinta Ao Vivo (3 Cores)").first()).toBeVisible();
    await expect(page.getByText("Fora da lista").first()).toBeVisible();
    const blocked = page.getByRole("button", { name: /Entrar na lista de goleiros/ });
    await expect(blocked).toBeDisabled();
    await expect(blocked).toHaveAttribute("aria-disabled", "true");
    await expect(
      page.getByText("Você não está marcado como apto para o gol. Só o admin muda isso em Elenco & Notas. Fale com ele se quiser jogar no gol."),
    ).toBeVisible();
    await expect(page.getByText("Você é apto para o gol: fica em uma lista por vez.")).toHaveCount(0);
    await captureNewScreen(page, test.info(), "04s-H-jogador-sem-aptidao-gol", "04s-H-jogador-sem-aptidao-gol");
    expectNoProblems(problems);
  });

  test("04a-G · admin na lista de goleiros", async ({ page }) => {
    test.setTimeout(120_000);
    const problems = trackProblems(page);
    await mockGoleirosApi(page, createAdminPartidaState());
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/partida", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("GERENCIAR").first()).toBeVisible();
    await expect(page.getByText("ETAPA 1 DE 4 · LISTA E FILA")).toBeVisible();
    await expect(page.getByText("14", { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: /Goleiros 2\/3 · fila 1/ }).click();
    await expect(page.getByRole("tab", { name: /Goleiros 2\/3 · fila 1/ })).toHaveAttribute("aria-selected", "true");
    await expect(
      page.getByText("Falta 1 goleiro para os 3 times. Se ninguém entrar, o sorteio avisa: sem goleiro apto."),
    ).toBeVisible();
    await expect(page.getByText("Goleiros confirmados (2)")).toBeVisible();
    await expect(page.getByText("Fila de goleiros (1)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Inscrever goleiro" })).toBeVisible();
    await expect(page.getByText("Inscrição por exceção · a busca exibe apenas jogadores aptos para o gol.")).toBeVisible();
    await expect(page.getByText("Goleiro principal")).toBeVisible();
    await expect(page.getByText("Goleiro principal · Nota 8,5")).toBeVisible();
    await expect(page.getByText("Apto para o gol · Nota 7")).toBeVisible();
    await expect(page.getByText("Nota 6 · Apto para o gol")).toBeVisible();
    await captureNewScreen(page, test.info(), "04a-G-partida-admin-lista-goleiros", "04a-G-partida-admin-lista-goleiros");
    expectNoProblems(problems);
  });

  test("09-G · elenco com função principal", async ({ page }) => {
    test.setTimeout(120_000);
    const problems = trackProblems(page);
    await mockGoleirosApi(page, createElencoFuncaoState());
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/admin/elenco", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("ELENCO & NOTAS").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Todos (16)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Goleiros aptos (3)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Mensalistas (5)" })).toBeVisible();
    const card = page.getByRole("listitem", { name: "LABUBÔNICO" });
    await card.getByRole("button", { name: "Editar" }).click();
    const editor = card.getByRole("form");
    await expect(editor).toBeVisible();
    await expect(editor.getByText("Função principal")).toBeVisible();
    await expect(editor.getByRole("textbox", { name: "Linha" })).toHaveValue("6.5");
    await expect(editor.getByRole("radio", { name: "Linha" })).toBeVisible();
    await expect(editor.getByRole("radio", { name: "Goleiro" })).toHaveAttribute("aria-checked", "true");
    await expect(editor.getByLabel("Apto para o gol")).toBeChecked();
    await expect(page.getByText("Apto p/ gol")).toHaveCount(2);
    await expect(page.getByText("CARECA")).toBeVisible();
    await expect(page.getByText("ZÉ DA LUVA")).toBeVisible();
    await captureNewScreen(page, test.info(), "09-G-elenco-notas-funcao-principal", "09-G-elenco-notas-funcao-principal");
    expectNoProblems(problems);
  });

  test("board-seletores · Tela 1 · autor do gol", async ({ page }) => {
    test.setTimeout(180_000);
    const problems = trackProblems(page);
    await mockGoleirosApi(page, createBoardState("goal"));
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/admin/registro", { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: /Checagem/ }).click();
    await page.getByRole("button", { name: /^Editar partida 1:/ }).click();
    await expect(page.getByText("Editar Partida #1")).toBeVisible();
    const trigger = page.getByRole("combobox", { name: /^Autor do gol 1:/ });
    await expect(trigger).toBeVisible();
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByPlaceholder("Buscar jogador")).toBeVisible();
    await expect(dialog.getByRole("option", { name: /Fidelis/ })).toHaveAttribute("aria-selected", "true");
    await expect(dialog.getByRole("option", { name: /LABUBÔNICO/ })).toBeVisible();
    await captureBoardScreen(page, test.info(), "seletores-tela-1-autor-do-gol", 0);
    expectNoProblems(problems);
  });

  test("board-seletores · Tela 2 · melhores da partida", async ({ page }) => {
    test.setTimeout(180_000);
    const problems = trackProblems(page);
    await mockGoleirosApi(page, createBoardState("best"));
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/admin/registro", { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: "Fim" }).click();
    const trigger = page.getByRole("combobox", { name: "Melhores da partida" });
    await expect(trigger).toBeVisible();
    await trigger.click();
    let dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Escolha até 3")).toBeVisible();
    await dialog.getByRole("option", { name: /Fidelis/ }).click();
    await dialog.getByRole("option", { name: /LABUBÔNICO/ }).click();
    await expect(dialog.getByText("2/3")).toBeVisible();
    await dialog.getByRole("button", { name: "Confirmar (2)" }).click();
    await expect(dialog).toHaveCount(0);
    await trigger.focus();
    await page.keyboard.press("Enter");
    dialog = page.getByRole("dialog");
    await expect(dialog.locator("[data-option-id]")).toHaveCount(8);
    const fidelisOption = dialog.getByRole("option", { name: /Fidelis/ });
    const labubonicoOption = dialog.getByRole("option", { name: /LABUBÔNICO/ });
    await expect(fidelisOption).toHaveAttribute("aria-selected", "true");
    await expect(labubonicoOption).toHaveAttribute("aria-selected", "true");
    await expect(fidelisOption).toBeInViewport();
    await expect(labubonicoOption).toBeInViewport();
    await expect(dialog.getByPlaceholder("Buscar jogador")).toBeVisible();
    await captureBoardScreen(page, test.info(), "seletores-tela-2-melhores-da-partida", 1);
    expectNoProblems(problems);
  });

  test("board-seletores · Tela 3 · melhores goleiros", async ({ page }) => {
    test.setTimeout(180_000);
    const problems = trackProblems(page);
    await mockGoleirosApi(page, createBoardState("keepers"));
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/admin/registro", { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: "Fim" }).click();
    const trigger = page.getByRole("combobox", { name: "Melhores goleiros" });
    await expect(trigger).toBeVisible();
    await trigger.click();
    let dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Escolha até 2")).toBeVisible();
    await dialog.getByRole("option", { name: /LABUBÔNICO/ }).click();
    await expect(dialog.getByText("1/2")).toBeVisible();
    await dialog.getByRole("button", { name: "Confirmar (1)" }).click();
    await expect(dialog).toHaveCount(0);
    await trigger.focus();
    await page.keyboard.press("Enter");
    dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("option", { name: /LABUBÔNICO/ })).toHaveAttribute("aria-selected", "true");
    await expect(dialog.getByRole("option", { name: /Márcio/ })).toBeVisible();
    await expect(dialog.getByRole("option", { name: /Rafa/ })).toBeVisible();
    await expect(dialog.getByRole("option", { name: /Beto/ })).toBeVisible();
    await captureBoardScreen(page, test.info(), "seletores-tela-3-melhores-goleiros", 2);
    expectNoProblems(problems);
  });

  test("board-seletores · Tela 4 · estados do componente", async ({ page }) => {
    test.setTimeout(180_000);
    const problems = trackProblems(page);
    await mockGoleirosApi(page, createAdminPartidaState());
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/partida", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("GERENCIAR LISTA")).toBeVisible();
    await page.getByRole("tab", { name: /^Goleiros 2\/3/ }).click();
    await page.getByRole("button", { name: "Inscrever goleiro" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();

    const field = page.getByRole("combobox", { name: "Membro do grupo" });
    await expect(field).toContainText("Selecione");
    const empty = await controlScreenshot(page, field);

    await field.click();
    await expect(page.getByPlaceholder("Buscar jogador")).toBeVisible();
    await page.getByRole("option", { name: /Fidelis/ }).click();
    await expect(page.getByPlaceholder("Buscar jogador")).toHaveCount(0);
    await expect(field).toContainText("Fidelis");
    const filled = await controlScreenshot(page, field);

    const outerDialog = page.getByRole("dialog");
    await outerDialog.getByRole("button", { name: "Fechar" }).focus();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await page.keyboard.press("Tab");
      if (await field.evaluate((element) => element === document.activeElement)) break;
    }
    await expect(field).toBeFocused();
    await expect.poll(() => field.evaluate((element) => element.matches(":focus-visible"))).toBe(true);
    await expect(page.getByPlaceholder("Buscar jogador")).toHaveCount(0);
    const focused = await controlScreenshot(page, field);

    const boardPage = await page.context().newPage();
    const boardProblems = trackProblems(boardPage);
    await mockGoleirosApi(boardPage, createBoardState("states"));
    await boardPage.clock.setFixedTime(FIXED_NOW);
    await boardPage.goto("/admin/registro", { waitUntil: "domcontentloaded" });
    await boardPage.getByRole("tab", { name: /Checagem/ }).click();
    await boardPage.getByRole("button", { name: /^Editar partida 1:/ }).click();
    await expect(boardPage.getByText("Editar Partida #1")).toBeVisible();
    await boardPage.getByRole("tab", { name: "Fim" }).click();
    const multiTrigger = boardPage.getByRole("combobox", { name: "Melhores da partida" });
    await expect(multiTrigger).toBeVisible();
    await multiTrigger.click();
    let dialog = boardPage.getByRole("dialog");
    await dialog.getByRole("option", { name: /Fidelis/ }).click();
    await dialog.getByRole("option", { name: /LABUBÔNICO/ }).click();
    await dialog.getByRole("option", { name: /Wallace/ }).click();
    await dialog.getByRole("button", { name: "Confirmar (3)" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(multiTrigger.locator("[data-chip]")).toHaveCount(3);
    const chips = await multiTrigger.screenshot({ type: "png", animations: "disabled" });

    await multiTrigger.focus();
    await boardPage.keyboard.press("Enter");
    dialog = boardPage.getByRole("dialog");
    await dialog.getByPlaceholder("Buscar jogador").fill("Zeca");
    await expect(dialog.getByText("Nenhum jogador encontrado")).toBeVisible();
    const noResults = await dialog.locator('[role="listbox"]').locator("..").screenshot({ type: "png", animations: "disabled" });

    const composed = await composeStates(page.context(), [
      { label: "Campo vazio", png: empty },
      { label: "Campo preenchido", png: filled },
      { label: "Campo com foco", png: focused },
      { label: "Chips do multi-select", png: chips },
      { label: "Busca sem resultado", png: noResults },
    ]);
    await captureBoardScreen(boardPage, test.info(), "seletores-tela-4-estados-do-componente", 3, composed);
    expectNoProblems({
      consoleErrors: [...problems.consoleErrors, ...boardProblems.consoleErrors],
      pageErrors: [...problems.pageErrors, ...boardProblems.pageErrors],
      httpErrors: [...problems.httpErrors, ...boardProblems.httpErrors],
    });
  });
});
