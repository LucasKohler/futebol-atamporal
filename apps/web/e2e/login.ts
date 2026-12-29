import { expect, type Page } from '@playwright/test';

/**
 * Abre o login e passa da etapa do celular até o campo de senha aparecer (entrar ou criar a senha).
 * Repete porque um clique antes da hidratação vira submit nativo e perde o campo.
 */
export async function openPasswordStep(page: Page, phone: string) {
  await page.goto('/login');
  const password = page.locator('#password');
  await expect(async () => {
    if (await password.isVisible()) return;
    await page.locator('#phone').fill(phone, { timeout: 2_000 });
    await page.getByRole('button', { name: 'Continuar' }).click({ timeout: 2_000 });
    await expect(password).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
}
