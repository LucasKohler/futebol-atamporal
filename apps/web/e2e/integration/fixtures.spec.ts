import { expect, test } from '@playwright/test';
import { adminClient, adminPhone, createMatch, loginInBrowser, newApiClient, playerClient, testPassword } from './fixtures';

test('INT-FIXTURE-01 dados criados pela API sobrevivem à recarga e a uma nova sessão', async ({ page }) => {
  const admin = await adminClient();
  const player = await playerClient();
  let match: Awaited<ReturnType<typeof createMatch>> | null = null;
  try {
    match = await createMatch(admin, { title: 'Pelada fixture persistente' });
    await loginInBrowser(page, player.phone);
    await expect(page).not.toHaveURL(/\/login$/);
    await page.reload();
    await expect(page).not.toHaveURL(/\/login$/);

    const fresh = await newApiClient();
    try {
      const login = await fresh.post('/api/auth/login', {
        data: { phone: player.phone, password: testPassword },
      });
      expect(login.ok()).toBe(true);
      const me = await fresh.get('/api/auth/me');
      expect(me.ok()).toBe(true);
      expect((await me.json()).phone).toBe(player.phone);

      const adminAgain = await newApiClient();
      const adminLogin = await adminAgain.post('/api/auth/login', {
        data: { phone: adminPhone, password: testPassword },
      });
      expect(adminLogin.ok()).toBe(true);
      const upcoming = await adminAgain.get(`/api/matches/upcoming?groupId=${match.groupId}`);
      expect(upcoming.ok()).toBe(true);
      const body = await upcoming.json();
      expect(body.match.id).toBe(match.id);
      await adminAgain.dispose();
    } finally {
      await fresh.dispose();
    }
  } finally {
    try {
      // Limpeza na origem: só a partida criada por este cenário, com status conferido
      // antes e depois. As demais specs não herdam uma partida ativa da fixture.
      if (match) {
        const detail = await admin.get(`/api/matches/${match.id}`);
        expect(detail.ok(), 'partida da fixture consultada para limpeza').toBe(true);
        const status = (await detail.json()).match.status as string;
        if (status !== 'Cancelled' && status !== 'Completed') {
          expect(status, 'status da partida da fixture antes de cancelar').toBe('RegistrationOpen');
          const cancelled = await admin.post(`/api/matches/${match.id}/transition`, { data: { status: 'Cancelled' } });
          expect(cancelled.ok(), 'cancelar somente a partida criada pela fixture').toBe(true);
          const after = await admin.get(`/api/matches/${match.id}`);
          expect(after.ok()).toBe(true);
          expect((await after.json()).match.status).toBe('Cancelled');
        }
      }
    } finally {
      await player.client.dispose();
      await admin.dispose();
    }
  }
});
