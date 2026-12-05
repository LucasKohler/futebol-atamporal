import { request, type APIRequestContext, type Page } from '@playwright/test';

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
  await page.goto('/login');
  await page.locator('#phone').fill(phone);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}
