import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { createState, MOCK_NOW, mockApi } from "./fixtures/mock-api";

/**
 * Foco da tarefa 3.4: o card "Avisos no celular" não pode mudar de altura entre o skeleton e os
 * estados finais, nem empurrar o conteúdo seguinte quando o push resolve. Roda em 375 px com o mock
 * da suíte; a captura ampla dos quatro estados fica para a 5.1.
 *
 *   npm --prefix apps/web run test:e2e -- push-card-layout --project=mobile-375
 *
 * O teste segura a resolução do servidor (VAPID/avisos) e/ou `getSubscription`, confirma
 * `[data-state=loading]` + `aria-busy`, mede, libera e confirma o estado de destino.
 */

const PUSH_LABEL = "Avisos no celular";
const FIXED_NOW = new Date(MOCK_NOW);

type Screen = "perfil" | "avisos";
type Mode = "loading" | "off" | "on" | "unavailable";
type OffVariant = "denied" | "ios" | "unsupported";

type Box = { top: number; height: number; width: number };
type Metrics = {
  state: string;
  ariaBusy: string | null;
  card: { top: number; height: number };
  title: Box;
  badge: Box;
  content: Box;
  body: Box & { scrollHeight: number; overflow: number };
  action: Box;
  titleText: string;
  titleClipped: boolean;
  badgeBelow: boolean;
  nextTop: number | null;
  buttons: number;
};

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

type PushControlOptions = {
  permission?: "default" | "granted" | "denied";
  endpoint?: string | null;
  ios?: boolean;
  unsupported?: boolean;
  failRead?: boolean;
};

/** Controla a leitura da inscrição: o card fica em loading até `__releasePush`. */
async function controlPush(page: Page, options: PushControlOptions) {
  await page.addInitScript((opts) => {
    if (opts.ios) {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      });
      Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, get: () => 5 });
    }
    if (opts.unsupported) {
      try {
        delete (window as unknown as { Notification?: unknown }).Notification;
      } catch {
        /* navegador de teste sem Notification */
      }
      try {
        delete (window as unknown as { PushManager?: unknown }).PushManager;
      } catch {
        /* navegador de teste sem PushManager */
      }
    } else if ("Notification" in window) {
      Object.defineProperty(Notification, "permission", { configurable: true, get: () => opts.permission ?? "default" });
    }

    const w = window as unknown as {
      __pushSubscription?: { endpoint: string } | null;
      __pushReleased?: boolean;
      __pushWaiters?: Array<() => void>;
      __releasePush?: () => void;
    };
    w.__pushSubscription = opts.endpoint ? { endpoint: opts.endpoint } : null;
    w.__pushReleased = false;
    w.__pushWaiters = [];
    w.__releasePush = () => {
      w.__pushReleased = true;
      for (const resolve of w.__pushWaiters?.splice(0) ?? []) resolve();
    };

    if ("serviceWorker" in navigator) {
      const registration = {
        pushManager: {
          getSubscription: () => {
            const wait = w.__pushReleased ? Promise.resolve() : new Promise<void>((resolve) => w.__pushWaiters!.push(resolve));
            return wait.then(() => {
              if (opts.failRead) throw new Error("service worker indisponível");
              return w.__pushSubscription ?? null;
            });
          },
        },
      };
      try {
        Object.defineProperty(navigator.serviceWorker, "getRegistration", { configurable: true, value: async () => registration });
        Object.defineProperty(navigator.serviceWorker, "register", { configurable: true, value: async () => registration });
      } catch {
        /* sem serviceWorker: o card cai no estado de suporte do navegador */
      }
    }
  }, options);
}

async function releasePush(page: Page) {
  await page.evaluate(() => (window as unknown as { __releasePush?: () => void }).__releasePush?.());
}

/** Portal do Next e barras fixas: a página inteira não deve ganhar ruído na comparação. */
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
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

async function expectState(page: Page, mode: Mode) {
  const card = page.getByRole("region", { name: PUSH_LABEL });
  await expect(card).toHaveAttribute("data-state", mode);
  if (mode === "loading") {
    await expect(card).toHaveAttribute("aria-busy", "true");
    await expect(card.getByRole("status", { name: "Carregando os avisos no celular" })).toBeVisible();
    await expect(card.getByText("Desativado", { exact: true })).toHaveCount(0);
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

async function measure(page: Page, screen: Screen): Promise<Metrics> {
  const card = page.getByRole("region", { name: PUSH_LABEL });
  await expect(card).toBeVisible();
  return card.evaluate((el, currentScreen) => {
    const box = (node: Element): Box => {
      const rect = node.getBoundingClientRect();
      return { top: rect.top, height: rect.height, width: rect.width };
    };
    const title = el.querySelector("[data-push-title]")!;
    const badge = el.querySelector("[data-push-badge]")!;
    const content = el.querySelector("[data-push-content]")!;
    const body = el.querySelector("[data-push-body]")!;
    const action = el.querySelector("[data-push-action]")!;
    const heading = title.querySelector("h2")!;
    const cardRect = el.getBoundingClientRect();
    const titleRect = title.getBoundingClientRect();
    const badgeRect = badge.getBoundingClientRect();
    const section = el.closest('section[aria-label="App e avisos"]');
    const next = currentScreen === "perfil" ? section?.nextElementSibling : el.nextElementSibling;
    return {
      state: el.getAttribute("data-state") ?? "",
      ariaBusy: el.getAttribute("aria-busy"),
      card: { top: cardRect.top, height: cardRect.height },
      title: box(title),
      badge: box(badge),
      content: box(content),
      body: { ...box(body), scrollHeight: body.scrollHeight, overflow: body.scrollHeight - body.clientHeight },
      action: box(action),
      titleText: heading.textContent ?? "",
      titleClipped: heading.scrollWidth > heading.clientWidth || heading.scrollHeight > heading.clientHeight,
      badgeBelow: badgeRect.top >= titleRect.bottom - 0.5,
      // Posição na página, não na janela: a captura do card pode ter rolado a tela.
      nextTop: next ? next.getBoundingClientRect().top + window.scrollY : null,
      buttons: el.querySelectorAll("button").length,
    };
  }, screen);
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  const pagePath = testInfo.outputPath(`${name}-page.png`);
  const cardPath = testInfo.outputPath(`${name}-card.png`);
  mkdirSync(dirname(pagePath), { recursive: true });
  await page.screenshot({ path: pagePath, fullPage: true, animations: "disabled" });
  await page.getByRole("region", { name: PUSH_LABEL }).screenshot({ path: cardPath, animations: "disabled" });
  testInfo.attachments.push({ name: `${name}-page`, path: pagePath, contentType: "image/png" });
  testInfo.attachments.push({ name: `${name}-card`, path: cardPath, contentType: "image/png" });
}

function writeMetrics(testInfo: TestInfo, name: string, value: unknown) {
  const path = testInfo.outputPath(`${name}-metrics.json`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2));
  console.log(`PUSH_CARD_LAYOUT ${name} ${JSON.stringify(value)}`);
  testInfo.attachments.push({ name: `${name}-metrics`, path, contentType: "application/json" });
}

/**
 * O card antigo ocupava ~276 px. O orçamento compacto fecha em 178 px a 375 px: p-3 (24) + título
 * (24) + 4 + selo (24) + 8 + conteúdo 92 (corpo de até 2 linhas + 8 + ação 44) + borda (2).
 * A ajuda longa foi enxugada para caber nesse mesmo orçamento: nenhum estado pode crescer na
 * resolução, e o topo do bloco seguinte tem de ficar onde estava.
 */
const COMPACT_CARD_HEIGHT = 178;
const COMPACT_CARD_MAX = 182;
const COMPACT_CONTENT_HEIGHT = 92;
const COMPACT_CONTENT_MAX = 93;

function expectFixedLayout(before: Metrics, after: Metrics, { checkNext = true }: { checkNext?: boolean } = {}) {
  expect(after.card.height).toBeCloseTo(before.card.height, 2);
  expect(after.card.height).toBeGreaterThanOrEqual(COMPACT_CARD_HEIGHT - 2);
  expect(after.card.height).toBeLessThanOrEqual(COMPACT_CARD_MAX);
  expect(after.title.height).toBeCloseTo(before.title.height, 2);
  expect(after.badge.height).toBeCloseTo(before.badge.height, 2);
  // O corpo e a ação dividem o mesmo orçamento; o bloco de conteúdo não muda ao resolver.
  expect(after.content.height).toBeCloseTo(before.content.height, 2);
  expect(after.content.height).toBeGreaterThanOrEqual(COMPACT_CONTENT_HEIGHT - 1);
  expect(after.content.height).toBeLessThanOrEqual(COMPACT_CONTENT_MAX);
  expect(after.titleText).toBe(PUSH_LABEL);
  expect(after.titleClipped).toBe(false);
  expect(after.badgeBelow).toBe(true);
  expect(after.body.overflow).toBeLessThanOrEqual(0);
  if (before.action.height > 0 && after.action.height > 0) {
    expect(after.action.height).toBeCloseTo(before.action.height, 2);
  }
  if (after.action.height > 0) expect(after.action.height).toBeGreaterThanOrEqual(44);
  if (checkNext) {
    expect(before.nextTop).not.toBeNull();
    expect(after.nextTop).not.toBeNull();
    expect(after.nextTop!).toBeCloseTo(before.nextTop!, 2);
  }
}

/**
 * Sobe o mock e a tela, segura a resolução do push e devolve como liberar.
 * - unavailable em Perfil: segura o 503 do VAPID; em Avisos: segura `/notifications/me` com Disabled.
 * - off/on/ajudas longas: segura `getSubscription` (o servidor já respondeu Enabled).
 */
async function prepare(page: Page, screen: Screen, mode: Mode, variant?: OffVariant, extra: { failRead?: boolean } = {}) {
  const state = createState({ authenticated: true });
  if (mode === "unavailable") state.notifications.push = { mode: "Disabled", keyId: null };
  await mockApi(page, state);

  await controlPush(page, {
    permission: variant === "denied" ? "denied" : mode === "on" ? "granted" : "default",
    endpoint: mode === "on" ? "https://push.example/device" : null,
    ios: variant === "ios",
    unsupported: variant === "unsupported",
    failRead: extra.failRead,
  });

  let releaseServer: (() => void) | undefined;
  if (mode === "unavailable" && screen === "perfil") {
    const gate = deferred();
    releaseServer = gate.resolve;
    await page.route("**/api/notifications/vapid-public-key", async (route) => {
      await gate.promise;
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ code: "push_not_configured", message: "Push desligado no servidor." }),
      });
    });
  }
  if (mode === "unavailable" && screen === "avisos") {
    const gate = deferred();
    releaseServer = gate.resolve;
    await page.route((url) => url.pathname === "/api/notifications/me", async (route) => {
      await gate.promise;
      state.notifications.push = { mode: "Disabled", keyId: null };
      await route.fallback();
    });
  }

  await page.clock.setFixedTime(FIXED_NOW);
  const serverResponse = page.waitForResponse((response) => {
    const path = new URL(response.url()).pathname;
    return screen === "perfil" ? path === "/api/notifications/vapid-public-key" : path === "/api/notifications/me";
  });
  await page.goto(screen === "perfil" ? "/perfil" : "/avisos", { waitUntil: "domcontentloaded" });
  if (mode !== "unavailable") await serverResponse;

  await expect(page.getByRole("region", { name: PUSH_LABEL })).toBeVisible();
  if (screen === "perfil") {
    await expect(page.getByRole("heading", { level: 1, name: "Lucas 7" })).toBeVisible();
  } else if (mode !== "unavailable") {
    await expect(page.getByText("Lista de quinta aberta").first()).toBeVisible();
  } else {
    await expect(page.getByRole("status", { name: "Carregando avisos" }).first()).toBeVisible();
  }

  await freezeChrome(page);
  await expectState(page, "loading");
  return { releaseServer, state };
}

test.describe("Card Avisos no celular · altura fixa em 375 px", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "mobile-375", "as medições rodam no viewport mobile-375");
  });

  for (const screen of ["perfil", "avisos"] as const) {
    for (const mode of ["loading", "off", "on", "unavailable"] as const) {
      test(`${screen} · ${mode}`, async ({ page }, testInfo) => {
        test.setTimeout(90_000);
        const { releaseServer } = await prepare(page, screen, mode);
        const before = await measure(page, screen);
        expect(before.state).toBe("loading");
        expect(before.ariaBusy).toBe("true");
        await capture(page, testInfo, `${screen}-${mode}-loading`);

        if (mode === "loading") {
          writeMetrics(testInfo, `${screen}-${mode}`, { screen, mode, loading: before });
          await capture(page, testInfo, `${screen}-loading`);
          return;
        }

        if (releaseServer) releaseServer();
        else await releasePush(page);
        await expectState(page, mode);
        if (mode === "unavailable" && screen === "avisos") {
          await expect(page.getByText("Lista de quinta aberta").first()).toBeVisible();
        }
        const after = await measure(page, screen);
        // O conteúdo seguinte só pode ser comparado quando a lista atrás do card já estava resolvida.
        expectFixedLayout(before, after, { checkNext: mode !== "unavailable" || screen === "perfil" });
        if (mode === "off") await expect(page.getByRole("button", { name: "Ativar notificações" })).toBeVisible();
        if (mode === "on") {
          const disable = page.getByRole("button", { name: "Desativar neste aparelho" });
          await expect(disable).toBeVisible();
          // Desligar avisos não é confirmação: nenhum ícone de check no botão.
          await expect(disable.locator("svg")).toHaveCount(0);
        }
        writeMetrics(testInfo, `${screen}-${mode}`, { screen, mode, loading: before, final: after });
        await capture(page, testInfo, `${screen}-${mode}`);
      });
    }
  }

  for (const screen of ["perfil", "avisos"] as const) {
    test.describe(`${screen} · ajuda longa sem salto`, () => {
      for (const variant of ["denied", "ios", "unsupported"] as const) {
        test(variant, async ({ page }, testInfo) => {
          test.setTimeout(90_000);
          await prepare(page, screen, "off", variant);
          const before = await measure(page, screen);
          expect(before.state).toBe("loading");

          await releasePush(page);
          await expectState(page, "off");
          const card = page.getByRole("region", { name: PUSH_LABEL });
          if (variant === "denied") await expect(card.getByText(/configurações/)).toBeVisible();
          if (variant === "ios") await expect(card.getByText(/Tela de Início/)).toBeVisible();
          if (variant === "unsupported") await expect(card.getByText(/não recebe notificações push/)).toBeVisible();
          if (variant !== "unsupported") await expect(card.getByRole("button", { name: "Verificar de novo" })).toBeVisible();

          const after = await measure(page, screen);
          // denied/iOS/unsupported agora cabem no mesmo orçamento do skeleton: o bloco seguinte não move.
          expectFixedLayout(before, after);
          writeMetrics(testInfo, `${screen}-off-${variant}`, { screen, variant, loading: before, final: after });
          await capture(page, testInfo, `${screen}-off-${variant}`);
        });
      }

      test("falha de leitura mantém verificação e revogação acessíveis sem recorte", async ({ page }, testInfo) => {
        test.setTimeout(90_000);
        await prepare(page, screen, "off", undefined, { failRead: true });
        const before = await measure(page, screen);
        expect(before.state).toBe("loading");

        await releasePush(page);

        const card = page.getByRole("region", { name: PUSH_LABEL });
        await expect(card).toHaveAttribute("data-verification", "unverified");
        await expect(card.getByText("Não verificado", { exact: true })).toBeVisible();
        await expect(card.getByText(/Não foi possível verificar este aparelho/)).toBeVisible();
        await expect(card.getByRole("button", { name: "Verificar de novo" })).toBeVisible();
        await expect(card.getByRole("button", { name: "Desativar" })).toBeVisible();

        const after = await measure(page, screen);
        // As duas ações dividem uma linha de 44 px: a falha de leitura também não move o bloco seguinte.
        expectFixedLayout(before, after);

        const geometry = await card.evaluate((el) => {
          const body = el.querySelector("[data-push-body]")!;
          const action = el.querySelector("[data-push-action]")!;
          const buttons = [...el.querySelectorAll("button")];
          const lastButton = buttons[buttons.length - 1];
          return {
            bodyOverflow: body.scrollHeight - body.clientHeight,
            actionOverflow: action.scrollHeight - action.clientHeight,
            lastButtonBottom: lastButton.getBoundingClientRect().bottom,
            cardBottom: el.getBoundingClientRect().bottom,
          };
        });
        expect(geometry.bodyOverflow).toBeLessThanOrEqual(0);
        expect(geometry.actionOverflow).toBeLessThanOrEqual(0);
        expect(geometry.lastButtonBottom).toBeLessThanOrEqual(geometry.cardBottom + 0.5);

        writeMetrics(testInfo, `${screen}-off-read-failed`, { screen, loading: before, final: after, ...geometry });
        await capture(page, testInfo, `${screen}-off-read-failed`);
      });
    });
  }
});
