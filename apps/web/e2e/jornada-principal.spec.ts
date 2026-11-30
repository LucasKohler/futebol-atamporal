import { expect, test } from '@playwright/test';

/**
 * Seed isolado em memória para execução E2E determinística sem banco real
 * nem provedor Web Push externo.
 */
function createIsolatedSeed() {
  const groupId = '22222222-2222-2222-2222-222222222222';
  const matchId = '33333333-3333-3333-3333-333333333333';
  const userId = '11111111-1111-1111-1111-111111111111';

  const user = {
    id: userId,
    name: 'Jogador E2E',
    nickname: 'E2E',
    phone: '5511999990000',
    memberships: [
      {
        groupId,
        groupName: 'Pelada E2E',
        role: 'Player',
        status: 'Active',
        isMonthly: false,
      },
    ],
  };

  const group = {
    id: groupId,
    name: 'Pelada E2E',
    timeZoneId: 'America/Sao_Paulo',
    playerLimit: 14,
  };

  const confirmed = Array.from({ length: 14 }, (_, i) => ({
    userId: `user-${i + 1}`,
    name: `Jogador ${i + 1}`,
    nickname: null,
    position: i + 1,
    isMonthly: i < 10,
    isGoalkeeper: i < 2,
    status: 'Confirmed',
  }));

  const waitlist = [
    {
      userId: 'user-wait-1',
      name: 'Espera 1',
      nickname: null,
      position: 1,
      isMonthly: false,
      isGoalkeeper: false,
      status: 'Waitlisted',
    },
  ];

  const matchDetail = {
    match: {
      id: matchId,
      groupId,
      title: 'Pelada de Sábado (Seed E2E)',
      startsAt: '2026-12-05T18:00:00Z',
      status: 'RegistrationOpen',
      playerLimit: 14,
      confirmedCount: 14,
      waitlistCount: 1,
    },
    confirmed,
    waitlist,
    myStatus: null as string | null,
    myWaitlistPosition: null as number | null,
    version: 1,
    groupTimeZoneId: 'America/Sao_Paulo',
  };

  return {
    authenticated: false,
    user,
    group,
    matchDetail,
    notifications: {
      unreadCount: 1,
      items: [
        {
          id: 'notif-promo-1',
          category: 'WaitlistPromoted',
          title: 'Vaga liberada na pelada',
          body: 'Você foi promovido da fila de espera.',
          actionUrl: '/partida',
          createdAt: '2026-11-28T10:00:00Z',
          readAt: null as string | null,
        },
      ],
      nextCursor: null,
      push: {
        enabled: false,
        keyId: 'e2e-key-1',
        publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8',
      },
    },
  };
}

test.describe('Jornada E2E Futebol Atemporal (APIs e push simulados)', () => {
  test('autentica via formulário, entra na fila de /partida e valida aviso de promoção no sino', async ({ page }) => {
    const seed = createIsolatedSeed();

    await page.route('**/api/**', async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      const method = route.request().method();

      if (path === '/api/auth/me') {
        if (!seed.authenticated) {
          return route.fulfill({
            status: 401,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Não autenticado' }),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(seed.user),
        });
      }

      if (path === '/api/auth/login' && method === 'POST') {
        seed.authenticated = true;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(seed.user),
        });
      }

      if (path === '/api/groups/current') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(seed.group),
        });
      }

      if (path === '/api/matches/upcoming') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(seed.matchDetail),
        });
      }

      if (path === `/api/matches/${seed.matchDetail.match.id}/join` && method === 'POST') {
        seed.matchDetail.myStatus = 'Waitlisted';
        seed.matchDetail.myWaitlistPosition = 2;
        seed.matchDetail.match.waitlistCount += 1;
        seed.matchDetail.version += 1;
        seed.matchDetail.waitlist.push({
          userId: seed.user.id,
          name: seed.user.name,
          nickname: null,
          position: 2,
          isMonthly: false,
          isGoalkeeper: false,
          status: 'Waitlisted',
        });
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(seed.matchDetail),
        });
      }

      if (path === '/api/notifications/me' && method === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(seed.notifications),
        });
      }

      if (path === '/api/notifications/subscriptions' && method === 'POST') {
        return route.fulfill({ status: 204, body: '' });
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({}),
      });
    });

    // 1. Autenticar via submit do formulário de login
    await page.goto('/login');
    await page.locator('#phone').fill('11999990000');
    await page.locator('#password').fill('SenhaTeste123!');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).not.toHaveURL(/\/login$/);

    // 2. Ir para /partida com vagas cheias e entrar na fila
    await page.goto('/partida');
    await expect(page.getByText('Pelada de Sábado (Seed E2E)')).toBeVisible();

    const joinButton = page.getByRole('button', { name: /entrar na fila|entrar na lista/i });
    await expect(joinButton).toBeVisible();
    await joinButton.click();

    await expect(page.getByText(/fila de espera|na fila/i).first()).toBeVisible();

    // 3. Clicar no sininho, abrir inbox mocked (não é Web Push real) e validar aviso de promoção
    const bellButton = page.getByRole('button', { name: 'Avisos: 1 não lido' });
    await expect(bellButton).toBeVisible();
    await bellButton.click();

    await expect(page.getByText('Vaga liberada na pelada')).toBeVisible();
    await expect(page.getByText('Você foi promovido da fila de espera.')).toBeVisible();
  });
});
