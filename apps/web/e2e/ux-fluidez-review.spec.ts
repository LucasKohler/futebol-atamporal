import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { createState, MOCK_NOW, mockApi, type MockOptions, type MockState } from "./fixtures/mock-api";

/**
 * Capturas da revisão de fidelidade UI/UX do change ux-fluidez-pos-deploy (tarefa 5.1).
 *
 * Uso (o diretório é obrigatório; sem ele o spec é pulado; caminhos relativos partem de apps/web):
 *
 *   npm --prefix apps/web run dev -- --port 3100
 *   $env:UX_REVIEW_DIR='ux-review'
 *   $env:E2E_BASE_URL='http://127.0.0.1:3100'
 *   npm --prefix apps/web run test:e2e -- ux-fluidez-review --project=mobile-375
 *
 * O que é gravado em `<UX_REVIEW_DIR>`:
 * - Home com o banner "Instale o app" (protótipo B), Aberturas com o campo "Nome da pelada" (C),
 *   Perfil e Avisos nos 4 estados do push (D), Central (E), Elenco, Financeiro (Mensalidades & Pix),
 *   Login e cada tela no estado de carregamento (skeleton no formato do conteúdo);
 * - `<UX_REVIEW_DIR>/pairs/<nome>.png` com o protótipo à esquerda e o app à direita, na mesma
 *   largura de 375 px, quando a tela tem protótipo (`prototipos/<A–E>.png`). O protótipo A é a
 *   folha do ícone do app, não uma tela: os ícones são gerados pela tarefa 1.1, então não há par.
 *
 * Regras:
 * - Roda só com `UX_REVIEW_DIR` definido e só no projeto `mobile-375`; nos demais projetos é pulado.
 * - A API é simulada em memória por `fixtures/mock-api` — sem dotnet, banco ou Web Push.
 * - O relógio do navegador é congelado no mesmo `MOCK_NOW` da simulação (04/12/2026, 12:00 em
 *   America/Sao_Paulo), para a competência 2026-12 e os prazos não dependerem do dia da execução.
 * - Tela final não pode sair com skeleton, alerta de erro de carga ou "Application error".
 */

const REVIEW_DIR = process.env.UX_REVIEW_DIR;
const FIXED_NOW = new Date(MOCK_NOW);
const VIEWPORT_WIDTH = 375;
const changesDir = resolve(process.cwd(), "..", "..", "openspec", "changes");
const activePrototypes = join(changesDir, "ux-fluidez-pos-deploy", "prototipos");
const PROTOTYPES_DIR = existsSync(activePrototypes)
  ? activePrototypes
  : join(changesDir, "archive", "2026-12-11-ux-fluidez-pos-deploy", "prototipos");

/** Protótipo de cada tela (o D vale para o Perfil e para a Central de avisos). */
const PROTOTYPE = {
  home: "B-home-banner-instalar.png",
  aberturas: "C-aberturas-nome-pelada.png",
  perfil: "D-perfil-estados-avisos.png",
  avisos: "D-perfil-estados-avisos.png",
  central: "E-central-admin-nome-pelada.png",
} as const;

/** Dado que só existe depois da carga (texto na tela ou valor de campo). */
type LoadedTarget = string | RegExp | { placeholder: string };

function reviewDir(): string {
  return REVIEW_DIR!;
}

/** Papel de admin ativo do grupo (mesmo formato das respostas reais). */
function asAdmin(state: MockState) {
  state.user.memberships[0].role = "Admin";
  state.group.role = "Admin";
}

// ---------- Esperas e provas de carga ----------

async function expectLoaded(page: Page, target: LoadedTarget) {
  if (typeof target === "string" || target instanceof RegExp) {
    await expect(page.getByText(target).first()).toBeVisible();
  } else {
    await expect(page.getByPlaceholder(target.placeholder).first()).toBeVisible();
  }
}

/** A tela não pode mostrar erro de aplicação (boundary do Next ou overlay do dev). */
async function expectNoApplicationError(page: Page) {
  await expect(page.getByText(/Application error/i)).toHaveCount(0);
  const body = await page.evaluate(() => document.body.innerText);
  expect(body, 'a tela capturada não pode mostrar "Application error"').not.toMatch(/Application error/i);
}

/**
 * Tela final não pode sair com bloco de carregamento (skeleton) nem alerta de erro de carga.
 * Os skeletons do app são `role="status"` com aria-label "Carregando…"; os erros de tela usam
 * `role="alert"` com texto de falha. Alertas informativos (ex.: aviso de simulação) não casam.
 */
async function expectNoLoadingState(page: Page) {
  await expect(page.locator('[role="status"][aria-label^="Carregando"]:visible')).toHaveCount(0);
  await expect(page.locator(".fa-skeleton:visible")).toHaveCount(0);
  const loadAlert = page
    .locator('[role="alert"]:visible')
    .filter({ hasText: /não foi possível|erro|falha|falhou|indisponível|sem conexão|conexão com o servidor/i });
  await expect(loadAlert, "a tela capturada não pode mostrar alerta de erro de carregamento").toHaveCount(0);
}

/** Esconde o selo do next dev e congela barras fixas para a captura de página inteira. */
async function freezeChrome(page: Page) {
  await page
    .addStyleTag({
      content: `
        nextjs-portal { display: none !important; }
        /* Na captura fullPage a barra inferior fixa sairia no meio da imagem. */
        nav[aria-label="Principal"] { position: static !important; }
        /* Mesmo motivo para o CTA fixo das subpáginas (Aberturas). */
        [data-sticky-save] { position: static !important; }
      `,
    })
    .catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
}

/** Acabamento da captura final: fontes, cascata/fade e barras fixas. */
async function settle(page: Page) {
  await freezeChrome(page);
  await page.waitForTimeout(700);
}

// ---------- Simulação de push e de instalação ----------

type PushMode = "loading" | "off" | "on" | "unavailable";
const PUSH_LABEL = "Avisos no celular";

/**
 * Controla a inscrição deste aparelho sem registrar o service worker real: o card lê
 * `getRegistration('/')` e `getSubscription()` e recebe o estado pedido. A permissão também é
 * definida aqui porque o Chromium headless reporta "denied" por padrão.
 */
async function controlPush(page: Page, options: { permission?: NotificationPermission; endpoint?: string | null }) {
  await page.addInitScript(
    (opts) => {
      if ("Notification" in window) {
        Object.defineProperty(Notification, "permission", { configurable: true, get: () => opts.permission });
      }
      const subscription = opts.endpoint ? { endpoint: opts.endpoint } : null;
      if ("serviceWorker" in navigator) {
        const registration = { pushManager: { getSubscription: async () => subscription } };
        try {
          Object.defineProperty(navigator.serviceWorker, "getRegistration", { configurable: true, value: async () => registration });
          Object.defineProperty(navigator.serviceWorker, "register", { configurable: true, value: async () => registration });
        } catch {
          /* sem serviceWorker: o card cai no estado de suporte do navegador */
        }
      }
    },
    { permission: options.permission ?? "default", endpoint: options.endpoint ?? null },
  );
}

async function expectPushState(page: Page, mode: PushMode) {
  const card = page.getByRole("region", { name: PUSH_LABEL });
  await expect(card).toHaveAttribute("data-state", mode);
  if (mode === "loading") {
    await expect(card).toHaveAttribute("aria-busy", "true");
    await expect(card.getByRole("status", { name: "Carregando os avisos no celular" })).toBeVisible();
    return;
  }
  await expect(card).not.toHaveAttribute("aria-busy", "true");
  if (mode === "off") await expect(card.getByText("Desativado", { exact: true })).toBeVisible();
  if (mode === "on") await expect(card.getByText("Ativado", { exact: true })).toBeVisible();
  if (mode === "unavailable") {
    await expect(card.getByText("Indisponível", { exact: true })).toBeVisible();
    await expect(card.getByText("Desligado no servidor", { exact: true })).toBeVisible();
    await expect(card.getByRole("button")).toHaveCount(0);
  }
}

/**
 * Sintetiza o `beforeinstallprompt` do Chrome em intervalos curtos: o módulo que guarda o evento
 * só está pronto depois da hidratação, então disparar uma vez no início poderia perder o listener.
 */
async function simulateInstallPrompt(page: Page) {
  await page.addInitScript(() => {
    const fire = () => {
      const event = new Event("beforeinstallprompt");
      Object.defineProperties(event, {
        prompt: { value: () => Promise.resolve() },
        userChoice: { value: Promise.resolve({ outcome: "accepted" }) },
      });
      window.dispatchEvent(event);
    };
    const timer = window.setInterval(fire, 100);
    window.setTimeout(() => window.clearInterval(timer), 5_000);
  });
}

// ---------- Estados de carregamento ----------

/** Rotas que precisam responder para a moldura e a sessão pintarem; o resto fica pendente. */
const SHELL_ROUTES = new Set([
  "/api/auth/me",
  "/api/groups/current",
  "/api/health",
  "/api/notifications/me",
  "/api/notifications/vapid-public-key",
]);

/** Mantém as APIs de conteúdo pendentes para a captura do primeiro frame com skeleton. */
async function holdContentApis(page: Page) {
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (SHELL_ROUTES.has(path)) return route.fallback();
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    return route.fallback();
  });
}

/**
 * Segura uma rota específica (registrada depois de `mockApi`, então roda antes dela) até o teste
 * encerrar. Usado para o card de push ficar em "Carregando" sem esconder o resto do conteúdo.
 */
async function holdRoute(page: Page, match: string | ((path: string) => boolean)): Promise<() => void> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const shouldHold = typeof match === "string" ? path === match : match(path);
    if (!shouldHold) return route.fallback();
    await gate;
    return route.fallback();
  });
  return release;
}

/**
 * A sessão autenticada precisa pintar antes de fotografar o fallback de conteúdo. O avatar só
 * existe depois de `/auth/me`; nas rotas padrão o sino também prova que o grupo já chegou.
 */
async function confirmSession(page: Page, subpage = false) {
  await expect(page.locator('[aria-label^="Perfil de"]')).toBeAttached();
  if (!subpage) await expect(page.getByRole("link", { name: /Avisos/ })).toBeVisible();
}

// ---------- Captura e pares lado a lado ----------

function pairHtml(prototype: Buffer, app: Buffer): string {
  const image = (alt: string, buffer: Buffer) =>
    `<img alt="${alt}" src="data:image/png;base64,${buffer.toString("base64")}">`;
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #0A0A0B; color: #D4D4D8; font: 600 12px/1.4 "Segoe UI", system-ui, sans-serif; }
  main { display: flex; align-items: flex-start; gap: 8px; padding: 8px; }
  figure { margin: 0; width: ${VIEWPORT_WIDTH}px; }
  figcaption { display: flex; justify-content: space-between; gap: 8px; padding: 0 2px 6px; }
  figcaption span:last-child { color: #8A8A94; font-weight: 400; }
  img { display: block; width: ${VIEWPORT_WIDTH}px; height: auto; background: #050506; }
</style></head>
<body><main>
  <figure><figcaption><span>Protótipo</span><span data-label></span></figcaption>${image("Protótipo de referência", prototype)}</figure>
  <figure><figcaption><span>App</span><span data-label></span></figcaption>${image("Captura do app", app)}</figure>
</main></body></html>`;
}

/** Compõe `<dir>/pairs/<nome>.png` com o protótipo à esquerda e a captura do app à direita. */
async function writePair(context: BrowserContext, label: string, prototypePath: string, appPath: string, outPath: string) {
  const composer = await context.newPage();
  try {
    await composer.setViewportSize({ width: VIEWPORT_WIDTH * 2 + 24, height: 900 });
    await composer.setContent(pairHtml(readFileSync(prototypePath), readFileSync(appPath)), { waitUntil: "load" });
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

type Capture = {
  /** Nome do PNG (sem extensão). */
  name: string;
  /** Protótipo correspondente; ausente = tela sem protótipo (ou ícone do app). */
  prototype?: string;
};

/**
 * Grava a captura completa (375 px) e, quando a tela tem protótipo, o par lado a lado.
 * `final` confere que nenhum skeleton/alerta sobrou antes do clique do obturador.
 */
async function capture(page: Page, testInfo: TestInfo, screen: Capture, options: { final: boolean }) {
  const dir = reviewDir();
  mkdirSync(dir, { recursive: true });
  await freezeChrome(page);
  if (options.final) {
    await page.waitForTimeout(700);
    await expectNoApplicationError(page);
    await expectNoLoadingState(page);
  } else {
    await expectNoApplicationError(page);
  }

  const appPath = join(dir, `${screen.name}.png`);
  await page.screenshot({ path: appPath, fullPage: true, animations: "disabled" });
  testInfo.attachments.push({ name: screen.name, path: appPath, contentType: "image/png" });

  if (!screen.prototype) return;
  const prototypePath = join(PROTOTYPES_DIR, screen.prototype);
  if (!existsSync(prototypePath)) {
    console.warn(`protótipo ausente, par não gerado: ${prototypePath}`);
    return;
  }
  const pairsDir = join(dir, "pairs");
  mkdirSync(pairsDir, { recursive: true });
  const pairPath = join(pairsDir, `${screen.name}.png`);
  await writePair(page.context(), screen.name, prototypePath, appPath, pairPath);
  testInfo.attachments.push({ name: `${screen.name}-pair`, path: pairPath, contentType: "image/png" });
}

// ---------- Telas finais ----------

type FinalScreen = Capture & {
  route: string;
  state?: MockOptions;
  setup?: (state: MockState) => void;
  init?: (page: Page) => Promise<void>;
  ready: string | RegExp;
  loaded: LoadedTarget;
  /** Prova extra de um dado específico da tela. */
  assert?: (page: Page) => Promise<void>;
};

const FINAL_SCREENS: FinalScreen[] = [
  {
    name: "home-banner",
    prototype: PROTOTYPE.home,
    route: "/",
    state: { authenticated: true, stage: "registration-open" },
    init: simulateInstallPrompt,
    ready: "Inscrições abertas",
    loaded: "Pelada de Quinta",
    assert: async (page) => {
      await expect(page.getByRole("heading", { name: "Instale o app" })).toBeVisible();
      await expect(page.locator("[data-install-banner]")).toBeVisible();
    },
  },
  {
    name: "admin-aberturas",
    prototype: PROTOTYPE.aberturas,
    route: "/admin/aberturas",
    state: { authenticated: true },
    setup: asAdmin,
    ready: "ABERTURAS DA LISTA",
    loaded: "Nome da pelada",
    assert: async (page) => {
      await expect(page.locator("#nome-pelada")).toHaveValue("Pelada de Quinta");
      await expect(page.getByText(/Se ficar vazio, usamos Pelada de/)).toBeVisible();
    },
  },
  {
    name: "admin-central",
    prototype: PROTOTYPE.central,
    route: "/admin",
    state: { authenticated: true, stage: "registration-open" },
    setup: asAdmin,
    ready: "CENTRAL DO ADMIN",
    loaded: "RODADA SEMANAL",
  },
  {
    name: "admin-elenco",
    route: "/admin/elenco",
    state: { authenticated: true },
    setup: asAdmin,
    ready: "ELENCO & NOTAS",
    loaded: "João Pedro Alves",
  },
  {
    name: "admin-financeiro",
    route: "/admin/mensalistas",
    state: { authenticated: true, stage: "round-closed" },
    setup: asAdmin,
    ready: "MENSALIDADES & PIX",
    loaded: "Felipe Andrade",
  },
  {
    name: "login",
    route: "/login",
    state: { authenticated: false },
    ready: "Entrar",
    loaded: { placeholder: "(11) 99999-9999" },
    assert: async (page) => {
      // auth-experience: subtítulo neutro, sem dia fixo.
      await expect(page.getByText("Lista, sorteio e súmula da sua pelada")).toBeVisible();
    },
  },
];

test.describe("Revisão UI/UX · telas finais em 375 px", () => {
  test.beforeEach(({}, info) => {
    test.skip(!REVIEW_DIR, "defina UX_REVIEW_DIR para gerar as capturas da revisão");
    test.skip(info.project.name !== "mobile-375", "as capturas da revisão rodam só no projeto mobile-375");
  });

  for (const screen of FINAL_SCREENS) {
    test(`${screen.name} · ${screen.route}`, async ({ page }) => {
      test.setTimeout(120_000);
      page.setDefaultTimeout(30_000);

      const state = createState(screen.state ?? { authenticated: true });
      screen.setup?.(state);
      await screen.init?.(page);
      await mockApi(page, state);
      await page.clock.setFixedTime(FIXED_NOW);

      await page.goto(screen.route, { waitUntil: "domcontentloaded" });
      await expect(page.getByText(screen.ready).first()).toBeVisible();
      await expectLoaded(page, screen.loaded);
      await screen.assert?.(page);

      await capture(page, test.info(), screen, { final: true });
    });
  }
});

// ---------- Push: Perfil e Avisos nos 4 estados ----------

test.describe("Revisão UI/UX · push no Perfil e em Avisos", () => {
  test.beforeEach(({}, info) => {
    test.skip(!REVIEW_DIR, "defina UX_REVIEW_DIR para gerar as capturas da revisão");
    test.skip(info.project.name !== "mobile-375", "as capturas da revisão rodam só no projeto mobile-375");
  });

  for (const mode of ["loading", "off", "on", "unavailable"] as const) {
    test(`perfil · push ${mode}`, async ({ page }) => {
      test.setTimeout(120_000);
      page.setDefaultTimeout(30_000);

      const state = createState({ authenticated: true });
      if (mode === "unavailable") state.notifications.push = { mode: "Disabled", keyId: null };
      await mockApi(page, state);
      // O Perfil resolve o modo do servidor pela chave VAPID; segurá-la deixa o card em skeleton.
      const release = mode === "loading" ? await holdRoute(page, "/api/notifications/vapid-public-key") : undefined;
      await controlPush(page, {
        permission: mode === "on" ? "granted" : "default",
        endpoint: mode === "on" ? "https://push.example/device" : null,
      });
      await page.clock.setFixedTime(FIXED_NOW);

      await page.goto("/perfil", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { level: 1, name: "Lucas 7" })).toBeVisible();
      await expect(page.getByText("Temporada")).toBeVisible();
      await expectPushState(page, mode);

      await capture(page, test.info(), { name: `perfil-push-${mode}`, prototype: PROTOTYPE.perfil }, { final: mode !== "loading" });
      release?.();
    });

    test(`avisos · push ${mode}`, async ({ page }) => {
      test.setTimeout(120_000);
      page.setDefaultTimeout(30_000);

      const state = createState({ authenticated: true });
      if (mode === "unavailable") state.notifications.push = { mode: "Disabled", keyId: null };
      await mockApi(page, state);
      // Em Avisos o modo do servidor vem do mesmo `/notifications/me` da lista (e do sino).
      const release = mode === "loading" ? await holdRoute(page, "/api/notifications/me") : undefined;
      await controlPush(page, {
        permission: mode === "on" ? "granted" : "default",
        endpoint: mode === "on" ? "https://push.example/device" : null,
      });
      await page.clock.setFixedTime(FIXED_NOW);

      await page.goto("/avisos", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { name: "AVISOS", exact: true })).toBeVisible();
      if (mode === "loading") {
        await expect(page.getByRole("status", { name: "Carregando avisos" })).toBeVisible();
      } else {
        await expect(page.getByText("Lista de quinta aberta").first()).toBeVisible();
      }
      await expectPushState(page, mode);

      await capture(page, test.info(), { name: `avisos-push-${mode}`, prototype: PROTOTYPE.avisos }, { final: mode !== "loading" });
      release?.();
    });
  }
});

// ---------- Cada tela no estado de carregamento ----------

type LoadingScreen = {
  name: string;
  route: string;
  state?: MockOptions;
  setup?: (state: MockState) => void;
  /** Skeleton no formato da tela que prova o primeiro frame de carregamento. */
  skeleton: string | RegExp;
  subpage?: boolean;
  prototype?: string;
};

const LOADING_SCREENS: LoadingScreen[] = [
  { name: "home-loading", prototype: PROTOTYPE.home, route: "/", skeleton: "Carregando a próxima ação" },
  {
    name: "admin-aberturas-loading",
    prototype: PROTOTYPE.aberturas,
    route: "/admin/aberturas",
    setup: asAdmin,
    skeleton: "Carregando a configuração",
    subpage: true,
  },
  { name: "perfil-loading", prototype: PROTOTYPE.perfil, route: "/perfil", skeleton: "Carregando histórico" },
  {
    name: "admin-central-loading",
    prototype: PROTOTYPE.central,
    route: "/admin",
    setup: asAdmin,
    skeleton: "Carregando a rodada",
  },
  { name: "admin-elenco-loading", route: "/admin/elenco", setup: asAdmin, skeleton: "Carregando elenco" },
  {
    name: "admin-financeiro-loading",
    route: "/admin/mensalistas",
    state: { authenticated: true, stage: "round-closed" },
    setup: asAdmin,
    skeleton: "Carregando mensalidades",
  },
];

test.describe("Revisão UI/UX · telas carregando", () => {
  test.beforeEach(({}, info) => {
    test.skip(!REVIEW_DIR, "defina UX_REVIEW_DIR para gerar as capturas da revisão");
    test.skip(info.project.name !== "mobile-375", "as capturas da revisão rodam só no projeto mobile-375");
  });

  for (const screen of LOADING_SCREENS) {
    test(`${screen.name} · ${screen.route}`, async ({ page }) => {
      test.setTimeout(120_000);
      page.setDefaultTimeout(30_000);

      const state = createState({ authenticated: true, ...screen.state });
      screen.setup?.(state);
      await mockApi(page, state);
      // Registrado depois do mock: a sessão e o sino respondem, o conteúdo fica pendente.
      await holdContentApis(page);
      await page.clock.setFixedTime(FIXED_NOW);

      await page.goto(screen.route, { waitUntil: "domcontentloaded" });
      await confirmSession(page, screen.subpage);
      await expect(page.getByRole("status", { name: screen.skeleton }).first()).toBeVisible();
      // Nenhum texto de carregamento legado pode aparecer na captura.
      expect(await page.getByText("Carregando…").count()).toBe(0);

      await capture(page, test.info(), { name: screen.name, prototype: screen.prototype }, { final: false });
    });
  }

  test("login-loading · /login", async ({ page }) => {
    test.setTimeout(120_000);
    page.setDefaultTimeout(30_000);

    const state = createState({ authenticated: false });
    await mockApi(page, state);
    // O Login não tem skeleton de dados; o estado de carregamento é o envio do formulário.
    const release = await holdRoute(page, "/api/auth/login");
    await page.clock.setFixedTime(FIXED_NOW);

    // O efeito de sessão só roda depois da hidratação: esperar a resposta garante que o formulário
    // já tem o onSubmit do React (sem isso, o clique vira um submit nativo e o botão não fica busy).
    const sessionChecked = page.waitForResponse((response) => {
      const path = new URL(response.url()).pathname;
      return path === "/api/auth/me" || path === "/api/groups/current";
    });
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await sessionChecked;
    await expect(page.getByRole("heading", { name: "Entrar", exact: true })).toBeVisible();
    await page.getByPlaceholder("(11) 99999-9999").fill("11987654321");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.locator("#password").fill("senha-segura");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("button", { name: "Entrar" })).toHaveAttribute("aria-busy", "true");

    await capture(page, test.info(), { name: "login-loading" }, { final: false });
    release();
  });
});

// ---------- Guarda dos protótipos ----------

test.describe("Revisão UI/UX · protótipos", () => {
  test.beforeEach(({}, info) => {
    test.skip(!REVIEW_DIR, "defina UX_REVIEW_DIR para gerar as capturas da revisão");
    test.skip(info.project.name !== "mobile-375", "as capturas da revisão rodam só no projeto mobile-375");
  });

  test("A–E presentes; A é o ícone do app, não uma tela", async () => {
    for (const file of [
      "A-icone-do-app.png",
      PROTOTYPE.home,
      PROTOTYPE.aberturas,
      PROTOTYPE.perfil,
      PROTOTYPE.central,
    ]) {
      expect(existsSync(join(PROTOTYPES_DIR, file)), `protótipo ausente: ${file}`).toBe(true);
    }
  });
});
