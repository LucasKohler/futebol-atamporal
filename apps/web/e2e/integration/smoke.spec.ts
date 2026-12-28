import { expect, test } from '@playwright/test';

test('INT-SMOKE-01 web encaminha saúde para a API real', async ({ page, request }) => {
  const health = await request.get('/health/ready');
  expect(health.ok()).toBe(true);
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeVisible();
});

test('INT-SMOKE-02 sessão anônima recebe 401 da API real', async ({ request }) => {
  const response = await request.get('/api/auth/me');
  expect(response.status()).toBe(401);
});
