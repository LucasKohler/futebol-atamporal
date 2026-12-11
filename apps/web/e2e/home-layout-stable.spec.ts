import { expect, test, type Page } from "@playwright/test";
import { createState, MOCK_NOW, mockApi } from "./fixtures/mock-api";

/**
 * app-performance / "Layout estável" na Home (375 px, sessão confirmada).
 *
 * A rodada resolve na hora, mas diária, histórico de goleiro e estatísticas ficam em portões
 * separados. Medimos o `getBoundingClientRect().top` do hero e do topo da próxima ação (o
 * contêiner `[data-home-action]`, que representa o primeiro card nos dois estados) antes e
 * depois de cada resposta. Tolerância de 1 px após a animação de etapa assentar (280 ms).
 *
 * Reproduzir (o app precisa estar de pé):
 *
 *   npm --prefix apps/web run dev -- --port 3100
 *   $env:E2E_BASE_URL='http://127.0.0.1:3100'
 *   npm --prefix apps/web run test:e2e -- home-layout --project=mobile-375
 */

const FIXED_NOW = new Date(MOCK_NOW);

type Top = { heroTop: number; actionTop: number; heroHeight: number };

type Deferred = { opened: Promise<void>; open: () => void };

function deferred(): Deferred {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/** Pausa a resposta até o teste liberar; depois segue para o mock da API. */
async function hold(page: Page, matches: (path: string) => boolean, gate: Deferred) {
  await page.route("**/api/**", async (route) => {
    if (matches(new URL(route.request().url()).pathname)) {
      await gate.opened;
    }
    return route.fallback();
  });
}

/** Segura os chunks JS do Next: a hidratação (e a sessão) só acontece quando o teste liberar. */
async function holdNextChunks(page: Page, gate: Deferred) {
  await page.route(
    (url) => url.pathname.startsWith("/_next/static/") && url.pathname.endsWith(".js"),
    async (route) => {
      await gate.opened;
      return route.continue();
    },
  );
}

/**
 * Dispara o `beforeinstallprompt` controlado até o banner virar `prompt`. Antes da hidratação o
 * listener do módulo ainda não existe; uma chamada única poderia se perder (o HTML estático já
 * mostra o convite, então "banner visível" não prova mais que o React hidratou).
 */
async function promptUntilReady(page: Page) {
  await page.evaluate(() => {
    const fire = () => {
      const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
      };
      event.prompt = async () => {};
      event.userChoice = Promise.resolve({ outcome: "accepted" as const });
      window.dispatchEvent(event);
    };
    fire();
    const timer = window.setInterval(() => {
      if (document.querySelector('[data-install-banner][data-install-banner-state="prompt"]')) {
        window.clearInterval(timer);
        return;
      }
      fire();
    }, 100);
    window.setTimeout(() => window.clearInterval(timer), 5_000);
  });
}

async function settle(page: Page) {
  // fa-stage-in usa --duration-slow (280 ms); 450 ms cobre a animação e o paint.
  await page.waitForTimeout(450);
}

async function tops(page: Page): Promise<Top> {
  return page.evaluate(() => {
    const hero = document.querySelector('[aria-label="Seu resumo"]');
    const action = document.querySelector("[data-home-action]");
    if (!hero || !action) throw new Error("âncoras da Home não encontradas");
    const h = hero.getBoundingClientRect();
    const a = action.getBoundingClientRect();
    return {
      heroTop: Math.round(h.top * 100) / 100,
      actionTop: Math.round(a.top * 100) / 100,
      heroHeight: Math.round(h.height * 100) / 100,
    };
  });
}

/** Com `truncate`, scrollWidth maior que clientWidth quer dizer reticências (texto cortado). */
async function textFits(page: Page, selector: string): Promise<boolean> {
  // Espera a fonte real: medir com a fallback pode esconder (ou inventar) um corte.
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    return el !== null && el.scrollWidth <= el.clientWidth + 1;
  }, selector);
}

/** Distância real entre a borda inferior do banner e o topo do card do jogador. */
async function bannerHeroGap(page: Page): Promise<number> {
  return page.evaluate(() => {
    const b = document.querySelector("[data-install-banner]");
    const hero = document.querySelector('[aria-label="Seu resumo"]');
    if (!b || !hero) throw new Error("banner ou hero ausentes");
    return Math.round((hero.getBoundingClientRect().top - b.getBoundingClientRect().bottom) * 100) / 100;
  });
}

test.describe("Home · layout estável em 375 px", () => {
  test("banner de instalação: orientação no lugar do slot, prompt tardio não move o hero e alvos de 44 px", async ({ page }) => {
    test.setTimeout(120_000);

    // O Chromium do Playwright pode disparar `beforeinstallprompt` sozinho; o teste segura o evento
    // nativo até querer simular o prompt tardio (aí libera e dispara um evento controlado).
    await page.addInitScript(() => {
      const w = window as Window & { __faAllowInstallPrompt?: boolean; __faAllowInstallPromptNow?: () => void };
      w.__faAllowInstallPrompt = false;
      w.__faAllowInstallPromptNow = () => {
        w.__faAllowInstallPrompt = true;
      };
      window.addEventListener(
        "beforeinstallprompt",
        (event) => {
          if (!w.__faAllowInstallPrompt) event.stopImmediatePropagation();
        },
        true,
      );
    });

    const state = createState({ authenticated: true, stage: "round-closed" });
    await mockApi(page, state);
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const banner = page.locator("[data-install-banner]");
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute("data-install-banner-state", "waiting");
    // Chromium sem evento: nada de slot vazio permanente, e nenhum "Instalar" sem efeito.
    await expect(page.locator("[data-install-banner-placeholder]")).toHaveCount(0);
    await expect(banner.getByText("Abra o menu → Instalar app")).toBeVisible();
    await expect(banner.getByRole("button", { name: "Instalar" })).toHaveCount(0);
    // O apoio estático não é região viva: a região de status existe vazia até o usuário agir.
    await expect(banner.locator('[role="status"]')).toHaveText("");
    expect(await banner.locator("p").evaluate((p) => p.closest('[role="status"]') === null)).toBe(true);
    // Título e orientação inteiros no espaço estreito de 375 px (sem reticências).
    expect(await textFits(page, "[data-install-banner] h2"), "título do convite inteiro").toBe(true);
    expect(await textFits(page, "[data-install-banner] p"), "orientação do convite inteira").toBe(true);
    await expect(page.getByLabel("Seu resumo")).toBeVisible();
    await expect(page.locator("[data-home-action]")).toBeVisible();

    const dismissBox = await banner.getByRole("button", { name: /Dispensar convite/ }).boundingBox();
    expect(dismissBox).not.toBeNull();
    expect(dismissBox!.width).toBeGreaterThanOrEqual(44);
    expect(dismissBox!.height).toBeGreaterThanOrEqual(44);

    await settle(page);
    expect(await bannerHeroGap(page), "respiro entre banner e hero").toBe(16);

    const before = await tops(page);

    await page.evaluate(() => {
      (window as Window & { __faAllowInstallPromptNow?: () => void }).__faAllowInstallPromptNow?.();
    });
    await promptUntilReady(page);

    await expect(banner).toHaveAttribute("data-install-banner-state", "prompt", { timeout: 15_000 });
    const install = banner.getByRole("button", { name: "Instalar" });
    await expect(install).toBeVisible();
    expect(await textFits(page, "[data-install-banner] h2"), "título com a ação visível").toBe(true);
    const installBox = await install.boundingBox();
    expect(installBox).not.toBeNull();
    expect(installBox!.width).toBeGreaterThanOrEqual(44);
    expect(installBox!.height).toBeGreaterThanOrEqual(44);

    await settle(page);
    const after = await tops(page);
    expect(await bannerHeroGap(page), "respiro depois do prompt").toBe(16);
    expect(Math.abs(after.heroTop - before.heroTop), "topo do hero com prompt tardio").toBeLessThanOrEqual(1);
    expect(Math.abs(after.actionTop - before.actionTop), "topo da próxima ação com prompt tardio").toBeLessThanOrEqual(1);
    expect(after.heroHeight, "altura do hero com prompt tardio").toBeCloseTo(before.heroHeight, 0);
    await expect(page.locator("[data-install-banner-placeholder]")).toHaveCount(0);
  });

  test("banner dispensado: nenhum slot aparece e o hero não começa mais abaixo para saltar", async ({ page }) => {
    test.setTimeout(120_000);

    await page.addInitScript(() => {
      try {
        // Valor fixo no futuro: o relógio do teste é congelado em MOCK_NOW, então Date.now() do
        // init script (antes do clock) não pode decidir o cenário.
        localStorage.setItem("fa.install.dismissedUntil", String(new Date("2099-01-01T00:00:00Z").getTime()));
      } catch {
        // storage bloqueado: a dispensa da sessão cobre o caso testado abaixo
      }
      const w = window as Window & {
        __installSlotSeen?: boolean;
        __installBannerSeen?: boolean;
        __heroTops?: number[];
        __heroSamplingDone?: boolean;
        __stopHeroSampling?: () => void;
      };
      w.__installSlotSeen = false;
      w.__installBannerSeen = false;
      w.__heroTops = [];
      w.__heroSamplingDone = false;
      let stopped = false;
      w.__stopHeroSampling = () => {
        stopped = true;
        w.__heroSamplingDone = true;
      };
      const sample = () => {
        if (document.querySelector("[data-install-banner-placeholder]")) w.__installSlotSeen = true;
        // O convite está no HTML estático, mas escondido pelo script antes do paint. Só conta
        // como "pintado" se chegou a ocupar altura em algum frame — e só com o CSS já carregado,
        // para o HTML ainda sem estilo não virar falso positivo.
        const banner = document.querySelector("[data-install-banner]");
        if (document.readyState === "complete" && banner && banner.getBoundingClientRect().height > 0) {
          w.__installBannerSeen = true;
        }
        const hero = document.querySelector('[aria-label="Seu resumo"]');
        // Mede o contêiner do hero: a animação de entrada aplica translateY só no card.
        const anchor = hero?.parentElement;
        if (anchor) w.__heroTops!.push(Math.round(anchor.getBoundingClientRect().top * 100) / 100);
      };
      // Amostra do HTML estático até o teste parar: o dev server pode demorar para hidratar.
      const started = performance.now();
      let frames = 0;
      const tick = () => {
        if (stopped) return;
        sample();
        if (++frames < 1800 && performance.now() - started < 30_000) requestAnimationFrame(tick);
        else w.__heroSamplingDone = true;
      };
      requestAnimationFrame(tick);
    });

    const state = createState({ authenticated: true, stage: "round-closed" });
    await mockApi(page, state);
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/", { waitUntil: "domcontentloaded" });

    await expect(page.getByLabel("Seu resumo")).toBeVisible();
    await expect(page.locator("[data-install-banner]")).toHaveCount(0);
    await expect(page.locator("[data-install-banner-placeholder]")).toHaveCount(0);
    await settle(page);

    await page.evaluate(() => (window as Window & { __stopHeroSampling?: () => void }).__stopHeroSampling?.());
    await expect
      .poll(
        () => page.evaluate(() => (window as Window & { __heroSamplingDone?: boolean }).__heroSamplingDone === true),
        { timeout: 30_000 },
      )
      .toBe(true);

    const seen = await page.evaluate(() => {
      const w = window as Window & { __installSlotSeen?: boolean; __installBannerSeen?: boolean; __heroTops?: number[] };
      return { slot: w.__installSlotSeen === true, banner: w.__installBannerSeen === true, heroTops: w.__heroTops ?? [] };
    });
    expect(seen.slot, "slot reservado pintado").toBe(false);
    expect(seen.banner, "banner pintado antes de a dispensa valer").toBe(false);
    expect(seen.heroTops.length, "amostras do hero").toBeGreaterThan(10);
    expect(Math.max(...seen.heroTops) - Math.min(...seen.heroTops), "variação do topo do hero").toBeLessThanOrEqual(1);

    // Ao voltar para a Home na mesma aba, a dispensa vencida não mantém o convite oculto.
    await page.locator('a[href="/rankings"]:visible').first().click();
    await page.waitForURL("**/rankings");
    await page.clock.setFixedTime(new Date("2099-01-02T00:00:00Z"));
    await page.locator('a[href="/"]:visible').first().click();
    await expect(page.getByRole("region", { name: "Instale o app" })).toBeVisible();
  });

  // Regressão medida: com os chunks JS retidos, o skeleton do HTML em y=81 ia para y=163 quando a
  // hidratação pintava o banner. Agora o convite já nasce no HTML; o script antes do paint o
  // esconde para dispensado/inelegível, e nenhum cenário move o skeleton.
  for (const scenario of [
    { name: "Chromium elegível", dismissed: false, ua: null },
    { name: "dispensado", dismissed: true, ua: null },
    {
      name: "inelegível",
      dismissed: false,
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.0.0 Mobile/15E148 Safari/604.1",
    },
  ] as const) {
    test(`skeleton não se move com chunks e sessão retardados: ${scenario.name}`, async ({ page }) => {
      test.setTimeout(120_000);

      await page.addInitScript(
        ({ ua, dismissed }) => {
          if (ua) Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => ua });
          if (dismissed) {
            try {
              localStorage.setItem("fa.install.dismissedUntil", String(new Date("2099-01-01T00:00:00Z").getTime()));
            } catch {
              // storage bloqueado: a dispensa não vale, e a asserção de classe falharia alto
            }
          }
          const w = window as Window & {
            __skeletonTops?: number[];
            __bannerOccupied?: boolean;
            __skeletonSamplingDone?: boolean;
            __stopSkeletonSampling?: () => void;
            __faAllowInstallPrompt?: boolean;
            __faAllowInstallPromptNow?: () => void;
          };
          // O Chromium do Playwright pode anunciar instalação mesmo com UA de iPhone: o teste
          // retém o evento nativo para o estado depender só da elegibilidade/da dispensa.
          w.__faAllowInstallPrompt = false;
          w.__faAllowInstallPromptNow = () => {
            w.__faAllowInstallPrompt = true;
          };
          window.addEventListener(
            "beforeinstallprompt",
            (event) => {
              if (!w.__faAllowInstallPrompt) event.stopImmediatePropagation();
            },
            true,
          );
          w.__skeletonTops = [];
          w.__bannerOccupied = false;
          w.__skeletonSamplingDone = false;
          let stopped = false;
          w.__stopSkeletonSampling = () => {
            stopped = true;
            w.__skeletonSamplingDone = true;
          };
          const started = performance.now();
          let frames = 0;
          const tick = () => {
            if (stopped) return;
            const banner = document.querySelector("[data-install-banner]");
            if (document.readyState !== "loading" && banner && banner.getBoundingClientRect().height > 0) {
              w.__bannerOccupied = true;
            }
            const skeleton = document.querySelector('[aria-label="Carregando a home"]');
            if (skeleton) w.__skeletonTops!.push(Math.round(skeleton.getBoundingClientRect().top * 100) / 100);
            if (++frames < 1800 && performance.now() - started < 30_000) requestAnimationFrame(tick);
            else w.__skeletonSamplingDone = true;
          };
          requestAnimationFrame(tick);
        },
        { ua: scenario.ua, dismissed: scenario.dismissed },
      );

      const state = createState({ authenticated: true, stage: "round-closed" });
      await mockApi(page, state);
      await page.clock.setFixedTime(FIXED_NOW);

      const chunks = deferred();
      const session = deferred();
      await holdNextChunks(page, chunks);
      await hold(page, (path) => path === "/api/auth/me", session);

      await page.goto("/", { waitUntil: "commit" });

      const skeleton = page.locator('[aria-label="Carregando a home"]');
      const banner = page.locator("[data-install-banner]");
      const root = page.locator("html");
      await skeleton.waitFor({ state: "visible" });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const before = await skeleton.boundingBox();
      expect(before).not.toBeNull();

      // O convite já vem no HTML; o script antes do paint decide se ele ocupa espaço.
      await expect(banner).toHaveCount(1);
      const hidden = scenario.dismissed || scenario.ua !== null;
      if (hidden) {
        await expect(root).toHaveClass(/fa-install-banner-off/);
        await expect(banner).toBeHidden();
        expect(await page.evaluate(() => (window as Window & { __bannerOccupied?: boolean }).__bannerOccupied)).toBe(false);
      } else {
        await expect(root).not.toHaveClass(/fa-install-banner-off/);
        await expect(banner).toBeVisible();
        await expect(banner).toHaveAttribute("data-install-banner-state", "waiting");
      }

      // Libera os chunks: a hidratação chega, mas a sessão continua retida (skeleton no lugar).
      chunks.open();
      await page.waitForLoadState("load");
      await page.waitForTimeout(600);

      const after = await skeleton.boundingBox();
      expect(after).not.toBeNull();
      expect(Math.abs(after!.y - before!.y), "posição do skeleton antes/depois da hidratação").toBeLessThanOrEqual(1);

      if (hidden) {
        // O convite só sai do DOM depois da hidratação: o skeleton continua no mesmo lugar.
        await expect(banner).toHaveCount(0, { timeout: 15_000 });
      } else {
        // O evento controlado só vira estado se o React já hidratou; o prompt tardio não move nada.
        await page.evaluate(() => (window as Window & { __faAllowInstallPromptNow?: () => void }).__faAllowInstallPromptNow?.());
        await promptUntilReady(page);
        await expect(banner).toHaveAttribute("data-install-banner-state", "prompt", { timeout: 15_000 });
        const afterPrompt = await skeleton.boundingBox();
        expect(afterPrompt).not.toBeNull();
        expect(Math.abs(afterPrompt!.y - before!.y), "posição do skeleton com prompt tardio").toBeLessThanOrEqual(1);
      }

      // A série de frames cobre do HTML estático até depois da hidratação, não só as pontas.
      await page.evaluate(() => (window as Window & { __stopSkeletonSampling?: () => void }).__stopSkeletonSampling?.());
      await expect
        .poll(
          () => page.evaluate(() => (window as Window & { __skeletonSamplingDone?: boolean }).__skeletonSamplingDone === true),
          { timeout: 30_000 },
        )
        .toBe(true);
      const samples = await page.evaluate(() => (window as Window & { __skeletonTops?: number[] }).__skeletonTops ?? []);
      expect(samples.length, "amostras do skeleton").toBeGreaterThan(20);
      expect(Math.max(...samples) - Math.min(...samples), "variação do topo do skeleton").toBeLessThanOrEqual(1);

      session.open();
      await expect(page.getByLabel("Seu resumo")).toBeVisible({ timeout: 15_000 });
    });
  }

  // Regressão 6.3: no Safari iOS realista (sem CriOS), os chunks do Next retidos não podem
  // deixar a instrução de Chromium no primeiro frame. O HTML estático traz as duas instruções
  // e o script antes do paint marca o <html>; o CSS mostra só a do iOS antes da hidratação e
  // o estado `ios-guide` mantém a mesma instrução (e a mesma altura/espaço) depois dela.
  test("banner no Safari iOS: Compartilhar → Início antes e depois da hidratação, sem a instrução de Chromium visível ou acessível", async ({ page }) => {
    test.setTimeout(120_000);

    const iosSafariUA =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
    await page.addInitScript((ua) => {
      Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => ua });
      // O Chromium do Playwright pode anunciar `beforeinstallprompt` mesmo com UA de iPhone;
      // no Safari iOS o evento não existe, então o teste o retém para o estado depender só
      // da plataforma (e nunca virar `prompt` no iPhone).
      window.addEventListener("beforeinstallprompt", (event) => event.stopImmediatePropagation(), true);
    }, iosSafariUA);

    const state = createState({ authenticated: true, stage: "round-closed" });
    await mockApi(page, state);
    await page.clock.setFixedTime(FIXED_NOW);

    const chunks = deferred();
    const session = deferred();
    await holdNextChunks(page, chunks);
    await hold(page, (path) => path === "/api/auth/me", session);

    await page.goto("/", { waitUntil: "commit" });

    const skeleton = page.locator('[aria-label="Carregando a home"]');
    const banner = page.locator("[data-install-banner]");
    const root = page.locator("html");
    await skeleton.waitFor({ state: "visible" });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    // Antes da hidratação: o prepaint reconheceu o Safari iOS e o CSS trocou a instrução.
    await expect(root).toHaveClass(/fa-install-banner-ios/);
    await expect(root).not.toHaveClass(/fa-install-banner-off/);
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute("data-install-banner-state", "waiting");
    await expect(banner.getByText("No iPhone: Compartilhar → Início")).toBeVisible();
    const chromiumSupport = banner.locator('[data-install-support="chromium"]');
    await expect(chromiumSupport).toBeHidden();
    await expect(banner.getByText("Abra o menu → Instalar app")).toBeHidden();
    const snapshotBefore = await banner.ariaSnapshot();
    expect(snapshotBefore, "instrução de Chromium na árvore acessível antes da hidratação").not.toContain("Abra o menu → Instalar app");
    expect(snapshotBefore, "instrução do iOS na árvore acessível antes da hidratação").toContain("No iPhone: Compartilhar → Início");
    await expect(banner.getByRole("button", { name: "Instalar" })).toHaveCount(0);
    const dismissBox = await banner.getByRole("button", { name: /Dispensar convite/ }).boundingBox();
    expect(dismissBox).not.toBeNull();
    expect(dismissBox!.width).toBeGreaterThanOrEqual(44);
    expect(dismissBox!.height).toBeGreaterThanOrEqual(44);

    const beforeBanner = await banner.boundingBox();
    const beforeSkeleton = await skeleton.boundingBox();
    expect(beforeBanner).not.toBeNull();
    expect(beforeSkeleton).not.toBeNull();
    expect(beforeSkeleton!.y - (beforeBanner!.y + beforeBanner!.height), "respiro entre banner e skeleton antes da hidratação").toBeCloseTo(16, 0);

    // Libera os chunks: a hidratação chega, mas a sessão continua retida (skeleton no lugar).
    // Sem espera fixa: as asserções abaixo aguardam `ios-guide` (e a saída do suporte Chromium)
    // antes de qualquer medida, então a sincronia com a hidratação fica preservada.
    chunks.open();
    await page.waitForLoadState("load");

    await expect(banner).toHaveAttribute("data-install-banner-state", "ios-guide", { timeout: 15_000 });
    await expect(banner.getByText("No iPhone: Compartilhar → Início")).toBeVisible();
    await expect(chromiumSupport).toHaveCount(0);
    await expect(banner.getByText("Abra o menu → Instalar app")).toHaveCount(0);
    expect(await banner.ariaSnapshot(), "instrução de Chromium na árvore acessível depois da hidratação").not.toContain("Abra o menu → Instalar app");
    await expect(banner.locator('[role="status"]')).toHaveText("");

    const afterBanner = await banner.boundingBox();
    const afterSkeleton = await skeleton.boundingBox();
    expect(afterBanner).not.toBeNull();
    expect(afterSkeleton).not.toBeNull();
    expect(Math.abs(afterBanner!.height - beforeBanner!.height), "altura do banner antes/depois da hidratação").toBeLessThanOrEqual(1);
    expect(Math.abs(afterSkeleton!.y - beforeSkeleton!.y), "posição do skeleton antes/depois da hidratação").toBeLessThanOrEqual(1);
    expect(afterSkeleton!.y - (afterBanner!.y + afterBanner!.height), "respiro entre banner e skeleton depois da hidratação").toBeCloseTo(16, 0);

    session.open();
    await expect(page.getByLabel("Seu resumo")).toBeVisible({ timeout: 15_000 });
    await expect(banner).toHaveAttribute("data-install-banner-state", "ios-guide");
    await expect(banner.getByText("No iPhone: Compartilhar → Início")).toBeVisible();
    // O hero entra com `fa-stage-in` (deslocamento inicial de 8 px); o poll aguarda o fim da
    // animação sem espera fixa, preservando a exigência de exatamente 16 px.
    await expect
      .poll(() => bannerHeroGap(page), { timeout: 15_000, message: "respiro entre banner e hero com sessão confirmada" })
      .toBe(16);
  });

  test("diária, função e estatísticas não movem o hero nem o início da próxima ação", async ({ page }) => {
    test.setTimeout(120_000);

    const state = createState({ authenticated: true, stage: "round-closed" });
    // A última pelada foi no gol: o selo precisa terminar em "Goleiro", nunca passar por "Linha".
    state.history.history = state.history.history.map((item, index) =>
      index === 0 ? { ...item, playedGoalkeeper: true } : item,
    );

    const fees = deferred();
    const history = deferred();
    const season = deferred();

    await mockApi(page, state);
    await hold(page, (path) => path.endsWith("/my-payments"), fees);
    await hold(page, (path) => path.endsWith("/history"), history);
    await hold(page, (path) => path.endsWith("/season"), season);
    await page.clock.setFixedTime(FIXED_NOW);

    await page.goto("/", { waitUntil: "domcontentloaded" });

    // Sessão confirmada: hero e sino visíveis antes de qualquer medição.
    const hero = page.getByLabel("Seu resumo");
    await expect(page.getByRole("link", { name: /Avisos/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Perfil de/ })).toBeVisible();
    await expect(hero).toBeVisible();
    // Rodada já resolvida: o card de ação está no skeleton porque só a diária está pendente.
    await expect(page.getByRole("status", { name: "Carregando a próxima ação" })).toBeVisible();
    await expect(hero.locator(".fa-skeleton").first()).toBeVisible();
    await expect(page.getByText("Jogador · Linha")).toHaveCount(0);
    await expect(page.getByText("Jogador · Goleiro")).toHaveCount(0);

    // Registra qualquer "Linha" transitório no hero durante toda a troca de estado.
    await page.evaluate(() => {
      const w = window as Window & { __linhaSeen?: boolean };
      w.__linhaSeen = document.body.textContent?.includes("Jogador · Linha") ?? false;
      const observer = new MutationObserver(() => {
        if (document.body.textContent?.includes("Jogador · Linha")) w.__linhaSeen = true;
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    });

    await settle(page);
    const before = await tops(page);

    history.open();
    await expect(page.getByText("Jogador · Goleiro")).toBeVisible();
    await expect(page.getByText("Jogador · Linha")).toHaveCount(0);
    await settle(page);
    const afterRole = await tops(page);

    season.open();
    await expect(page.getByText("DEFESAS")).toBeVisible();
    await expect(page.getByText("MELHOR GOL.")).toBeVisible();
    await settle(page);
    const afterStats = await tops(page);

    fees.open();
    await expect(page.getByText("Pelada encerrada")).toBeVisible();
    await settle(page);
    const after = await tops(page);

    const report = { before, afterRole, afterStats, after };
    console.log("home-layout-stability", JSON.stringify(report));
    test.info().annotations.push({
      type: "home-layout-stability",
      description: JSON.stringify(report),
    });

    for (const [label, value] of [
      ["função", afterRole],
      ["estatísticas", afterStats],
      ["diária", after],
    ] as const) {
      expect(Math.abs(value.heroTop - before.heroTop), `${label}: topo do hero`).toBeLessThanOrEqual(1);
      expect(Math.abs(value.actionTop - before.actionTop), `${label}: topo da próxima ação`).toBeLessThanOrEqual(1);
      expect(value.heroHeight, `${label}: altura do hero`).toBeCloseTo(before.heroHeight, 0);
    }

    await expect(page.getByText("Jogador · Goleiro")).toBeVisible();
    await expect(page.getByText("Jogador · Linha")).toHaveCount(0);
    expect(await page.evaluate(() => (window as Window & { __linhaSeen?: boolean }).__linhaSeen)).toBe(false);
  });
});
