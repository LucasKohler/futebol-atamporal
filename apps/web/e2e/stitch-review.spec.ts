import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { buildDraw, createState, mockApi, type MockOptions, type MockState } from "./fixtures/mock-api";

/**
 * Capturas de revisão visual contra o Stitch (change fidelidade-stitch-telas, tarefa 1.2).
 *
 * Uso (o diretório de destino é obrigatório; sem ele o spec é pulado; caminhos relativos são
 * resolvidos a partir de apps/web, que é o cwd dos scripts npm):
 *
 *   # 1. suba o app (ou aponte para um next dev já rodando)
 *   npm --prefix apps/web run dev -- --port 3100
 *
 *   # 2. gere as capturas do app em apps/web/stitch-review/*.png
 *   #    PowerShell:
 *   $env:STITCH_REVIEW_DIR='stitch-review'
 *   $env:E2E_BASE_URL='http://127.0.0.1:3100'
 *   npm --prefix apps/web run test:e2e -- stitch-review --project=mobile-375
 *   #    bash:
 *   STITCH_REVIEW_DIR=stitch-review E2E_BASE_URL=http://127.0.0.1:3100 \
 *     npm --prefix apps/web run test:e2e -- stitch-review --project=mobile-375
 *
 *   # 3. monte os pares lado a lado (Stitch à esquerda, app à direita)
 *   npm --prefix apps/web run stitch:pairs -- stitch-review
 *
 * Regras:
 * - Só roda com STITCH_REVIEW_DIR definido e só no projeto `mobile-375`; nos demais projetos é pulado.
 * - Há um teste por pasta de `references/stitch-export-2026-12/` (31 telas), gravado como
 *   `<STITCH_REVIEW_DIR>/<nome-da-pasta>.png` em página inteira, com a API simulada em memória
 *   (`fixtures/mock-api`) — sem dotnet, banco ou Web Push.
 * - A tela precisa carregar sem "Application error"; se a página quebrar, o teste falha e a captura
 *   não é gravada.
 */

const REVIEW_DIR = process.env.STITCH_REVIEW_DIR;

type Screen = {
  /** Pasta da tela em references/stitch-export-2026-12 (também é o nome do PNG). */
  folder: string;
  /** Rota do app. */
  route: string;
  /** Estado da simulação em memória. */
  state?: MockOptions;
  /** Ajustes extras antes de instalar a simulação (papel de admin, sorteio publicado etc.). */
  setup?: (state: MockState) => void;
  /** Ajustes no navegador antes de carregar a rota (ex.: simular a permissão de push). */
  init?: (page: Page) => Promise<void>;
  /** Texto que prova que a tela base carregou. */
  ready: string | RegExp;
  /** Interação necessária para chegar ao estado da tela (aba, folha Pix). */
  open?: (page: Page) => Promise<void>;
  /** Texto que prova que o estado final apareceu (depois de `open`). */
  settled?: string | RegExp;
};

/** A pessoa da simulação vira admin ativo do grupo (mesmo formato das respostas reais). */
function asAdmin(s: MockState) {
  s.user.memberships[0].role = "Admin";
  s.group.role = "Admin";
}

/** Sorteio publicado e confirmado: a tela do sorteio mostra os três times. */
function withPublishedDraw(s: MockState) {
  s.match.match.status = "Drawn";
  s.draw = buildDraw();
}

const SCREENS: Screen[] = [
  // ---------- Jogador: acesso ----------
  { folder: "01_login_refinada", route: "/login", state: { authenticated: false }, ready: "Entrar" },
  { folder: "02_cadastro_refinada", route: "/cadastro", state: { authenticated: false }, ready: "Criar conta" },

  // ---------- Home do jogador (03-P1..P4) ----------
  {
    folder: "03_p1_home_inscri_o_aberta_refinada",
    route: "/",
    state: { authenticated: true, stage: "registration-open" },
    // A referência P1 mostra o jogador já confirmado na lista cheia.
    setup: (s) => {
      s.match.myStatus = "Confirmed";
    },
    ready: "Inscrições abertas",
  },
  {
    folder: "03_p2_home_dia_de_jogo_refinada",
    route: "/",
    state: { authenticated: true, stage: "match-day", live: "in-progress" },
    ready: "Dia de jogo · ao vivo",
  },
  {
    folder: "03_p3_home_rodada_fechada_refinada",
    route: "/",
    state: { authenticated: true, stage: "round-closed" },
    // Rodada concluída sem próxima lista aberta, como na referência P3.
    setup: (s) => {
      s.upcomingGone = true;
    },
    ready: "Pelada encerrada",
  },
  {
    folder: "03_p4_home_di_ria_atrasada_refinada",
    route: "/",
    state: { authenticated: true, stage: "overdue" },
    // Referência P4: próxima lista com vaga livre e sem fila.
    setup: (s) => {
      s.match.match.confirmedCount = 11;
      s.match.match.spotsRemaining = 4;
      s.match.match.waitlistCount = 0;
    },
    ready: "Diária em atraso",
  },

  // ---------- Partida (admin e jogador) ----------
  {
    folder: "04a_partida_admin_refinada",
    route: "/partida",
    state: { authenticated: true, stage: "registration-open" },
    setup: asAdmin,
    ready: "GERENCIAR LISTA",
  },
  {
    folder: "04s_partida_do_jogador_refinada",
    route: "/partida",
    state: { authenticated: true, stage: "match-day", live: "in-progress" },
    ready: "PRÓXIMA PELADA",
  },

  // ---------- Rankings (05, 05b, 21..23) ----------
  {
    folder: "05_rankings_artilharia_refinada",
    route: "/rankings?aba=artilharia",
    state: { authenticated: true, rankingPosition: 3 },
    ready: "ARTILHEIRO DE",
  },
  {
    folder: "05b_rankings_artilharia_2_colocado",
    route: "/rankings?aba=artilharia",
    state: { authenticated: true, rankingPosition: 2 },
    ready: "ARTILHEIRO DE",
  },
  {
    folder: "21_rankings_cores_refinada",
    route: "/rankings?aba=cores",
    state: { authenticated: true },
    ready: "CORES EM",
  },
  {
    folder: "22_rankings_pr_mios_refinada",
    route: "/rankings?aba=premios",
    state: { authenticated: true },
    ready: "CRAQUES DE",
  },
  {
    folder: "23_rankings_hist_rico_refinada",
    route: "/rankings?aba=historico",
    state: { authenticated: true },
    ready: /GERAL · HISTÓRICO/,
  },

  // ---------- Perfil e pagamentos ----------
  {
    folder: "06_perfil_refinada",
    route: "/perfil",
    state: { authenticated: true },
    // Chromium headless informa a permissão como "denied"; com "granted" e sem inscrição o card
    // fica no estado "Desativado"/"Ativar notificações" da referência.
    init: async (page) => {
      await page.addInitScript(() => {
        Object.defineProperty(Notification, "permission", { configurable: true, get: () => "granted" });
      });
    },
    ready: "Gols e prêmios",
  },
  {
    folder: "07_pagamentos_do_jogador_refinada",
    route: "/pagamentos",
    state: { authenticated: true, stage: "round-closed" },
    ready: "MEUS PAGAMENTOS",
  },
  {
    folder: "07d_pix_em_folha_refinada",
    route: "/pagamentos",
    state: { authenticated: true, stage: "round-closed" },
    ready: "MEUS PAGAMENTOS",
    open: async (page) => {
      await page.getByRole("button", { name: /Pagar R\$ 25,00 com Pix/ }).first().click();
    },
    settled: "Pagar com Pix",
  },

  // ---------- Admin: central e gestão ----------
  {
    folder: "08_central_do_admin_refinada",
    route: "/admin",
    state: { authenticated: true, stage: "registration-open" },
    setup: asAdmin,
    ready: "CENTRAL DO ADMIN",
  },
  {
    folder: "09_elenco_e_notas_refinada",
    route: "/admin/elenco",
    state: { authenticated: true },
    setup: asAdmin,
    ready: "ELENCO & NOTAS",
  },
  {
    folder: "10_mensalidades_admin_refinada",
    route: "/admin/mensalistas",
    state: { authenticated: true, stage: "round-closed" },
    setup: asAdmin,
    ready: "MENSALIDADES & PIX",
  },
  {
    folder: "11_di_rias_da_rodada_refinada",
    route: "/admin/mensalistas",
    state: { authenticated: true, stage: "round-closed" },
    setup: asAdmin,
    ready: "MENSALIDADES & PIX",
    open: async (page) => {
      await page.getByRole("tab", { name: "Diárias" }).click();
    },
    settled: "Pagas via Pix",
  },
  {
    folder: "12_transa_es_pix_refinada",
    route: "/admin/mensalistas",
    state: { authenticated: true, stage: "round-closed" },
    setup: asAdmin,
    ready: "MENSALIDADES & PIX",
    open: async (page) => {
      await page.getByRole("tab", { name: "Transações Pix" }).click();
    },
    settled: "Valores do grupo",
  },
  {
    folder: "14_notifica_es_admin_refinada",
    route: "/admin/notificacoes",
    state: { authenticated: true },
    setup: asAdmin,
    ready: "NOTIFICAÇÕES",
  },
  {
    folder: "15_sorteio_3_cores_refinada",
    route: "/admin/sorteio",
    state: { authenticated: true, stage: "registration-open" },
    setup: (state) => {
      asAdmin(state);
      withPublishedDraw(state);
    },
    ready: "SORTEIO 3 CORES",
  },

  // ---------- Súmula do dia (16b, 17, 18b) ----------
  {
    folder: "16b_s_mula_ao_vivo_refinada",
    route: "/admin/registro",
    state: { authenticated: true, live: "in-progress" },
    setup: asAdmin,
    ready: "Ao vivo",
  },
  {
    folder: "17_checagem_do_dia_refinada",
    route: "/admin/registro",
    state: { authenticated: true, live: "check" },
    setup: asAdmin,
    ready: "Ao vivo",
    open: async (page) => {
      await page.getByRole("tab", { name: /Checagem/ }).click();
    },
    settled: "CHECAGEM DO DIA",
  },
  {
    folder: "18b_fim_e_melhores_refinada",
    route: "/admin/registro",
    state: { authenticated: true, live: "closed" },
    setup: asAdmin,
    ready: /Checagem/,
    open: async (page) => {
      await page.getByRole("tab", { name: "Fim & melhores" }).click();
    },
    settled: "FECHAR RODADA",
  },

  // ---------- Avisos e subpáginas do admin ----------
  {
    folder: "20_central_de_avisos_refinada",
    route: "/avisos",
    state: { authenticated: true },
    // Chromium headless informa a permissão como "denied"; com "granted" e sem inscrição o card
    // fica no estado "Desativado" do Stitch, com o botão primário "Ativar notificações".
    init: async (page) => {
      await page.addInitScript(() => {
        Object.defineProperty(Notification, "permission", { configurable: true, get: () => "granted" });
      });
    },
    ready: "AVISOS",
  },
  {
    folder: "24_config_inicial_admin_refinada",
    route: "/configuracao-inicial",
    state: { authenticated: false },
    ready: "CONFIGURAÇÃO INICIAL DO ADMIN",
  },
  {
    folder: "24b_esqueci_a_senha_refinada",
    route: "/configuracao-inicial?aba=recuperar",
    state: { authenticated: false },
    ready: "RECUPERAR ACESSO DO ADMIN",
  },
  {
    folder: "nova_configurar_aberturas_da_lista",
    route: "/admin/aberturas",
    state: { authenticated: true },
    setup: asAdmin,
    ready: "ABERTURAS DA LISTA",
  },
  {
    folder: "nova_reordenar_fila_e_ajustes",
    route: "/admin/fila",
    state: { authenticated: true },
    setup: asAdmin,
    ready: "REORDENAR FILA",
  },
];

/** Esconde o selo do next dev (não faz parte do produto) e espera fontes/animações assentarem. */
async function settle(page: Page) {
  await page
    .addStyleTag({
      content: `
        nextjs-portal { display: none !important; }
        /* Na captura fullPage a barra inferior fixa sairia no meio da imagem: no documento inteiro
           (viewport = página) ela fica no fim, logo depois do conteúdo. Só para a captura. */
        nav[aria-label="Principal"] { position: static !important; }
        /* Mesmo motivo para o CTA fixo das subpáginas (Aberturas): na captura ele fica no fim. */
        [data-sticky-save] { position: static !important; }
      `,
    })
    .catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
}

/** A tela não pode mostrar erro de aplicação (nem o boundary do Next, nem o overlay do dev). */
async function expectNoApplicationError(page: Page) {
  await expect(page.getByText(/Application error/i)).toHaveCount(0);
  const body = await page.evaluate(() => document.body.innerText);
  expect(body, 'a tela capturada não pode mostrar "Application error"').not.toMatch(/Application error/i);
}

test.describe("Capturas das telas do Stitch (API simulada)", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!REVIEW_DIR, "defina STITCH_REVIEW_DIR para gerar as capturas do Stitch");
    test.skip(info.project.name !== "mobile-375", "as capturas do Stitch rodam só no projeto mobile-375");
  });

  for (const screen of SCREENS) {
    test(`${screen.folder} · ${screen.route}`, async ({ page }) => {
      test.setTimeout(180_000);
      page.setDefaultTimeout(30_000);
      const dir = REVIEW_DIR!;
      mkdirSync(dir, { recursive: true });

      const state = createState({ authenticated: true, ...screen.state });
      screen.setup?.(state);
      await screen.init?.(page);
      await mockApi(page, state);

      await page.goto(screen.route, { waitUntil: "domcontentloaded" });
      await expect(page.getByText(screen.ready).first()).toBeVisible();

      if (screen.open) {
        await screen.open(page);
        if (screen.settled) await expect(page.getByText(screen.settled).first()).toBeVisible();
      }

      await settle(page);
      await expectNoApplicationError(page);
      await page.screenshot({
        path: join(dir, `${screen.folder}.png`),
        fullPage: true,
        animations: "disabled",
      });
    });
  }
});
