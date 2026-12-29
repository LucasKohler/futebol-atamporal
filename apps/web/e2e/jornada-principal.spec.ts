import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openPasswordStep } from './login';

/**
 * Jornada semanal em 6 etapas (references/stitch-export-2026-12/jornada_do_usu_rio_futebol_atemporal.md):
 * acesso → lista e fila → dia de jogo → fechamento → pagamento → pós-jogo.
 * API simulada em memória (page.route): sem banco nem Web Push reais. Roda em 375 px e com menos movimento.
 */
const GROUP = '22222222-2222-2222-2222-222222222222';
const MATCH = '33333333-3333-3333-3333-333333333333';
const ME = 'p-me';

function createState() {
  const confirmed = Array.from({ length: 14 }, (_, i) => ({
    registrationId: `r${i}`,
    playerProfileId: `p${i}`,
    displayName: `Jogador ${i + 1}`,
    status: 'Confirmed',
    priorityClass: i < 10 ? 'Monthly' : 'Casual',
    skillRating: null,
  }));
  return {
    authenticated: false,
    user: {
      id: 'u-me',
      phone: '11999990000',
      registeredName: 'Lucas 7',
      nickname: null,
      displayName: 'Lucas 7',
      playerProfileId: ME,
      memberships: [{ groupId: GROUP, groupName: 'Pelada E2E', groupSlug: 'pelada', role: 'Player', status: 'Active' }],
    },
    group: { id: GROUP, name: 'Pelada E2E', slug: 'pelada', timeZoneId: 'America/Sao_Paulo', role: 'Player' },
    match: {
      match: {
        id: MATCH,
        groupId: GROUP,
        title: 'Pelada de quinta (E2E)',
        startsAt: '2026-12-10T23:00:00Z',
        location: 'Arena Pombal',
        playerLimit: 14,
        status: 'RegistrationOpen',
        notes: null,
        confirmedCount: 14,
        waitlistCount: 1,
        spotsRemaining: 0,
      },
      myStatus: null as string | null,
      myWaitlistPosition: null as number | null,
      confirmed,
      waitlist: [{ registrationId: 'rw', playerProfileId: 'pw', displayName: 'Espera 1', status: 'Waitlisted', priorityClass: 'Casual', waitlistPosition: 1, skillRating: null }] as Record<string, unknown>[],
      version: 1,
      groupTimeZoneId: 'America/Sao_Paulo',
      registrationWindows: { isConfigured: false, monthlyOpensAt: null, casualOpensAt: null, serverNowUtc: new Date().toISOString(), myEligibility: 'Casual', isAdminEarlyBypass: false, canJoinNow: true, myOpensAt: null, reasonCode: null },
      leaveFineAmount: null,
    },
    upcomingGone: false,
    fees: [] as Record<string, unknown>[],
    pixApproved: false,
    notifications: {
      unreadCount: 1,
      items: [
        { id: 'n1', groupId: GROUP, category: 'WaitlistPromoted', title: 'Vaga liberada na pelada', body: 'Você foi promovido da fila de espera.', actionUrl: '/partida', matchId: MATCH, createdAt: new Date(Date.now() - 4 * 60_000).toISOString(), readAt: null as string | null },
      ],
      nextCursor: null,
      push: { mode: 'Simulator', keyId: 'e2e-key', publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8' },
      devices: [],
    },
  };
}
type State = ReturnType<typeof createState>;

const season = {
  year: 2026,
  month: 12,
  timeZoneId: 'America/Sao_Paulo',
  monthScorers: [
    { playerProfileId: 'pa', displayName: 'Administrador', goals: 3, position: 1, isLeader: true },
    { playerProfileId: 'pf', displayName: 'Fábio', goals: 3, position: 1, isLeader: true },
    { playerProfileId: ME, displayName: 'Lucas 7', goals: 1, position: 3, isLeader: false },
  ],
  yearScorers: [{ playerProfileId: 'pa', displayName: 'Administrador', goals: 4, position: 1, isLeader: true }],
  colors: [{ color: 'Laranja', roundsWon: 1, wins: 3, draws: 0, losses: 1, goalsFor: 5, goalsAgainst: 2 }],
  players: [{ playerProfileId: ME, displayName: 'Lucas 7', roundsPlayed: 3, roundsWon: 1, gamesWon: 2, goals: 1, ownGoals: 0, bestPlayer: 0, bestGoalkeeper: 0 }],
  rounds: [{ matchId: 'old', title: 'Pelada', localDate: '2026-12-03', isLegacy: false, winnerColors: ['Laranja'], games: [] }],
};

const charge = (approved: boolean) => ({
  id: 'pix-1',
  amount: 25,
  description: 'Diária Pelada E2E - 10/12/2026',
  status: approved ? 'Approved' : 'Pending',
  obligationStatus: approved ? 'Paid' : 'Pending',
  expiresAt: new Date(Date.now() + 59 * 60_000).toISOString(),
  qrCode: '00020126580014br.gov.bcb.pix0136e2e',
  qrCodeBase64: null,
  isSimulated: true,
  approvedAt: approved ? new Date().toISOString() : null,
  mpPaymentId: 'MP-1',
  reused: false,
});

async function mockApi(page: Page, s: State) {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

    if (path === '/api/auth/me') return s.authenticated ? json(s.user) : json({ message: 'Não autenticado' }, 401);
    if (path === '/api/auth/phone' && method === 'POST') return json({ status: 'password' });
    if (path === '/api/auth/login' && method === 'POST') {
      s.authenticated = true;
      return json(s.user);
    }
    if (path === '/api/groups/current') return json(s.group);
    if (path === '/api/matches/upcoming') return s.upcomingGone ? json({}, 404) : json(s.match);
    if (path === `/api/matches/${MATCH}` && method === 'GET') return json(s.match);
    if (path === `/api/matches/${MATCH}/join` && method === 'POST') {
      s.match.myStatus = 'Waitlisted';
      s.match.myWaitlistPosition = 2;
      s.match.match.waitlistCount += 1;
      s.match.version += 1;
      s.match.waitlist.push({ registrationId: 'rme', playerProfileId: ME, displayName: 'Lucas 7', status: 'Waitlisted', priorityClass: 'Casual', waitlistPosition: 2, skillRating: null });
      return json(s.match);
    }
    if (path === `/api/groups/${GROUP}/my-payments`)
      return json({ gateway: { isConfigured: true, isSimulated: true, mode: 'Simulator', webhookSecretConfigured: true, defaultMonthlyFee: 150, defaultMatchDayFee: 25, pixExpirationMinutes: 60, webhookPath: '' }, isMonthlyMember: false, currentPeriod: { year: 2026, month: 12, label: '2026-12' }, memberships: [], matchDays: s.fees, fines: [] });
    if (path === `/api/groups/${GROUP}/season`) return json(season);
    if (path === `/api/players/${ME}/history`) return json({ playerProfileId: ME, displayName: 'Lucas 7', skillRating: null, history: [] });
    if (path === `/api/payments/diarias/${MATCH}/pix` && method === 'POST') return json(charge(false));
    if (path === '/api/payments/pix/pix-1/verify' && method === 'POST') {
      s.pixApproved = true;
      s.fees = s.fees.map((f) => ({ ...f, status: 'Paid', paymentSource: 'Pix', paidAt: new Date().toISOString() }));
      return json({ charge: charge(true), obligationStatus: 'Paid', wasUpdated: true, message: 'Pagamento confirmado!' });
    }
    if (path === '/api/payments/pix/pix-1') return json(charge(s.pixApproved));
    if (path === '/api/notifications/me') return json(s.notifications);
    if (path === '/api/notifications/read-all' && method === 'POST') {
      s.notifications.unreadCount = 0;
      s.notifications.items = s.notifications.items.map((n) => ({ ...n, readAt: new Date().toISOString() }));
      return route.fulfill({ status: 204, body: '' });
    }
    if (path.startsWith('/api/notifications/')) return route.fulfill({ status: 204, body: '' });
    return json({});
  });
}

test.describe('Jornada semanal em 6 etapas (API simulada)', () => {
  test('acesso → lista e fila → dia de jogo → fechamento → pagamento → pós-jogo', async ({ page }) => {
    const s = createState();
    await mockApi(page, s);

    // 1 · Acesso: celular e depois a senha.
    await openPasswordStep(page, '11999990000');
    await page.locator('#password').fill('SenhaTeste123!');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).not.toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Lucas 7' })).toBeVisible();

    // 2 · Lista e fila: lista cheia, entra na fila em 1 toque.
    await expect(page.getByText('14/14 vagas')).toBeVisible();
    await expect(page.getByText('1 na fila')).toBeVisible();
    await page.getByRole('button', { name: 'Entrar na fila' }).click();
    await expect(page.getByText(/Na fila · posição #2/)).toBeVisible();
    await page.getByRole('link', { name: 'Ver lista e fila' }).click();
    await expect(page).toHaveURL(/\/partida$/);
    await expect(page.getByText('Pelada de quinta (E2E)').first()).toBeVisible();

    // 3 · Dia de jogo: ao vivo, sem botão de pagar (diária só após o jogo).
    s.match.match.status = 'InProgress';
    s.match.myStatus = 'Confirmed';
    await page.goto('/');
    await expect(page.getByText('Dia de jogo · ao vivo')).toBeVisible();
    await expect(page.getByText('A diária desta rodada abre após o fechamento.')).toBeVisible();
    await expect(page.getByText(/Pagar R\$/)).toHaveCount(0);

    // 4 · Fechamento: o admin concluiu o dia e a diária foi lançada.
    s.upcomingGone = true;
    s.fees = [{ matchFeeId: 'f1', matchId: MATCH, matchTitle: 'Pelada de quinta (E2E)', startsAt: s.match.match.startsAt, location: 'Arena Pombal', amount: 25, status: 'Pending', paymentSource: 'None', paidAt: null, activePix: null, dueAt: '2026-12-11T02:59:59Z' }];
    await page.goto('/');
    await expect(page.getByText('Pelada encerrada')).toBeVisible();

    // 5 · Pagamento: folha do Pix, verificação e confirmação.
    await page.getByRole('link', { name: /Pagar R\$\s25,00 com Pix/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Pagar com Pix' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText(/Expira em/)).toBeVisible();
    await sheet.getByRole('button', { name: /Já paguei \/ Verificar agora/ }).click();
    await expect(sheet.getByText('Pagamento confirmado')).toBeVisible();
    await sheet.getByRole('button', { name: 'Voltar para Meus Pagamentos' }).click();
    await expect(page.getByText('Diária paga')).toBeVisible();

    // 6 · Pós-jogo: rankings em abas e central de avisos.
    await page.goto('/rankings');
    await expect(page.getByText(/dividem a liderança · 3 gols/)).toBeVisible();
    await page.getByRole('tab', { name: 'Prêmios' }).click();
    await expect(page).toHaveURL(/aba=premios/);
    await page.getByRole('link', { name: 'Avisos, 1 não lido' }).click();
    await expect(page).toHaveURL(/\/avisos$/);
    await expect(page.getByText('Vaga liberada na pelada')).toBeVisible();
    await page.getByRole('button', { name: 'Marcar lidas' }).click();
    await expect(page.getByText('Tudo lido')).toBeVisible();
  });

  test('sem rolagem horizontal em 320 px nas telas do jogador', async ({ page }) => {
    const s = createState();
    s.authenticated = true;
    await mockApi(page, s);
    await page.setViewportSize({ width: 320, height: 720 });
    for (const path of ['/login', '/', '/partida', '/rankings', '/perfil', '/pagamentos', '/avisos']) {
      if (path === '/login') s.authenticated = false;
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `rolagem horizontal em ${path}`).toBeLessThanOrEqual(0);
      s.authenticated = true;
    }
  });

  /**
   * 15.3: capturas lado a lado (app × referência do Stitch) em 375 px. Só roda com CAPTURE_DIR definido;
   * as imagens vão para o PR, não para o repositório.
   */
  test('capturas das telas do jogador e das referências', async ({ page }, info) => {
    const dir = process.env.CAPTURE_DIR;
    test.skip(!dir || info.project.name !== 'mobile-375', 'defina CAPTURE_DIR para gerar as capturas');
    mkdirSync(dir!, { recursive: true });
    const s = createState();
    s.authenticated = true;
    await mockApi(page, s);
    const ref = (name: string) => pathToFileURL(resolve(__dirname, '../../../references/stitch-export-2026-12', name, 'code.html')).href;
    const pairs: [string, string, () => void][] = [
      ['01-login', '01_login_refinada', () => (s.authenticated = false)],
      ['03-home', '03_p1_home_inscri_o_aberta_refinada', () => (s.authenticated = true)],
      ['04s-partida', '04s_partida_do_jogador_refinada', () => undefined],
      ['05-rankings', '05_rankings_artilharia_refinada', () => undefined],
      ['06-perfil', '06_perfil_refinada', () => undefined],
      ['07-pagamentos', '07_pagamentos_do_jogador_refinada', () => undefined],
      ['20-avisos', '20_central_de_avisos_refinada', () => undefined],
    ];
    const routes: Record<string, string> = { '01-login': '/login', '03-home': '/', '04s-partida': '/partida', '05-rankings': '/rankings', '06-perfil': '/perfil', '07-pagamentos': '/pagamentos', '20-avisos': '/avisos' };
    for (const [name, refDir, setup] of pairs) {
      setup();
      await page.goto(routes[name]);
      await page.waitForLoadState('networkidle');
      await page.screenshot({ path: join(dir!, `${name}-app.png`), fullPage: true });
      await page.goto(ref(refDir));
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await page.screenshot({ path: join(dir!, `${name}-stitch.png`), fullPage: true });
    }
  });
});
