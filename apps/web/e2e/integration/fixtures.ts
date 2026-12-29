import { expect, request, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { openPasswordStep } from '../login';

const baseURL = process.env.E2E_BASE_URL;
if (!baseURL) throw new Error('Use npm run test:integration.');

export const adminPhone = '11999999999';
export const testPassword = 'Senha1234';
const testSetupCode = 'codigo-de-configuracao-teste-2026';
let nextPhone = 0;

export async function newApiClient(): Promise<APIRequestContext> {
  return request.newContext({ baseURL });
}

async function requireOk<T>(response: Awaited<ReturnType<APIRequestContext['post']>>, action: string): Promise<T> {
  if (!response.ok()) throw new Error(`${action}: HTTP ${response.status()} ${await response.text()}`);
  return response.json() as Promise<T>;
}

export async function adminClient(): Promise<APIRequestContext> {
  const client = await newApiClient();
  const setup = await client.post('/api/auth/admin-setup', {
    data: { setupCode: testSetupCode, phone: adminPhone, password: testPassword },
  });
  if (!setup.ok() && setup.status() !== 409) {
    throw new Error(`Configuração do admin: HTTP ${setup.status()} ${await setup.text()}`);
  }
  await requireOk(await client.post('/api/auth/login', {
    data: { phone: adminPhone, password: testPassword },
  }), 'Login do admin');
  return client;
}

export async function playerClient(name = 'Jogador Teste') {
  const client = await newApiClient();
  const workerIndex = Number(process.env.TEST_WORKER_INDEX ?? 0);
  const phone = String(11980000000 + workerIndex * 10_000 + ++nextPhone);
  await requireOk(await client.post('/api/auth/register', {
    data: { phone, displayName: name, password: testPassword },
  }), 'Cadastro do jogador');
  return { client, phone, name };
}

export async function createMatch(admin: APIRequestContext, options: { title?: string; playerLimit?: number } = {}) {
  const me = await requireOk<{ memberships: Array<{ groupId: string }> }>(await admin.get('/api/auth/me'), 'Consultar admin');
  const groupId: string = me.memberships[0].groupId;
  const title = options.title ?? `Pelada integrada ${Date.now()}`;
  const match = await requireOk<{ id: string }>(await admin.post('/api/matches', {
    data: {
      groupId,
      title,
      startsAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      location: 'Arena Teste',
      playerLimit: options.playerLimit ?? 14,
      openRegistrations: true,
    },
  }), 'Criar partida');
  return { id: match.id as string, groupId, title };
}

export async function loginInBrowser(page: Page, phone: string, password = testPassword) {
  await openPasswordStep(page, phone);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

/** Abre a folha do CustomSelect (role=combobox) e devolve o listbox. */
export async function openSelect(page: Page, trigger: Locator): Promise<Locator> {
  await trigger.click();
  const listbox = page.getByRole('listbox');
  await expect(listbox).toBeVisible();
  return listbox;
}

/** Fecha a folha sem escolher nada. */
export async function closeSelect(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

export const selectOptionById = (listbox: Locator, value: string) => listbox.locator(`[role="option"][data-option-id="${value}"]`);

/** Escolhe pelo valor da opção, como o `selectOption(value)` do select nativo. */
export async function chooseByValue(page: Page, trigger: Locator, value: string) {
  const listbox = await openSelect(page, trigger);
  await selectOptionById(listbox, value).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

/** Escolhe pelo texto visível e confere que o campo passou a mostrá-lo. */
export async function chooseByLabel(page: Page, trigger: Locator, label: string) {
  const listbox = await openSelect(page, trigger);
  await listbox.getByRole('option').filter({ has: page.getByText(label, { exact: true }) }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(trigger).toContainText(label);
}

/** Valor da opção marcada: abre a folha, lê e fecha. */
export async function selectedValue(page: Page, trigger: Locator): Promise<string> {
  const listbox = await openSelect(page, trigger);
  const selected = listbox.locator('[role="option"][aria-selected="true"]');
  await expect(selected).toHaveCount(1);
  const value = await selected.getAttribute('data-option-id');
  await closeSelect(page);
  return value ?? '';
}
