import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * Capturas reais do app para o README da raiz. Roda só com README_SHOTS_DIR definido
 * (as imagens vão para docs/screenshots) e só no projeto mobile-375.
 *
 * A API é simulada em memória com page.route — sem banco, sem dotnet e sem Web Push.
 * Os dados são realistas de propósito: as telas do README não devem mostrar "E2E".
 */
const GROUP = '22222222-2222-2222-2222-222222222222';
const MATCH = '33333333-3333-3333-3333-333333333333';
const ME = 'p-me';

type ReadmePlayer = { id: string; name: string; rating: number; goalkeeper: boolean };

const PLAYERS: ReadmePlayer[] = [
  { id: ME, name: 'Lucas Kohler', rating: 8.5, goalkeeper: false },
  { id: 'p-1', name: 'Rafael Moura', rating: 8.0, goalkeeper: false },
  { id: 'p-2', name: 'Vinícius Prado', rating: 8.2, goalkeeper: false },
  { id: 'p-3', name: 'Caio Bernardes', rating: 7.6, goalkeeper: false },
  { id: 'p-4', name: 'Bruno Tavares', rating: 7.9, goalkeeper: false },
  { id: 'p-5', name: 'Diego Nascimento', rating: 7.4, goalkeeper: false },
  { id: 'p-6', name: 'Felipe Andrade', rating: 8.7, goalkeeper: false },
  { id: 'p-7', name: 'Gustavo Lima', rating: 7.2, goalkeeper: false },
  { id: 'p-8', name: 'Henrique Salles', rating: 6.9, goalkeeper: false },
  { id: 'p-9', name: 'Igor Martins', rating: 7.8, goalkeeper: false },
  { id: 'p-10', name: 'João Pedro Alves', rating: 9.0, goalkeeper: false },
  { id: 'p-11', name: 'Marcelo Pires', rating: 6.5, goalkeeper: false },
  { id: 'p-12', name: 'André Duarte', rating: 8.4, goalkeeper: true },
  { id: 'p-13', name: 'Pedro Henrique', rating: 7.5, goalkeeper: true },
  { id: 'p-14', name: 'Sérgio Batista', rating: 7.8, goalkeeper: true },
];

const WAITLIST = [
  { id: 'p-15', name: 'Rodrigo Campos' },
  { id: 'p-16', name: 'Fábio Nunes' },
];

type NotificationMock = {
  id: string;
  groupId: string;
  category: string;
  title: string;
  body: string;
  actionUrl: string;
  matchId: string | null;
  createdAt: string;
  readAt: string | null;
};

type FeeMock = {
  matchFeeId: string;
  matchId: string;
  matchTitle: string;
  startsAt: string;
  location: string;
  amount: number;
  status: string;
  paymentSource: string;
  paidAt: string | null;
  activePix: null;
  dueAt: string;
};

type PaymentMock = {
  id: string;
  monthlyMembershipId: string;
  playerName: string;
  billingPeriodId: string;
  periodLabel: string;
  amount: number;
  status: string;
  paidAt: string | null;
  notes: string | null;
};

type DrawMemberMock = {
  playerProfileId: string;
  displayName: string;
  role: 'Goalkeeper' | 'Line';
  skillRating: number | null;
  goalkeeperRating: number | null;
};

type DrawTeamMock = {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
  lineCount: number;
  lineSum: number | null;
  lineAverage: number | null;
  goalkeeperName: string | null;
  goalkeeperRating: number | null;
  members: DrawMemberMock[];
  totalSkill: number | null;
};

type DrawMock = {
  id: string;
  matchId: string;
  seed: string;
  status: string;
  teamCount: number;
  algorithmVersion: string;
  isLegacy: boolean;
  createdAt: string;
  confirmedAt: string;
  strengthDelta: number | null;
  lineAverageSpread: number | null;
  lineSumSpread: number | null;
  lineCountSpread: number;
  totalCountSpread: number;
  goalkeepersAssigned: number;
  goalkeeperSpread: number | null;
  warnings: string[];
  blockers: string[];
  rosterChanged: boolean;
  rosterChanges: string[];
  canConfirm: boolean;
  isLocked: boolean;
  teams: DrawTeamMock[];
};

function createState() {
  const now = Date.now();
  const confirmed = PLAYERS.map((player, i) => ({
    registrationId: `r-${i}`,
    playerProfileId: player.id,
    displayName: player.name,
    status: 'Confirmed',
    priorityClass: i < 10 ? 'Monthly' : 'Casual',
    skillRating: null,
  }));
  return {
    authenticated: false,
    user: {
      id: 'u-me',
      phone: '11987654321',
      registeredName: 'Lucas Kohler',
      nickname: 'Lucas 7',
      displayName: 'Lucas 7',
      playerProfileId: ME,
      memberships: [{ groupId: GROUP, groupName: 'Pelada de Quinta', groupSlug: 'pelada-de-quinta', role: 'Player', status: 'Active' }],
    },
    group: { id: GROUP, name: 'Pelada de Quinta', slug: 'pelada-de-quinta', timeZoneId: 'America/Sao_Paulo', role: 'Player' },
    match: {
      match: {
        id: MATCH,
        groupId: GROUP,
        title: 'Pelada de Quinta',
        startsAt: '2026-12-10T23:00:00Z',
        location: 'Arena Pombal',
        playerLimit: 15,
        status: 'RegistrationOpen',
        notes: null,
        confirmedCount: 15,
        waitlistCount: 2,
        spotsRemaining: 0,
      },
      myStatus: null as string | null,
      myWaitlistPosition: null as number | null,
      confirmed,
      waitlist: WAITLIST.map((player, i) => ({
        registrationId: `rw-${i}`,
        playerProfileId: player.id,
        displayName: player.name,
        status: 'Waitlisted',
        priorityClass: 'Casual',
        waitlistPosition: i + 1,
        skillRating: null,
      })) as Record<string, unknown>[],
      version: 1,
      groupTimeZoneId: 'America/Sao_Paulo',
      registrationWindows: {
        isConfigured: false,
        monthlyOpensAt: null,
        casualOpensAt: null,
        serverNowUtc: new Date().toISOString(),
        myEligibility: 'Casual',
        isAdminEarlyBypass: false,
        canJoinNow: true,
        myOpensAt: null,
        reasonCode: null,
      },
      leaveFineAmount: null as number | null,
    },
    upcomingGone: false,
    fees: [] as FeeMock[],
    pixApproved: false,
    draw: null as DrawMock | null,
    notifications: {
      unreadCount: 2,
      items: [
        {
          id: 'n1',
          groupId: GROUP,
          category: 'MatchOpen',
          title: 'Lista de quinta aberta',
          body: 'As inscrições para a Pelada de Quinta já estão abertas. Garanta sua vaga.',
          actionUrl: '/partida',
          matchId: MATCH,
          createdAt: new Date(now - 2 * 60 * 60_000).toISOString(),
          readAt: null as string | null,
        },
        {
          id: 'n2',
          groupId: GROUP,
          category: 'WaitlistPromoted',
          title: 'Vaga liberada na pelada',
          body: 'Você saiu da fila e está confirmado na Pelada de Quinta.',
          actionUrl: '/partida',
          matchId: MATCH,
          createdAt: new Date(now - 26 * 60 * 60_000).toISOString(),
          readAt: null as string | null,
        },
        {
          id: 'n3',
          groupId: GROUP,
          category: 'DrawPublished',
          title: 'Times do sorteio publicados',
          body: 'Laranja, Preto e Verde estão definidos. Veja o seu time.',
          actionUrl: '/partida',
          matchId: MATCH,
          createdAt: new Date(now - 2 * 24 * 60 * 60_000).toISOString(),
          readAt: new Date(now - 47 * 60 * 60_000).toISOString() as string | null,
        },
        {
          id: 'n4',
          groupId: GROUP,
          category: 'MatchCompleted',
          title: 'Pelada de quinta encerrada',
          body: 'A súmula foi fechada. Confira sua nota e a diária.',
          actionUrl: '/pagamentos',
          matchId: 'match-anterior',
          createdAt: new Date(now - 6 * 24 * 60 * 60_000).toISOString(),
          readAt: new Date(now - 6 * 24 * 60 * 60_000).toISOString() as string | null,
        },
      ] as NotificationMock[],
      nextCursor: null as string | null,
      push: { mode: 'Simulator', keyId: 'readme-key' },
      devices: [] as Record<string, unknown>[],
    },
  };
}
type State = ReturnType<typeof createState>;

const season = {
  year: 2026,
  month: 12,
  timeZoneId: 'America/Sao_Paulo',
  monthScorers: [
    { playerProfileId: 'p-10', displayName: 'João Pedro Alves', goals: 6, position: 1, isLeader: true },
    { playerProfileId: 'p-6', displayName: 'Felipe Andrade', goals: 5, position: 2, isLeader: false },
    { playerProfileId: ME, displayName: 'Lucas Kohler', goals: 3, position: 3, isLeader: false },
    { playerProfileId: 'p-1', displayName: 'Rafael Moura', goals: 2, position: 4, isLeader: false },
  ],
  yearScorers: [
    { playerProfileId: 'p-10', displayName: 'João Pedro Alves', goals: 18, position: 1, isLeader: true },
    { playerProfileId: 'p-6', displayName: 'Felipe Andrade', goals: 14, position: 2, isLeader: false },
    { playerProfileId: ME, displayName: 'Lucas Kohler', goals: 9, position: 3, isLeader: false },
  ],
  colors: [
    { color: 'Laranja', roundsWon: 2, wins: 4, draws: 1, losses: 1, goalsFor: 9, goalsAgainst: 5 },
    { color: 'Preto', roundsWon: 1, wins: 3, draws: 1, losses: 2, goalsFor: 7, goalsAgainst: 6 },
    { color: 'Verde', roundsWon: 0, wins: 1, draws: 0, losses: 4, goalsFor: 4, goalsAgainst: 9 },
  ],
  players: [
    { playerProfileId: 'p-10', displayName: 'João Pedro Alves', roundsPlayed: 3, roundsWon: 2, gamesWon: 4, goals: 6, ownGoals: 0, bestPlayer: 2, bestGoalkeeper: 0 },
    { playerProfileId: 'p-6', displayName: 'Felipe Andrade', roundsPlayed: 3, roundsWon: 1, gamesWon: 3, goals: 5, ownGoals: 0, bestPlayer: 1, bestGoalkeeper: 0 },
    { playerProfileId: ME, displayName: 'Lucas Kohler', roundsPlayed: 3, roundsWon: 1, gamesWon: 2, goals: 3, ownGoals: 0, bestPlayer: 0, bestGoalkeeper: 0 },
    { playerProfileId: 'p-1', displayName: 'Rafael Moura', roundsPlayed: 3, roundsWon: 1, gamesWon: 2, goals: 2, ownGoals: 0, bestPlayer: 0, bestGoalkeeper: 0 },
    { playerProfileId: 'p-2', displayName: 'Vinícius Prado', roundsPlayed: 3, roundsWon: 0, gamesWon: 1, goals: 1, ownGoals: 0, bestPlayer: 0, bestGoalkeeper: 0 },
    { playerProfileId: 'p-12', displayName: 'André Duarte', roundsPlayed: 3, roundsWon: 2, gamesWon: 4, goals: 0, ownGoals: 0, bestPlayer: 0, bestGoalkeeper: 3 },
  ],
  rounds: [
    { matchId: 'old-1', title: 'Pelada de Quinta', localDate: '2026-12-03', isLegacy: false, winnerColors: ['Laranja'], games: [] },
    { matchId: 'old-2', title: 'Pelada de Quinta', localDate: '2026-11-26', isLegacy: false, winnerColors: ['Preto'], games: [] },
    { matchId: 'old-3', title: 'Pelada de Quinta', localDate: '2026-11-19', isLegacy: false, winnerColors: ['Laranja'], games: [] },
  ],
};

const history = {
  playerProfileId: ME,
  displayName: 'Lucas Kohler',
  skillRating: null as number | null,
  history: [
    { matchId: 'old-1', title: 'Pelada de Quinta', startsAt: '2026-12-03T23:00:00Z', location: 'Arena Pombal', status: 'Participated', rating: 8.4, playedGoalkeeper: false },
    { matchId: 'old-2', title: 'Pelada de Quinta', startsAt: '2026-11-26T23:00:00Z', location: 'Arena Pombal', status: 'Participated', rating: 7.8, playedGoalkeeper: false },
    { matchId: 'old-3', title: 'Pelada de Quinta', startsAt: '2026-11-19T23:00:00Z', location: 'Arena Pombal', status: 'Participated', rating: 8.1, playedGoalkeeper: true, penaltySaves: 2 },
  ],
};

function gateway() {
  return {
    isConfigured: true,
    isSimulated: true,
    mode: 'Simulator',
    webhookSecretConfigured: true,
    defaultMonthlyFee: 150,
    defaultMatchDayFee: 25,
    pixExpirationMinutes: 60,
    webhookPath: '',
  };
}

function chargedFee(overdue: boolean, startsAt: string, dueAt: string, title: string, id: string): FeeMock {
  return {
    matchFeeId: id,
    matchId: `match-${id}`,
    matchTitle: title,
    startsAt,
    location: 'Arena Pombal',
    amount: 25,
    status: overdue ? 'Overdue' : 'Pending',
    paymentSource: 'None',
    paidAt: null,
    activePix: null,
    dueAt,
  };
}

function buildDraw(): DrawMock {
  const team = (id: string, color: string, sortOrder: number, indexes: number[]): DrawTeamMock => {
    const goalkeeperIndex = indexes.find((i) => PLAYERS[i].goalkeeper);
    const goalkeeper = goalkeeperIndex === undefined ? null : PLAYERS[goalkeeperIndex];
    const line = indexes.filter((i) => !PLAYERS[i].goalkeeper).map((i) => PLAYERS[i]);
    const lineSum = line.reduce((sum, player) => sum + player.rating, 0);
    return {
      id,
      name: `Time ${color}`,
      color,
      sortOrder,
      lineCount: line.length,
      lineSum,
      lineAverage: line.length ? lineSum / line.length : null,
      goalkeeperName: goalkeeper?.name ?? null,
      goalkeeperRating: goalkeeper?.rating ?? null,
      members: indexes.map((i) => ({
        playerProfileId: PLAYERS[i].id,
        displayName: PLAYERS[i].name,
        role: PLAYERS[i].goalkeeper ? 'Goalkeeper' : 'Line',
        skillRating: PLAYERS[i].goalkeeper ? null : PLAYERS[i].rating,
        goalkeeperRating: PLAYERS[i].goalkeeper ? PLAYERS[i].rating : null,
      })),
      totalSkill: indexes.reduce((sum, i) => sum + PLAYERS[i].rating, 0),
    };
  };
  return {
    id: 'draw-readme',
    matchId: MATCH,
    seed: 'atemporal-2026-12',
    status: 'Confirmed',
    teamCount: 3,
    algorithmVersion: 'snake-3c-v1',
    isLegacy: false,
    createdAt: new Date(Date.now() - 3 * 60 * 60_000).toISOString(),
    confirmedAt: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
    strengthDelta: 0.48,
    lineAverageSpread: 0.48,
    lineSumSpread: 1.9,
    lineCountSpread: 0,
    totalCountSpread: 0,
    goalkeepersAssigned: 3,
    goalkeeperSpread: 0.9,
    warnings: [],
    blockers: [],
    rosterChanged: false,
    rosterChanges: [],
    canConfirm: true,
    isLocked: false,
    teams: [
      team('t-orange', 'Laranja', 1, [0, 10, 5, 8, 12]),
      team('t-black', 'Preto', 2, [6, 3, 7, 11, 13]),
      team('t-green', 'Verde', 3, [2, 1, 4, 9, 14]),
    ],
  };
}

function groupPlayers() {
  return PLAYERS.map((player, i) => ({
    playerProfileId: player.id,
    registeredName: player.name,
    nickname: null,
    displayName: player.name,
    phone: `1199999${String(1000 + i)}`,
    isMonthlyMember: i < 10,
    lineRating: player.rating,
    canPlayGoalkeeper: player.goalkeeper,
    goalkeeperRating: player.goalkeeper ? player.rating : null,
  }));
}

function monthPayments(): PaymentMock[] {
  return PLAYERS.slice(0, 12).map((player, i) => ({
    id: `pay-${i}`,
    monthlyMembershipId: `membership-${i}`,
    playerName: player.name,
    billingPeriodId: 'period-2026-12',
    periodLabel: '2026-12',
    amount: 150,
    status: i < 8 ? 'Paid' : i === 10 ? 'Overdue' : 'Pending',
    paidAt: i < 8 ? '2026-12-02T15:10:00Z' : null,
    notes: null,
  }));
}

async function mockApi(page: Page, s: State) {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

    if (path === '/api/auth/me') return s.authenticated ? json(s.user) : json({ message: 'Não autenticado' }, 401);
    if (path === '/api/auth/login' && method === 'POST') {
      s.authenticated = true;
      return json(s.user);
    }
    if (path === '/api/groups/current') return json(s.group);
    if (path === '/api/matches/upcoming') return s.upcomingGone ? json({}, 404) : json(s.match);
    if (path === `/api/matches/${MATCH}/draw`) return s.draw ? json(s.draw) : json({ message: 'Sem sorteio' }, 404);
    if (path === `/api/matches/${MATCH}` && method === 'GET') return json(s.match);
    if (path === `/api/matches/${MATCH}/join` && method === 'POST') {
      s.match.myStatus = 'Waitlisted';
      s.match.myWaitlistPosition = 3;
      s.match.match.waitlistCount += 1;
      s.match.version += 1;
      s.match.waitlist.push({ registrationId: 'r-me', playerProfileId: ME, displayName: 'Lucas Kohler', status: 'Waitlisted', priorityClass: 'Casual', waitlistPosition: 3, skillRating: null });
      return json(s.match);
    }
    if (path === `/api/groups/${GROUP}/my-payments`)
      return json({ gateway: gateway(), isMonthlyMember: false, currentPeriod: { year: 2026, month: 12, label: '2026-12' }, memberships: [], matchDays: s.fees, fines: [] });
    if (path === `/api/groups/${GROUP}/season`) return json(season);
    if (path === `/api/groups/${GROUP}/players`) return json(groupPlayers());
    if (path === `/api/groups/${GROUP}/memberships/payments`) return json(monthPayments());
    if (path === `/api/groups/${GROUP}/payments/pix`)
      return json({
        gateway: gateway(),
        kpis: {
          pendingCount: 4,
          approvedCount: 24,
          expiredCount: 1,
          cancelledCount: 0,
          activeCount: 2,
          paidByPixCount: 20,
          paidManualCount: 4,
          exemptCount: 1,
          receivedPix: 2750,
          receivedManual: 600,
          pendingAmount: 600,
        },
        charges: [],
      });
    if (path === `/api/players/${ME}/history`) return json(history);
    if (path === '/api/notifications/vapid-public-key') return json({ publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8', keyId: 'readme-key' });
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
