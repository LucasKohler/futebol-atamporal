import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createState, MOCK_NOW, mockApi, type MockState } from "./fixtures/mock-api";

/**
 * Capturas das telas no estado de carregamento (change ux-fluidez-pos-deploy, tarefa 3.3).
 *
 * Uso (o diretório é obrigatório; sem ele o spec é pulado; caminhos relativos partem de apps/web):
 *
 *   npm --prefix apps/web run dev -- --port 3100
 *   $env:SKELETON_CAPTURE_DIR='skeleton-captures'
 *   $env:E2E_BASE_URL='http://127.0.0.1:3100'
 *   npm --prefix apps/web run test:e2e -- skeleton-capture --project=mobile-375
 *
 * Só a sessão (`/auth/me`, grupo e sino) responde na hora; as demais APIs ficam pendentes por 15 s,
 * então a captura pega exatamente o primeiro frame com skeleton. O teste confirma a sessão
 * (avatar e sino) antes de fotografar o fallback de conteúdo; a sessão fria da Home tem captura
 * própria. Nenhuma tela pode mostrar "Carregando…" (o skeleton é `role="status"` com aria-busy e
 * blocos `.fa-skeleton`).
 */

const CAPTURE_DIR = process.env.SKELETON_CAPTURE_DIR;
const FIXED_NOW = new Date(MOCK_NOW);

/** Rotas que precisam responder para a moldura e a sessão pintarem; o resto fica pendente. */
const SHELL_ROUTES = new Set([
  "/api/auth/me",
  "/api/groups/current",
  "/api/health",
  "/api/notifications/me",
  "/api/notifications/vapid-public-key",
]);

function asAdmin(state: MockState) {
  state.user.memberships[0].role = "Admin";
  state.group.role = "Admin";
}

type LoadingScreen = {
  /** Nome do PNG (sem extensão). */
  name: string;
  route: string;
  setup?: (state: MockState) => void;
  /** Skeleton que prova que a tela está no estado de carregamento pós-sessão. */
  skeleton: string | RegExp;
  /** Subpágina esconde o cabeçalho padrão: a sessão é confirmada pelo avatar do perfil. */
  subpage?: boolean;
};

const SCREENS: LoadingScreen[] = [
  { name: "home", route: "/", skeleton: "Carregando a próxima ação" },
  { name: "partida", route: "/partida", skeleton: "Carregando a partida" },
  { name: "perfil", route: "/perfil", skeleton: /Carregando (histórico|a temporada)/ },
  { name: "rankings", route: "/rankings?aba=artilharia", skeleton: "Carregando os rankings" },
  { name: "admin-central", route: "/admin", setup: asAdmin, skeleton: "Carregando a rodada" },
  { name: "admin-elenco", route: "/admin/elenco", setup: asAdmin, skeleton: "Carregando elenco" },
  { name: "admin-fila", route: "/admin/fila", setup: asAdmin, skeleton: "Carregando a fila", subpage: true },
  { name: "admin-aberturas", route: "/admin/aberturas", setup: asAdmin, skeleton: "Carregando a configuração", subpage: true },
  { name: "admin-mensalistas", route: "/admin/mensalistas", setup: asAdmin, skeleton: "Carregando mensalidades" },
  { name: "admin-notificacoes", route: "/admin/notificacoes", setup: asAdmin, skeleton: "Carregando notificações" },
  { name: "admin-registro", route: "/admin/registro", setup: asAdmin, skeleton: "Carregando dias de pelada" },
  { name: "admin-sorteio", route: "/admin/sorteio", setup: asAdmin, skeleton: "Carregando sorteio" },
];

/**
 * Espera a sessão autenticada antes de fotografar o fallback de conteúdo. O avatar só existe
 * depois de `/auth/me`; nas rotas padrão o sino também prova que o grupo já chegou. Sem isso, o
 * `.first()` do status poderia fotografar o skeleton da sessão fria (Home/Perfil).
 */
async function confirmSession(page: Page, screen: LoadingScreen) {
  await expect(page.locator('[aria-label^="Perfil de"]')).toBeAttached();
  if (!screen.subpage) await expect(page.getByRole("link", { name: /Avisos/ })).toBeVisible();
}

/** Mantém as APIs de conteúdo pendentes para a captura (a sessão e o sino respondem). */
async function holdContentApis(page: Page) {
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (SHELL_ROUTES.has(path)) return route.fallback();
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    return route.fallback();
  });
}

/** Remove o portal do Next e congela barras fixas para a captura de página inteira. */
async function freezeFullPageChrome(page: Page) {
  await page
    .addStyleTag({
      content: `
        nextjs-portal { display: none !important; }
        /* fullPage: a barra fixa sairia no meio da imagem */
        nav[aria-label="Principal"] { position: static !important; }
        [data-sticky-save] { position: static !important; }
      `,
    })
    .catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
}

test.describe("Telas carregando (skeleton em 375 px)", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!CAPTURE_DIR, "defina SKELETON_CAPTURE_DIR para gerar as capturas de carregamento");
    test.skip(info.project.name !== "mobile-375", "as capturas rodam só no projeto mobile-375");
  });

  for (const screen of SCREENS) {
    test(`${screen.name} · ${screen.route}`, async ({ page }) => {
      test.setTimeout(120_000);
      const dir = CAPTURE_DIR!;
      mkdirSync(dir, { recursive: true });

      const state = createState({ authenticated: true });
      screen.setup?.(state);
      await mockApi(page, state);
      await holdContentApis(page);
      await page.clock.setFixedTime(FIXED_NOW);

      await page.goto(screen.route, { waitUntil: "domcontentloaded" });
      await confirmSession(page, screen);
      const status = page.getByRole("status", { name: screen.skeleton }).first();
      await expect(status).toBeVisible();
      // Nenhum texto de carregamento legado pode aparecer na captura.
      expect(await page.getByText("Carregando…").count()).toBe(0);
      await freezeFullPageChrome(page);

      await page.screenshot({ path: join(dir, `${screen.name}.png`), fullPage: true, animations: "disabled" });
    });
  }

  // Fallback inicial da Home (sessão ainda fria): útil para comparar com o skeleton de conteúdo.
  test("home-sessao-fria · /", async ({ page }) => {
    test.setTimeout(120_000);
    const dir = CAPTURE_DIR!;
    mkdirSync(dir, { recursive: true });

    const state = createState({ authenticated: true });
    await mockApi(page, state);
    // Só o /auth/me segura a sessão; o restante da Home nem chega a buscar conteúdo.
    await page.route("**/api/auth/me", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 15_000));
      return route.fallback();
    });
    await page.clock.setFixedTime(FIXED_NOW);

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("status", { name: "Carregando a home" })).toBeVisible();
    expect(await page.getByText("Carregando…").count()).toBe(0);
    await freezeFullPageChrome(page);

    await page.screenshot({ path: join(dir, "home-sessao-fria.png"), fullPage: true, animations: "disabled" });
  });
});
