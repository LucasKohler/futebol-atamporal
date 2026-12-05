import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { adminClient, playerClient, testPassword } from './fixtures';

/**
 * Avisos e push (task 4.2): aviso nascido de ação real, leitura individual e em massa,
 * inscrição push simulada no navegador com API real e isolamento por usuário.
 *
 * Web + API reais sobre o SQLite isolado do runner. Nenhum `page.route` de `/api/*` é usado:
 * as notificações nascem dos endpoints de produto (criação de partida, confirmação do sorteio
 * e comunicado do admin) e a inscrição push é gravada pelo POST real da API. O navegador
 * simula somente a parte que não existe no Chromium headless: permissão e PushSubscription;
 * o endpoint `http://localhost` só é aceito porque o transporte está em `Simulator`.
 */

type Me = {
  id: string;
  playerProfileId: string;
  memberships: Array<{ groupId: string; role: string }>;
};

type Group = { id: string; timeZoneId: string };

type MatchCreated = { id: string; groupId: string; title: string };

type MatchDetail = {
  match: {
    id: string;
    title: string | null;
    status: string;
    confirmedCount: number;
  };
  version: number;
};

type DrawMember = {
  playerProfileId: string;
  displayName: string;
  role: string;
};

type DrawTeam = {
  id: string;
  name: string;
  color: string | null;
  sortOrder: number;
  members: DrawMember[];
};

type Draw = {
  id: string;
  matchId: string;
  status: string;
  blockers: string[];
  teams: DrawTeam[];
};

type NotificationItem = {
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

type PushDevice = {
  id: string;
  deviceLabel: string | null;
  createdAt: string;
  lastSuccessAt: string | null;
  isActive: boolean;
  stale: boolean;
};

type MyNotifications = {
  items: NotificationItem[];
  unreadCount: number;
  nextCursor: string | null;
  push: { mode: string; keyId: string | null };
  devices: PushDevice[];
};

type Campaign = {
  id: string;
  source: string;
  category: string;
  audience: string;
  title: string;
  actionUrl: string;
  createdAt: string;
  recipientCount: number;
  pushDeviceCount: number;
  pushSentCount: number;
  pushFailedCount: number;
};

type CampaignList = { items: Campaign[]; total: number };

type AdminNotificationSummary = {
  membersActive: number;
  membersWithPush: number;
  activeDevices: number;
  sentLast30d: number;
  pushMode: string;
  lastCampaignAt: string | null;
};

type VapidPublicKey = { publicKey: string; keyId: string };

type SubscriptionCreated = { id: string; isActive: boolean; keyId: string };

type PlayerHandle = Awaited<ReturnType<typeof playerClient>>;

type ApiResponseLike = {
  ok(): boolean;
  status(): number;
  text(): Promise<string>;
};

const isActiveMatch = (status: string) => status !== 'Completed' && status !== 'Cancelled';

async function requireOk(response: ApiResponseLike, action: string) {
  if (!response.ok()) throw new Error(`${action}: HTTP ${response.status()} ${await response.text()}`);
}

async function getJson<T>(client: APIRequestContext, path: string): Promise<T> {
  const response = await client.get(path);
  await requireOk(response, path);
  return response.json() as Promise<T>;
}

async function groupOf(client: APIRequestContext): Promise<Group> {
  return getJson<Group>(client, '/api/groups/current');
}

async function meOf(client: APIRequestContext): Promise<Me> {
  return getJson<Me>(client, '/api/auth/me');
}

/** Espera a hidratação da tela de login (mesma proteção das outras jornadas). */
async function login(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Mostrar senha' }).click();
  await expect(page.getByRole('button', { name: 'Ocultar senha' })).toBeVisible();
  await page.locator('#phone').fill(phone);
  await page.locator('#password').fill(testPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

/** Snapshot das partidas que contam para MatchSelection.Upcoming (tudo menos encerrada/cancelada). */
async function activeMatchIds(admin: APIRequestContext, groupId: string): Promise<string[]> {
  const matches = await getJson<Array<{ id: string; status: string }>>(admin, `/api/matches?groupId=${groupId}`);
  return matches.filter((match) => isActiveMatch(match.status)).map((match) => match.id).sort();
}

/** Remove do conjunto ativo só as partidas que nasceram depois do snapshot do teste. */
async function removeMatchesCreatedAfter(admin: APIRequestContext, groupId: string, before: string[]) {
  const known = new Set(before);
  const created = (await getJson<Array<{ id: string; status: string }>>(admin, `/api/matches?groupId=${groupId}`))
    .filter((match) => isActiveMatch(match.status) && !known.has(match.id));
  for (const match of created) {
    const response = await admin.post(`/api/matches/${match.id}/transition`, {
      data: { status: match.status === 'AwaitingClose' ? 'Completed' : 'Cancelled' },
    });
    await requireOk(response, `Remover a partida ${match.id} do conjunto ativo`);
  }
  expect(await activeMatchIds(admin, groupId), 'partidas ativas após a limpeza').toEqual(before);
}

function expectSimulatorTransport(notifications: MyNotifications) {
  expect(notifications.push.mode, 'transporte Web Push').toBe('Simulator');
  expect(notifications.push.keyId, 'chave VAPID do simulador').toBeTruthy();
}

async function notificationsOf(client: APIRequestContext, groupId: string): Promise<MyNotifications> {
  return getJson<MyNotifications>(client, `/api/notifications/me?groupId=${groupId}&limit=50`);
}

async function createOpenMatch(
  admin: APIRequestContext,
  groupId: string,
  title: string,
  playerLimit = 6,
): Promise<MatchCreated> {
  const response = await admin.post('/api/matches', {
    data: {
      groupId,
      title,
      startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      location: 'Arena dos avisos integrados',
      playerLimit,
      openRegistrations: true,
    },
  });
  await requireOk(response, 'Criar partida dos avisos');
  return response.json() as Promise<MatchCreated>;
}

async function joinViaApi(client: APIRequestContext, matchId: string): Promise<MatchDetail> {
  const response = await client.post(`/api/matches/${matchId}/join`);
  await requireOk(response, 'Entrar na lista dos avisos');
  return response.json() as Promise<MatchDetail>;
}

async function broadcast(
  admin: APIRequestContext,
  groupId: string,
  title: string,
  body: string,
  actionUrl = '/partida',
): Promise<Campaign> {
  const response = await admin.post(`/api/groups/${groupId}/admin/notifications/broadcast`, {
    data: { audience: 'AllMembers', title, body, actionUrl },
  });
  await requireOk(response, 'Enviar comunicado real do admin');
  return response.json() as Promise<Campaign>;
}

async function campaignsOf(admin: APIRequestContext, groupId: string): Promise<CampaignList> {
  return getJson<CampaignList>(admin, `/api/groups/${groupId}/admin/notifications/campaigns?page=1&pageSize=20`);
}

async function waitForCampaignPush(
  admin: APIRequestContext,
  groupId: string,
  campaignId: string,
): Promise<Campaign> {
  await expect
    .poll(async () => {
      const list = await campaignsOf(admin, groupId);
      return list.items.find((campaign) => campaign.id === campaignId)?.pushSentCount ?? 0;
    }, { timeout: 60_000, message: 'envio pelo transporte simulado' })
    .toBeGreaterThanOrEqual(1);

  const list = await campaignsOf(admin, groupId);
  const campaign = list.items.find((item) => item.id === campaignId);
  expect(campaign, 'campanha do comunicado no simulador').toBeTruthy();
  return campaign!;
}

/**
 * Simula no navegador apenas permissão e inscrição push. O service worker e o PushManager
 * reais não existem/funcionam no Chromium headless; a inscrição resultante é enviada pela
 * API real do app. A inscrição fica em localStorage para sobreviver à recarga.
 */
async function installFakePushRuntime(page: Page) {
  await page.addInitScript(() => {
    const SUBSCRIPTION_KEY = 'fa.e2e.push.subscription';

    const toBase64Url = (bytes: Uint8Array) => {
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    };

    // 65 bytes (forma não comprimida de uma chave P-256) e 16 bytes de auth: tamanhos aceitos pela API.
    const p256dh = toBase64Url(new Uint8Array(Array.from({ length: 65 }, (_, index) => (index === 0 ? 4 : (index * 7) % 256))));
    const auth = toBase64Url(new Uint8Array(Array.from({ length: 16 }, (_, index) => 200 - index)));

    const makeSubscription = (endpoint: string) => ({
      endpoint,
      expirationTime: null,
      options: { userVisibleOnly: true },
      toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh, auth } }),
      getKey: () => null,
      unsubscribe: async () => {
        try {
          if (localStorage.getItem(SUBSCRIPTION_KEY) === endpoint) localStorage.removeItem(SUBSCRIPTION_KEY);
          return true;
        } catch {
          return false;
        }
      },
    });

    const readSubscription = () => {
      try {
        const endpoint = localStorage.getItem(SUBSCRIPTION_KEY);
        return endpoint ? makeSubscription(endpoint) : null;
      } catch {
        return null;
      }
    };

    const registration = {
      pushManager: {
        getSubscription: async () => readSubscription(),
        subscribe: async () => {
          const endpoint = `http://localhost:4010/push/simulator/${crypto.randomUUID()}`;
          localStorage.setItem(SUBSCRIPTION_KEY, endpoint);
          return makeSubscription(endpoint);
        },
      },
    };

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: async () => registration,
        getRegistration: async () => registration,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
    Object.defineProperty(Notification, 'requestPermission', { configurable: true, value: async () => 'granted' });
  });
}

test.describe('Avisos e push', () => {
  test('INT-NOTIFICATIONS-01 / APP-NAVIGATION-01 / APP-NAVIGATION-07 aviso de sorteio gerado por ação real é lido e persiste', async ({ page }) => {
    test.setTimeout(90_000);
    const admin = await adminClient();
    const players: PlayerHandle[] = [];
    let groupId: string | null = null;
    let activeBefore: string[] = [];
    let snapshotTaken = false;

    try {
      const group = await groupOf(admin);
      groupId = group.id;
      activeBefore = await activeMatchIds(admin, group.id);
      snapshotTaken = true;

      const target = await playerClient('Aviso Sorteio Alvo');
      const fillerOne = await playerClient('Aviso Sorteio Filler Um');
      const fillerTwo = await playerClient('Aviso Sorteio Filler Dois');
      players.push(target, fillerOne, fillerTwo);
      const targetMe = await meOf(target.client);

      const match = await createOpenMatch(admin, group.id, `Aviso de sorteio ${Date.now()}`);
      for (const player of players) await joinViaApi(player.client, match.id);

      // Ação real do admin: sortear e confirmar. A confirmação dispara o aviso DrawPublished
      // para cada jogador escalado, dentro da transação do sorteio.
      const draftResponse = await admin.post(`/api/matches/${match.id}/draw`, { data: { seed: `aviso-${match.id}` } });
      await requireOk(draftResponse, 'Sortear times do aviso');
      const draft = await draftResponse.json() as Draw;
      expect(draft.blockers, 'sorteio sem bloqueios').toEqual([]);

      const confirmResponse = await admin.post(`/api/matches/${match.id}/draw/${draft.id}/confirm`);
      await requireOk(confirmResponse, 'Confirmar sorteio do aviso');
      const draw = await confirmResponse.json() as Draw;
      expect(draw.status).toBe('Confirmed');
      expect(draw.teams).toHaveLength(3);

      const targetTeam = draw.teams.find((team) =>
        team.members.some((member) => member.playerProfileId === targetMe.playerProfileId),
      );
      expect(targetTeam, 'time do jogador no sorteio').toBeTruthy();
      const color = targetTeam!.color ?? targetTeam!.name;

      const before = await notificationsOf(target.client, group.id);
      expectSimulatorTransport(before);
      expect(before.unreadCount, 'lista aberta + times sorteados').toBe(2);

      const matchOpen = before.items.find((item) => item.category === 'MatchOpen' && item.matchId === match.id);
      const drawNotice = before.items.find((item) => item.category === 'DrawPublished' && item.matchId === match.id);
      expect(matchOpen, 'aviso automático de lista aberta').toBeTruthy();
      expect(drawNotice, 'aviso automático de times sorteados').toBeTruthy();
      expect(drawNotice!.title).toContain('Times sorteados');
      expect(drawNotice!.body).toContain(color);
      expect(drawNotice!.actionUrl).toBe('/partida');
      expect(drawNotice!.readAt).toBeNull();
      expect(matchOpen!.readAt).toBeNull();

      await login(page, target.phone);
      await page.goto('/');
      await expect(page.getByRole('link', { name: 'Avisos, 2 não lidos', exact: true })).toBeVisible();

      await page.goto('/avisos');
      await expect(page.getByRole('heading', { name: /AVISOS/ })).toBeVisible();
      await expect(page.getByText('2 NÃO LIDOS', { exact: true })).toBeVisible();
      await expect(page.locator('button[data-unread]')).toHaveCount(2);

      const item = page.getByRole('button').filter({ hasText: 'Times sorteados' }).first();
      await expect(item).toHaveAttribute('data-unread', 'true');

      const readResponse = page.waitForResponse(
        (response) =>
          response.url().includes(`/api/notifications/${drawNotice!.id}/read`) && response.request().method() === 'POST',
      );
      await item.click();
      expect((await readResponse).status()).toBe(204);

      await expect(page).toHaveURL(/\/partida$/);
      await expect(page.getByRole('heading', { name: match.title, exact: true })).toBeVisible();
      // Fora da subpágina, o sino reflete o aviso restante.
      await expect(page.getByRole('link', { name: 'Avisos, 1 não lido', exact: true })).toBeVisible();

      const afterRead = await notificationsOf(target.client, group.id);
      expect(afterRead.unreadCount, 'contador após a leitura individual').toBe(1);
      expect(afterRead.items.find((notice) => notice.id === drawNotice!.id)?.readAt).toBeTruthy();
      expect(afterRead.items.find((notice) => notice.id === matchOpen!.id)?.readAt).toBeNull();

      await page.goto('/avisos');
      await expect(page.getByText('1 NÃO LIDO', { exact: true })).toBeVisible();
      await expect(page.locator('button[data-unread]')).toHaveCount(1);

      await page.reload();
      await expect(page.getByText('1 NÃO LIDO', { exact: true })).toBeVisible();
      await expect(page.locator('button[data-unread]')).toHaveCount(1);
      const afterReload = await notificationsOf(target.client, group.id);
      expect(afterReload.unreadCount, 'contador persistido após recarga').toBe(1);
      expect(afterReload.items.find((notice) => notice.id === drawNotice!.id)?.readAt).toBeTruthy();
    } finally {
      try {
        if (snapshotTaken && groupId) await removeMatchesCreatedAfter(admin, groupId, activeBefore);
      } finally {
        for (const player of players) await player.client.dispose();
        await admin.dispose();
      }
    }
  });

  test('INT-NOTIFICATIONS-02 / APP-NAVIGATION-06 leitura individual e Marcar lidas persistem após recarga', async ({ page }) => {
    const admin = await adminClient();
    const players: PlayerHandle[] = [];
    let groupId: string | null = null;
    let activeBefore: string[] = [];
    let snapshotTaken = false;

    try {
      const group = await groupOf(admin);
      groupId = group.id;
      activeBefore = await activeMatchIds(admin, group.id);
      snapshotTaken = true;

      const reader = await playerClient('Aviso Leitura Persistente');
      players.push(reader);

      // Dois avisos de ações reais e categorias diferentes: abertura da lista e comunicado do admin.
      const match = await createOpenMatch(admin, group.id, `Aviso de leitura ${Date.now()}`);
      const title = `Comunicado de leitura ${Date.now()}`;
      const campaign = await broadcast(admin, group.id, title, 'Comunicado gerado pela ação real do admin.', '/perfil');

      const initial = await notificationsOf(reader.client, group.id);
      expectSimulatorTransport(initial);
      expect(initial.unreadCount, 'dois avisos não lidos').toBe(2);

      const matchOpen = initial.items.find((item) => item.category === 'MatchOpen' && item.matchId === match.id);
      const broadcastNotice = initial.items.find(
        (item) => item.category === 'AdminBroadcast' && item.title === title,
      );
      expect(matchOpen, 'aviso automático de lista aberta').toBeTruthy();
      expect(broadcastNotice, 'comunicado real do admin').toBeTruthy();
      expect(broadcastNotice!.readAt).toBeNull();
      expect(matchOpen!.readAt).toBeNull();

      await login(page, reader.phone);
      await page.goto('/');
      const bellWithTwoUnread = page.getByRole('link', { name: 'Avisos, 2 não lidos', exact: true });
      await expect(bellWithTwoUnread).toBeVisible();
      // Entra pela Central pelo sino do cabeçalho, não por page.goto.
      await bellWithTwoUnread.click();
      await expect(page).toHaveURL('/avisos');
      await expect(page.getByText('2 NÃO LIDOS', { exact: true })).toBeVisible();
      await expect(page.locator('button[data-unread]')).toHaveCount(2);

      const broadcastItem = page.getByRole('button').filter({ hasText: title }).first();
      const readResponse = page.waitForResponse(
        (response) =>
          response.url().includes(`/api/notifications/${broadcastNotice!.id}/read`) && response.request().method() === 'POST',
      );
      await broadcastItem.click();
      expect((await readResponse).status()).toBe(204);
      await expect(page).toHaveURL(/\/perfil$/);

      const afterIndividual = await notificationsOf(reader.client, group.id);
      expect(afterIndividual.unreadCount, 'contador após ler um dos dois').toBe(1);
      expect(afterIndividual.items.find((item) => item.id === broadcastNotice!.id)?.readAt).toBeTruthy();
      expect(afterIndividual.items.find((item) => item.id === matchOpen!.id)?.readAt).toBeNull();

      const bellWithOneUnread = page.getByRole('link', { name: 'Avisos, 1 não lido', exact: true });
      await expect(bellWithOneUnread).toBeVisible();
      await bellWithOneUnread.click();
      await expect(page).toHaveURL('/avisos');
      await expect(page.getByText('1 NÃO LIDO', { exact: true })).toBeVisible();
      await expect(page.locator('button[data-unread]')).toHaveCount(1);

      const readAllResponse = page.waitForResponse(
        (response) => response.url().includes('/api/notifications/read-all') && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Marcar lidas', exact: true }).click();
      const readAll = await readAllResponse;
      expect(readAll.status()).toBe(200);
      expect(await readAll.json()).toEqual({ updated: 1 });

      await expect(page.getByText('Tudo lido', { exact: true })).toBeVisible();
      await expect(page.locator('button[data-unread]')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Marcar lidas', exact: true })).toBeDisabled();
      // A Central é subpágina: o Voltar retorna ao Perfil e o sino (cabeçalho do app) fica zerado.
      await page.getByRole('button', { name: 'Voltar' }).click();
      await expect(page).toHaveURL('/perfil');
      const bell = page.getByRole('link', { name: 'Avisos', exact: true });
      await expect(bell).toBeVisible();
      await expect(bell.locator('span[aria-hidden="true"]')).toHaveCount(0);

      const afterReadAll = await notificationsOf(reader.client, group.id);
      expect(afterReadAll.unreadCount, 'contador zerado na API real').toBe(0);
      expect(afterReadAll.items.every((item) => item.readAt !== null), 'estado de leitura na API').toBe(true);

      await page.goto('/avisos');
      await page.reload();
      await expect(page.getByText('Tudo lido', { exact: true })).toBeVisible();
      await expect(page.locator('button[data-unread]')).toHaveCount(0);
      await expect(page.getByRole('heading', { name: /AVISOS/ })).toBeVisible();
      const afterReload = await notificationsOf(reader.client, group.id);
      expect(afterReload.unreadCount, 'contador persistido após recarga').toBe(0);
      expect(afterReload.items.every((item) => item.readAt !== null)).toBe(true);
      // O comunicado da campanha também permanece na lista, agora lido.
      expect(afterReload.items.some((item) => item.id === broadcastNotice!.id && item.readAt !== null)).toBe(true);
      expect(campaign.recipientCount, 'comunicado entregue aos membros ativos').toBeGreaterThanOrEqual(1);
    } finally {
      try {
        if (snapshotTaken && groupId) await removeMatchesCreatedAfter(admin, groupId, activeBefore);
      } finally {
        for (const player of players) await player.client.dispose();
        await admin.dispose();
      }
    }
  });

  test('INT-NOTIFICATIONS-03 isolamento por usuário: leitura de um não altera o aviso do outro', async ({ page }) => {
    const admin = await adminClient();
    const players: PlayerHandle[] = [];
    let groupId: string | null = null;
    let activeBefore: string[] = [];
    let snapshotTaken = false;

    try {
      const group = await groupOf(admin);
      groupId = group.id;
      activeBefore = await activeMatchIds(admin, group.id);
      snapshotTaken = true;

      const first = await playerClient('Aviso Isolado A');
      const second = await playerClient('Aviso Isolado B');
      players.push(first, second);

      const match = await createOpenMatch(admin, group.id, `Aviso isolamento ${Date.now()}`);

      const firstList = await notificationsOf(first.client, group.id);
      const secondList = await notificationsOf(second.client, group.id);
      expectSimulatorTransport(firstList);
      expectSimulatorTransport(secondList);
      expect(firstList.unreadCount, 'aviso de A').toBe(1);
      expect(secondList.unreadCount, 'aviso de B').toBe(1);

      const firstNotice = firstList.items.find((item) => item.category === 'MatchOpen' && item.matchId === match.id);
      const secondNotice = secondList.items.find((item) => item.category === 'MatchOpen' && item.matchId === match.id);
      expect(firstNotice, 'aviso próprio de A').toBeTruthy();
      expect(secondNotice, 'aviso próprio de B').toBeTruthy();
      expect(firstNotice!.id).not.toBe(secondNotice!.id);
      expect(secondList.items.some((item) => item.id === firstNotice!.id), 'B não recebe a linha de A').toBe(false);
      expect(firstList.items.some((item) => item.id === secondNotice!.id), 'A não recebe a linha de B').toBe(false);

      const readAll = await first.client.post('/api/notifications/read-all', { data: { groupId: group.id } });
      await requireOk(readAll, 'A marca os próprios avisos como lidos');
      expect(await readAll.json()).toEqual({ updated: 1 });

      // B não consegue ler o aviso de A nem com o id em mãos (mesmo grupo, outro usuário).
      const crossRead = await second.client.post(`/api/notifications/${firstNotice!.id}/read`);
      expect(crossRead.status(), 'leitura do aviso alheio').toBe(404);

      const firstAfter = await notificationsOf(first.client, group.id);
      const secondAfter = await notificationsOf(second.client, group.id);
      expect(firstAfter.unreadCount, 'contador de A após read-all').toBe(0);
      expect(firstAfter.items.find((item) => item.id === firstNotice!.id)?.readAt).toBeTruthy();
      expect(secondAfter.unreadCount, 'contador de B intacto').toBe(1);
      expect(secondAfter.items.find((item) => item.id === secondNotice!.id)?.readAt).toBeNull();
      expect(secondAfter.items.every((item) => item.id !== firstNotice!.id)).toBe(true);

      await login(page, second.phone);
      await expect(page.getByRole('link', { name: 'Avisos, 1 não lido', exact: true })).toBeVisible();
      await page.goto('/avisos');
      await expect(page.getByText('1 NÃO LIDO', { exact: true })).toBeVisible();
      await expect(page.locator('button[data-unread]')).toHaveCount(1);
      await expect(page.getByText('Tudo lido', { exact: true })).toHaveCount(0);

      // A mesma tela, agora com a conta de A: o read-all anterior continua valendo só para ela.
      await page.context().clearCookies();
      await login(page, first.phone);
      await expect(page.getByRole('link', { name: 'Avisos', exact: true })).toBeVisible();
      await page.goto('/avisos');
      await expect(page.getByText('Tudo lido', { exact: true })).toBeVisible();
      await expect(page.locator('button[data-unread]')).toHaveCount(0);
    } finally {
      try {
        if (snapshotTaken && groupId) await removeMatchesCreatedAfter(admin, groupId, activeBefore);
      } finally {
        for (const player of players) await player.client.dispose();
        await admin.dispose();
      }
    }
  });

  test('INT-NOTIFICATIONS-04 / PLAYER-PROFILE-UI-02 inscrição push simulada ativa o card e o transporte simulado', async ({ page }) => {
    test.setTimeout(120_000);
    const admin = await adminClient();
    let player: PlayerHandle | null = null;
    let userId: string | null = null;
    let groupId: string | null = null;
    let endpoint: string | null = null;

    try {
      const group = await groupOf(admin);
      groupId = group.id;
      player = await playerClient('Perfil Push Simulado');
      const me = await meOf(player.client);
      userId = me.id;
      expect(me.memberships[0]?.groupId).toBe(group.id);

      await installFakePushRuntime(page);
      await login(page, player.phone);
      await page.goto('/perfil');

      const profileCard = page.getByRole('region', { name: 'Avisos no celular' });
      await expect(profileCard).toBeVisible();
      await expect(profileCard.getByText('Desativado', { exact: true })).toBeVisible();
      const activate = profileCard.getByRole('button', { name: 'Ativar notificações' });
      await expect(activate).toBeVisible();

      const requestPromise = page.waitForRequest(
        (request) => request.url().includes('/api/notifications/subscriptions') && request.method() === 'POST',
      );
      const responsePromise = page.waitForResponse(
        (response) =>
          response.url().includes('/api/notifications/subscriptions') && response.request().method() === 'POST',
      );
      await activate.click();

      const subscribeRequest = await requestPromise;
      const payload = subscribeRequest.postDataJSON() as {
        endpoint: string;
        keys: { p256dh: string; auth: string };
        userAgent?: string;
        deviceLabel?: string;
        expectedUserId: string;
      };
      endpoint = payload.endpoint;
      expect(payload.endpoint.startsWith('http://localhost:4010/push/simulator/'), 'endpoint do simulador').toBe(true);
      expect(payload.keys.p256dh.length, 'chave p256dh não vazia').toBeGreaterThan(20);
      expect(payload.keys.auth.length, 'chave auth não vazia').toBeGreaterThan(10);
      expect(payload.expectedUserId, 'conta da intenção no POST real').toBe(me.id);
      expect(payload.deviceLabel, 'rótulo do aparelho').toBeTruthy();

      const subscribeResponse = await responsePromise;
      expect(subscribeResponse.status()).toBe(200);
      const subscription = await subscribeResponse.json() as SubscriptionCreated;
      expect(subscription.isActive).toBe(true);
      expect(subscription.keyId).toBeTruthy();

      await expect(profileCard.getByText('Ativado', { exact: true })).toBeVisible();
      await expect(profileCard.getByRole('button', { name: 'Desativar neste aparelho' })).toBeVisible();
      await expect(page.getByText('Pronto! Este aparelho vai receber os avisos.', { exact: true })).toBeVisible();

      const vapid = await getJson<VapidPublicKey>(player.client, '/api/notifications/vapid-public-key');
      expect(vapid.publicKey).toBeTruthy();
      expect(vapid.keyId, 'chave VAPID do transporte simulado').toBe(subscription.keyId);

      const afterSubscribe = await notificationsOf(player.client, group.id);
      expectSimulatorTransport(afterSubscribe);
      expect(afterSubscribe.push.keyId).toBe(subscription.keyId);
      const device = afterSubscribe.devices.find((item) => item.id === subscription.id);
      expect(device, 'inscrição persistida na API real').toBeTruthy();
      expect(device!.isActive).toBe(true);
      expect(device!.stale).toBe(false);

      const summary = await getJson<AdminNotificationSummary>(
        admin,
        `/api/groups/${group.id}/admin/notifications/summary`,
      );
      expect(summary.pushMode, 'transporte do resumo do admin').toBe('Simulator');
      expect(summary.membersWithPush).toBeGreaterThanOrEqual(1);
      expect(summary.activeDevices).toBeGreaterThanOrEqual(1);

      await page.reload();
      await expect(page.getByRole('region', { name: 'Avisos no celular' }).getByText('Ativado', { exact: true })).toBeVisible();

      // Ação real do admin: o comunicado nasce pela API e o despachante usa o simulador.
      const title = `Push simulado ${Date.now()}`;
      const campaign = await broadcast(admin, group.id, title, 'Comunicado entregue pelo transporte simulado.', '/perfil');
      const sent = await waitForCampaignPush(admin, group.id, campaign.id);
      expect(sent.category).toBe('AdminBroadcast');
      expect(sent.pushDeviceCount, 'aparelho elegível na campanha').toBeGreaterThanOrEqual(1);
      expect(sent.pushSentCount, 'envio pelo simulador').toBeGreaterThanOrEqual(1);
      expect(sent.pushFailedCount, 'nenhuma falha de envio').toBe(0);

      const notified = await notificationsOf(player.client, group.id);
      expectSimulatorTransport(notified);
      expect(notified.unreadCount, 'comunicado na caixa do jogador').toBe(1);
      expect(notified.items.some((item) => item.category === 'AdminBroadcast' && item.title === title)).toBe(true);

      await page.goto('/avisos');
      await expect(page.getByText('1 NÃO LIDO', { exact: true })).toBeVisible();
      await expect(page.getByRole('button').filter({ hasText: title }).first()).toBeVisible();
      await expect(
        page.getByRole('region', { name: 'Avisos no celular' }).getByText('Ativado', { exact: true }),
      ).toBeVisible();

      // Preferência do aparelho: desligar remove a inscrição real e volta o card para Desativado.
      await page.goto('/perfil');
      const disableCard = page.getByRole('region', { name: 'Avisos no celular' });
      await expect(disableCard.getByText('Ativado', { exact: true })).toBeVisible();
      const deleteResponsePromise = page.waitForResponse(
        (response) =>
          response.url().includes('/api/notifications/subscriptions') && response.request().method() === 'DELETE',
      );
      await disableCard.getByRole('button', { name: 'Desativar neste aparelho' }).click();
      expect((await deleteResponsePromise).status()).toBe(204);
      await expect(disableCard.getByText('Desativado', { exact: true })).toBeVisible();
      await expect(disableCard.getByRole('button', { name: 'Ativar notificações' })).toBeVisible();
      await expect(page.getByText(/Avisos no celular desativados neste aparelho/)).toBeVisible();

      const afterDisable = await notificationsOf(player.client, group.id);
      expect(afterDisable.devices.filter((item) => item.isActive), 'nenhum aparelho ativo após desativar').toHaveLength(0);
    } finally {
      try {
        if (player && userId && groupId) {
          const stored = endpoint ?? await page
            .evaluate(() => {
              try {
                return localStorage.getItem('fa.e2e.push.subscription');
              } catch {
                return null;
              }
            })
            .catch(() => null);
          if (stored) {
            const deletion = await player.client.delete('/api/notifications/subscriptions', {
              data: { endpoint: stored, expectedUserId: userId },
            });
            expect(deletion.status(), 'limpeza da inscrição push').toBe(204);
          }
        }
      } finally {
        await player?.client.dispose();
        await admin.dispose();
      }
    }
  });
});
