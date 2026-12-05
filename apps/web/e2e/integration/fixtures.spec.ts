import { expect, test } from '@playwright/test';
import { adminClient, adminPhone, createMatch, loginInBrowser, newApiClient, playerClient, testPassword } from './fixtures';

test('INT-FIXTURE-01 dados criados pela API sobrevivem à recarga e a uma nova sessão', async ({ page }) => {
  const admin = await adminClient();
  const player = await playerClient();
  const match = await createMatch(admin, { title: 'Pelada fixture persistente' });
  try {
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
    await player.client.dispose();
    await admin.dispose();
  }
});
