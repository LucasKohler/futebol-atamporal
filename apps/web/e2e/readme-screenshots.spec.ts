import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { buildDraw, chargedFee, createState, mockApi } from './fixtures/mock-api';

/**
 * Capturas reais do app para o README da raiz. Roda só com README_SHOTS_DIR definido
 * (as imagens vão para docs/screenshots) e só no projeto mobile-375.
 *
 * A API é simulada em memória por `fixtures/mock-api` — sem banco, sem dotnet e sem Web Push.
 * Os dados são realistas de propósito: as telas do README não devem mostrar "E2E".
 * O estado vem de `createState()` e pode ser ajustado em cada passo (papel, status, sorteio, diárias).
 */
test.describe('Capturas para o README (API simulada)', () => {
  test('telas do jogador e do admin em 375 px', async ({ page }, info) => {
    const dir = process.env.README_SHOTS_DIR;
    test.skip(!dir || info.project.name !== 'mobile-375', 'defina README_SHOTS_DIR para gerar as capturas do README');
    test.setTimeout(240_000);
    page.setDefaultTimeout(30_000);
    mkdirSync(dir!, { recursive: true });

    const s = createState();
    await mockApi(page, s);
    // O Chromium headless sempre reporta a permissão de notificações como "denied"; aqui só simulamos
    // a permissão concedida para o card do push aparecer no estado normal (desligado) no README.
    await page.addInitScript(() => {
      Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
    });
    const shot = async (name: string) => {
      // O selo "N" do next dev não faz parte do produto: esconde o portal do DevTools.
      await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }).catch(() => undefined);
      await page.waitForTimeout(700); // Deixa a cascata/fade de entrada terminar.
      await page.screenshot({ path: join(dir!, `${name}.png`) });
    };

    // 1 · Login deslogado.
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
    await shot('login');

    // 2 · Home com lista cheia e o jogador fora dela.
    s.authenticated = true;
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Lucas 7' })).toBeVisible();
    await expect(page.getByText('Pelada de Quinta').first()).toBeVisible();
    await shot('home');

    // 3 · Lista e fila.
    await page.goto('/partida');
    await expect(page.getByRole('heading', { name: /PRÓXIMA PELADA/ })).toBeVisible();
    await expect(page.getByText('João Pedro Alves').first()).toBeVisible();
    await shot('partida');

    // 4 · Rankings.
    await page.goto('/rankings');
    await expect(page.getByRole('heading', { name: 'RANKINGS', exact: true })).toBeVisible();
    await expect(page.getByText('ARTILHEIRO DE', { exact: false }).first()).toBeVisible();
    await shot('rankings');

    // 5 · Perfil.
    await page.goto('/perfil');
    await expect(page.getByRole('heading', { level: 1, name: 'Lucas 7' })).toBeVisible();
    await expect(page.getByText('Gols e prêmios')).toBeVisible();
    await shot('perfil');

    // 6 · Pagamentos com uma diária atrasada e uma pendente.
    s.fees = [
      chargedFee(true, '2026-12-03T23:00:00Z', '2026-12-04T02:59:59Z', 'Pelada de Quinta', 'fee-1'),
      chargedFee(false, '2026-11-26T23:00:00Z', '2026-11-27T02:59:59Z', 'Pelada de Quinta', 'fee-2'),
    ];
    await page.goto('/pagamentos');
    await expect(page.getByRole('heading', { name: /MEUS PAGAMENTOS/ })).toBeVisible();
    await expect(page.getByText('Diárias', { exact: true })).toBeVisible();
    await shot('pagamentos');

    // 7 · Central de avisos.
    await page.goto('/avisos');
    await expect(page.getByRole('heading', { name: 'AVISOS', exact: true })).toBeVisible();
    await expect(page.getByText('2 não lidos')).toBeVisible();
    await shot('avisos');

    // 8 · Admin: a mesma rodada vista pela central (times sorteados e confirmados).
    s.user.memberships[0].role = 'Admin';
    s.group.role = 'Admin';
    s.match.match.status = 'Drawn';
    s.match.myStatus = 'Confirmed';
    s.draw = buildDraw();
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: /CENTRAL DO ADMIN/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pelada de Quinta' })).toBeVisible();
    await shot('admin');

    // 9 · Sorteio 3 cores com equilíbrio e os três times.
    await page.goto('/admin/sorteio');
    await expect(page.getByRole('heading', { name: /SORTEIO 3 CORES/ })).toBeVisible();
    await expect(page.getByRole('article', { name: 'Time Laranja' })).toBeVisible();
    await shot('sorteio');
  });
});
