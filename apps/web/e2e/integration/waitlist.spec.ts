import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { adminClient, adminPhone, chooseByLabel, playerClient, testPassword } from './fixtures';

/**
 * Fila e promoção (task 2.4): entrada e posição, promoção automática e manual, reordenação pela
 * tela do admin, conflito de versão e disputa pela vaga. Web e API reais sobre SQLite isolado;
 * as fixtures preparam apenas jogadores, vínculo de mensalista e partidas. As ações que produzem
 * o resultado testado (entrar, sair, reordenar, promover) passam pela web ou pela API real.
 */

type Me = {
  playerProfileId: string;
  memberships: Array<{ groupId: string; role: string }>;
};

type Group = { id: string; timeZoneId: string };

type RegistrationPlayer = {
  registrationId: string;
  playerProfileId: string;
  displayName: string;
  status: string;
  priorityClass: string;
  waitlistPosition: number | null;
};

type MatchDetail = {
  match: {
    id: string;
    title: string | null;
    status: string;
    playerLimit: number;
    confirmedCount: number;
    waitlistCount: number;
    spotsRemaining: number;
  };
  myStatus: string | null;
  myWaitlistPosition: number | null;
  confirmed: RegistrationPlayer[];
  waitlist: RegistrationPlayer[];
  version: number;
  registrationWindows: {
    isConfigured: boolean;
    myEligibility: string;
    canJoinNow: boolean;
    reasonCode: string | null;
  };
};

type MatchCreated = { id: string; groupId: string; title: string };

type Schedule = {
  enabled: boolean;
  matchDay: number;
  matchTime: string;
  location: string;
  title: string | null;
  playerLimit: number;
  monthlyOpenDay: number;
  monthlyOpenTime: string;
  casualOpenDay: number;
  casualOpenTime: string;
  autoPromoteWaitlist: boolean;
  groupTimeZoneId: string;
  nextStartsAt: string | null;
  nextMonthlyOpensAt: string | null;
  nextCasualOpensAt: string | null;
  cancellationFineEnabled: boolean;
  cancellationFineDeadline: string;
  cancellationFineAmount: number;
};

type NotificationItem = {
  id: string;
  category: string;
  title: string;
  matchId: string | null;
  readAt: string | null;
};

/** Ignora o local: a API não aceita local vazio na restauração da semente sem agenda. */
const persistedSchedule = (s: Schedule) => ({
  enabled: s.enabled,
  matchDay: s.matchDay,
  matchTime: s.matchTime,
  title: s.title,
  playerLimit: s.playerLimit,
  monthlyOpenDay: s.monthlyOpenDay,
  monthlyOpenTime: s.monthlyOpenTime,
  casualOpenDay: s.casualOpenDay,
  casualOpenTime: s.casualOpenTime,
  autoPromoteWaitlist: s.autoPromoteWaitlist,
  cancellationFineEnabled: s.cancellationFineEnabled,
  cancellationFineDeadline: s.cancellationFineDeadline,
  cancellationFineAmount: s.cancellationFineAmount,
});

/** A API recusa agenda sem local; restaurar a semente sem local usa um local inerte e mantém a agenda desativada. */
const scheduleRestoreLocation = 'Arena da fila restaurada pelo teste de integração';
const reorderReason = 'Ajuste da ordem da fila pelo admin';
const reason = 'Jornada integrada da fila de espera';

function schedulePayload(s: Schedule) {
  return {
    enabled: s.enabled,
    matchDay: s.matchDay,
    matchTime: s.matchTime,
    location: s.location.trim() ? s.location : scheduleRestoreLocation,
    title: s.title,
    playerLimit: s.playerLimit,
    monthlyOpenDay: s.monthlyOpenDay,
    monthlyOpenTime: s.monthlyOpenTime,
    casualOpenDay: s.casualOpenDay,
    casualOpenTime: s.casualOpenTime,
    autoPromoteWaitlist: s.autoPromoteWaitlist,
    cancellationFineEnabled: s.cancellationFineEnabled,
    cancellationFineDeadline: s.cancellationFineDeadline,
    cancellationFineAmount: s.cancellationFineAmount,
  };
}

async function requireOk(response: { ok(): boolean; status(): number; text(): Promise<string> }, action: string) {
  if (!response.ok()) throw new Error(`${action}: HTTP ${response.status()} ${await response.text()}`);
}

async function getJson<T>(client: APIRequestContext, path: string): Promise<T> {
  const response = await client.get(path);
  await requireOk(response, path);
  return response.json() as Promise<T>;
}

async function meOf(client: APIRequestContext): Promise<Me> {
  return getJson<Me>(client, '/api/auth/me');
}

async function groupOf(client: APIRequestContext): Promise<Group> {
  return getJson<Group>(client, '/api/groups/current');
}

async function getSchedule(client: APIRequestContext, groupId: string): Promise<Schedule> {
  return getJson<Schedule>(client, `/api/groups/${groupId}/registration-schedule`);
}

async function putSchedule(client: APIRequestContext, groupId: string, schedule: ReturnType<typeof schedulePayload>) {
  const response = await client.put(`/api/groups/${groupId}/registration-schedule`, { data: schedule });
  await requireOk(response, 'Salvar configuração da agenda');
}

async function createOpenMatch(admin: APIRequestContext, groupId: string, title: string, playerLimit: number): Promise<MatchCreated> {
  const response = await admin.post('/api/matches', {
    data: {
      groupId,
      title,
      // A partida nasce vinte minutos à frente: é a próxima ativa mesmo quando outra fixture deixou uma partida em +3 dias.
      startsAt: new Date(Date.now() + 20 * 60_000).toISOString(),
      location: 'Arena Integrada da Fila',
      playerLimit,
      openRegistrations: true,
    },
  });
  await requireOk(response, 'Criar partida');
  return response.json() as Promise<MatchCreated>;
}

async function joinViaApi(client: APIRequestContext, matchId: string): Promise<MatchDetail> {
  const response = await client.post(`/api/matches/${matchId}/join`);
  await requireOk(response, 'Entrar na lista');
  return response.json() as Promise<MatchDetail>;
}

async function leaveViaApi(client: APIRequestContext, matchId: string): Promise<MatchDetail> {
  const response = await client.post(`/api/matches/${matchId}/leave`);
  await requireOk(response, 'Sair da lista');
  return response.json() as Promise<MatchDetail>;
}

const isActiveMatch = (status: string) => status !== 'Completed' && status !== 'Cancelled';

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

async function openMatchAs(page: Page, phone: string, title: string) {
  await page.context().clearCookies();
  await login(page, phone);
  await page.goto('/partida');
  await expect(page.getByText(title, { exact: true })).toBeVisible();
}

async function joinAs(page: Page, phone: string, title: string) {
  await openMatchAs(page, phone, title);
  await page.getByRole('button', { name: 'Entrar na lista', exact: true }).click();
  await expect(page.locator('p').filter({ hasText: 'Inscrição registrada.' })).toBeVisible();
}

function queueRows(page: Page) {
  return page.locator('section[aria-label^="Fila de espera"] ol > li');
}

function confirmedRows(page: Page) {
  return page.locator('section[aria-label^="Confirmados"] ol > li');
}

async function expectQueueOrder(page: Page, players: Array<{ name: string }>) {
  const rows = queueRows(page);
  await expect(rows).toHaveCount(players.length);
  for (const [index, player] of players.entries()) {
    await expect(rows.nth(index)).toContainText(player.name);
    await expect(rows.nth(index)).toContainText(`${index + 1}º`);
  }
}

/** A tela Reordenar fila não usa a seção da lista da partida: o `ol` da fila é o que tem as setas. */
function reorderRows(page: Page) {
  return page
    .locator('ol')
    .filter({ has: page.getByRole('button', { name: /^Subir / }) })
    .locator('li');
}

async function expectReorderOrder(page: Page, players: Array<{ name: string }>) {
  const rows = reorderRows(page);
  await expect(rows).toHaveCount(players.length);
  for (const [index, player] of players.entries()) {
    await expect(rows.nth(index)).toContainText(player.name);
    await expect(rows.nth(index)).toContainText(`${index + 1}º`);
  }
}

test.describe('Fila e promoção', () => {
  let suiteAdmin: APIRequestContext;
  let suiteGroupId: string;
  let originalSchedule: Schedule;
  let originalActiveMatches: string[];
  /** Marca se a suíte escreveu na agenda compartilhada do grupo. */
  let scheduleTouched = false;

  test.beforeAll(async () => {
    suiteAdmin = await adminClient();
    const group = await groupOf(suiteAdmin);
    suiteGroupId = group.id;
    originalSchedule = await getSchedule(suiteAdmin, group.id);
    originalActiveMatches = await activeMatchIds(suiteAdmin, group.id);
  });

  test.afterAll(async () => {
    try {
      expect(await activeMatchIds(suiteAdmin, suiteGroupId), 'partidas ativas ao fim da suíte').toEqual(originalActiveMatches);
      const restored = await getSchedule(suiteAdmin, suiteGroupId);
      expect(persistedSchedule(restored), 'agenda restaurada').toEqual(persistedSchedule(originalSchedule));
      if (originalSchedule.location.trim()) {
        expect(restored.location).toBe(originalSchedule.location);
      } else {
        expect(restored.location).toBe(scheduleTouched ? scheduleRestoreLocation : '');
      }
    } finally {
      await suiteAdmin.dispose();
    }
  });

  /** Liga/desliga a promoção automática pelo endpoint real e devolve o estado anterior quando houve mudança. */
  async function setAutoPromote(admin: APIRequestContext, groupId: string, enabled: boolean): Promise<Schedule | null> {
    const before = await getSchedule(admin, groupId);
    if (before.autoPromoteWaitlist === enabled) return null;
    // enabled: false evita materializar a próxima partida da agenda enquanto a configuração está alterada.
    await putSchedule(admin, groupId, schedulePayload({ ...before, enabled: false, autoPromoteWaitlist: enabled }));
    scheduleTouched = true;
    return before;
  }

  test('INT-WAITLIST-01 / MATCH-REGISTRATION-UI-02 fila vazia, entrada pela web e posição persistida dentro do limite', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const first = await playerClient('Fila Entrada Um');
    const second = await playerClient('Fila Entrada Dois');
    const third = await playerClient('Fila Entrada Três');
    const fourth = await playerClient('Fila Entrada Quatro');
    const activeBefore = await activeMatchIds(admin, group.id);
    try {
      const created = await createOpenMatch(admin, group.id, `Fila entrada ${Date.now()}`, 2);

      await joinAs(page, first.phone, created.title);
      await expect(page.getByText('1/2 vagas · fila 0', { exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Fila de espera (0)' })).toBeVisible();
      await expect(page.getByText('Fila vazia', { exact: true })).toBeVisible();

      await joinAs(page, second.phone, created.title);
      await expect(page.getByText('2/2 vagas · fila 0', { exact: true })).toBeVisible();
      await expect(page.getByText('Você está na lista de linha · Avulso', { exact: true })).toBeVisible();

      await joinAs(page, third.phone, created.title);
      await expect(page.getByText('Na fila · 1º', { exact: true })).toBeVisible();
      await expect(page.getByText('2/2 vagas · fila 1', { exact: true })).toBeVisible();

      await joinAs(page, fourth.phone, created.title);
      await expect(page.getByText('Na fila · 2º', { exact: true })).toBeVisible();
      await expect(page.getByText('2/2 vagas · fila 2', { exact: true })).toBeVisible();

      // A posição é do servidor: recarregar não renumera nem cria vaga acima do limite.
      await page.reload();
      await expect(page.getByText(created.title, { exact: true })).toBeVisible();
      await expect(page.getByText('Na fila · 2º', { exact: true })).toBeVisible();
      await expect(page.getByText('2/2 vagas · fila 2', { exact: true })).toBeVisible();

      const detail = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(detail.match.confirmedCount).toBe(2);
      expect(detail.match.waitlistCount).toBe(2);
      expect(detail.match.playerLimit).toBe(2);
      expect(detail.match.spotsRemaining).toBe(0);
      expect(detail.confirmed).toHaveLength(2);
      expect(detail.waitlist.map((entry) => entry.waitlistPosition)).toEqual([1, 2]);
      expect(detail.waitlist.map((entry) => entry.displayName)).toEqual([third.name, fourth.name]);
    } finally {
      await removeMatchesCreatedAfter(admin, group.id, activeBefore);
      await fourth.client.dispose();
      await third.client.dispose();
      await second.client.dispose();
      await first.client.dispose();
      await admin.dispose();
    }
  });

  test('INT-WAITLIST-02 / REGISTRATION-OPENINGS-11 promoção automática promove o 1º da fila, avisa e persiste', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const leaving = await playerClient('Fila Promoção Sai');
    const staying = await playerClient('Fila Promoção Fica');
    const promoted = await playerClient('Fila Promoção Sobe');
    const activeBefore = await activeMatchIds(admin, group.id);
    let autoPromoteBefore: Schedule | null = null;
    try {
      autoPromoteBefore = await setAutoPromote(admin, group.id, true);
      const created = await createOpenMatch(admin, group.id, `Fila promoção ativa ${Date.now()}`, 2);
      await joinViaApi(leaving.client, created.id);
      await joinViaApi(staying.client, created.id);
      await joinViaApi(promoted.client, created.id);

      const before = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(before.confirmed.map((entry) => entry.playerProfileId)).toEqual([
        (await meOf(leaving.client)).playerProfileId,
        (await meOf(staying.client)).playerProfileId,
      ]);
      expect(before.waitlist[0].playerProfileId).toBe((await meOf(promoted.client)).playerProfileId);
      expect(before.waitlist[0].waitlistPosition).toBe(1);

      await openMatchAs(page, leaving.phone, created.title);
      await page.getByRole('button', { name: 'Sair da lista' }).click();
      const dialog = page.getByRole('alertdialog');
      await expect(dialog.getByRole('heading', { name: 'Sair da lista?' })).toBeVisible();
      const responsePromise = page.waitForResponse(
        (response) => response.url().includes(`/api/matches/${created.id}/leave`) && response.request().method() === 'POST',
      );
      await dialog.getByRole('button', { name: 'Confirmar saída' }).click();
      await requireOk(await responsePromise, 'Sair pela web');
      await expect(page.locator('p').filter({ hasText: 'Você saiu da lista.' })).toBeVisible();

      const after = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      const promotedMe = await meOf(promoted.client);
      expect(after.match.confirmedCount).toBe(2);
      expect(after.match.waitlistCount).toBe(0);
      expect(after.confirmed.some((entry) => entry.playerProfileId === promotedMe.playerProfileId)).toBe(true);
      expect(after.waitlist).toHaveLength(0);

      const notifications = await getJson<{ items: NotificationItem[] }>(
        promoted.client,
        `/api/notifications/me?groupId=${group.id}`,
      );
      const promotionNotice = notifications.items.find(
        (item) => item.category === 'WaitlistPromoted' && item.matchId === created.id,
      );
      expect(promotionNotice, 'aviso de promoção para o 1º da fila').toBeTruthy();
      expect(promotionNotice?.readAt).toBeNull();

      // O estado persistido aparece para o jogador promovido, inclusive após recarga.
      await openMatchAs(page, promoted.phone, created.title);
      await expect(page.getByText('Você está na lista de linha · Avulso', { exact: true })).toBeVisible();
      await expect(page.getByText('2/2 vagas · fila 0', { exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByText(created.title, { exact: true })).toBeVisible();
      await expect(page.getByText('Você está na lista de linha · Avulso', { exact: true })).toBeVisible();

      const again = await leaving.client.post(`/api/matches/${created.id}/leave`);
      expect(again.status()).toBe(400);
      expect((await again.json() as { detail?: string }).detail).toMatch(/Inscrição já encerrada/);
    } finally {
      try {
        if (autoPromoteBefore) await putSchedule(admin, group.id, schedulePayload(autoPromoteBefore));
      } finally {
        await removeMatchesCreatedAfter(admin, group.id, activeBefore);
        await promoted.client.dispose();
        await staying.client.dispose();
        await leaving.client.dispose();
        await admin.dispose();
      }
    }
  });

  test('INT-WAITLIST-03 / REGISTRATION-OPENINGS-12 promoção desligada mantém a vaga e o admin promove pela tela', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const leaving = await playerClient('Fila Manual Sai');
    const staying = await playerClient('Fila Manual Fica');
    const firstInQueue = await playerClient('Fila Manual Primeiro');
    const secondInQueue = await playerClient('Fila Manual Segundo');
    const activeBefore = await activeMatchIds(admin, group.id);
    let autoPromoteBefore: Schedule | null = null;
    try {
      autoPromoteBefore = await setAutoPromote(admin, group.id, false);
      const created = await createOpenMatch(admin, group.id, `Fila promoção manual ${Date.now()}`, 2);
      await joinViaApi(leaving.client, created.id);
      await joinViaApi(staying.client, created.id);
      await joinViaApi(firstInQueue.client, created.id);
      await joinViaApi(secondInQueue.client, created.id);

      await leaveViaApi(leaving.client, created.id);

      const firstMe = await meOf(firstInQueue.client);
      const freeSpot = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(freeSpot.match.confirmedCount).toBe(1);
      expect(freeSpot.match.spotsRemaining).toBe(1);
      expect(freeSpot.waitlist.map((entry) => entry.displayName)).toEqual([firstInQueue.name, secondInQueue.name]);
      expect(freeSpot.waitlist.map((entry) => entry.waitlistPosition)).toEqual([1, 2]);
      expect(freeSpot.confirmed.some((entry) => entry.playerProfileId === firstMe.playerProfileId)).toBe(false);

      await openMatchAs(page, adminPhone, created.title);
      // A tela também mostra a vaga livre e a fila intacta antes da promoção manual.
      await expect(page.getByText('1/2 vagas', { exact: true })).toBeVisible();
      await expect(page.locator('section[aria-label="Confirmados (1)"]')).toBeVisible();
      await expect(page.locator('section[aria-label="Fila de espera (2)"]')).toBeVisible();

      await page.getByRole('button', { name: 'Mover entre lista e fila' }).click();
      const dialog = page.getByRole('dialog', { name: 'Mover entre lista e fila' });
      await expect(dialog).toBeVisible();
      await chooseByLabel(page, dialog.getByRole('combobox', { name: 'Inscrição' }), `${firstInQueue.name} · Na fila`);
      await expect(dialog.getByText('Promover para a lista de confirmados.')).toBeVisible();
      await dialog.getByLabel('Motivo (5 a 300 caracteres)').fill('Promoção manual pela jornada de integração.');

      const responsePromise = page.waitForResponse(
        (response) =>
          response.url().includes(`/api/matches/${created.id}/registrations/${firstMe.playerProfileId}/status`) &&
          response.request().method() === 'POST',
      );
      await dialog.getByRole('button', { name: 'Confirmar' }).click();
      const response = await responsePromise;
      await requireOk(response, 'Promover manualmente pela web');
      await expect(dialog).toHaveCount(0);
      await expect(page.getByText('Alteração registrada no histórico.')).toBeVisible();

      const manual = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(manual.match.confirmedCount).toBe(2);
      expect(manual.match.spotsRemaining).toBe(0);
      expect(manual.confirmed.some((entry) => entry.playerProfileId === firstMe.playerProfileId)).toBe(true);
      expect(manual.waitlist.map((entry) => entry.displayName)).toEqual([secondInQueue.name]);
      expect(manual.waitlist[0].waitlistPosition).toBe(1);

      const notifications = await getJson<{ items: NotificationItem[] }>(
        firstInQueue.client,
        `/api/notifications/me?groupId=${group.id}`,
      );
      expect(
        notifications.items.some((item) => item.category === 'WaitlistPromoted' && item.matchId === created.id),
        'aviso da promoção manual',
      ).toBe(true);

      await page.reload();
      await expect(page.getByText(created.title, { exact: true })).toBeVisible();
      await expect(page.locator('section[aria-label="Confirmados (2)"]')).toContainText(firstInQueue.name);
      await expect(page.locator('section[aria-label="Fila de espera (1)"]')).toContainText(secondInQueue.name);
      await expect(page.locator('section[aria-label="Fila de espera (1)"]')).toContainText('1º');
    } finally {
      try {
        if (autoPromoteBefore) await putSchedule(admin, group.id, schedulePayload(autoPromoteBefore));
      } finally {
        await removeMatchesCreatedAfter(admin, group.id, activeBefore);
        await secondInQueue.client.dispose();
        await firstInQueue.client.dispose();
        await staying.client.dispose();
        await leaving.client.dispose();
        await admin.dispose();
      }
    }
  });

  test('INT-WAITLIST-04 / MATCH-REGISTRATION-UI-07 / MATCH-REGISTRATION-UI-09 reordenação salva a versão e persiste com as setas das pontas desabilitadas', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const confirmedOne = await playerClient('Fila Ordem Confirmado Um');
    const confirmedTwo = await playerClient('Fila Ordem Confirmado Dois');
    const first = await playerClient('Fila Ordem Primeiro');
    const second = await playerClient('Fila Ordem Segundo');
    const third = await playerClient('Fila Ordem Terceiro');
    const activeBefore = await activeMatchIds(admin, group.id);
    try {
      const created = await createOpenMatch(admin, group.id, `Fila ordem ${Date.now()}`, 2);
      await joinViaApi(confirmedOne.client, created.id);
      await joinViaApi(confirmedTwo.client, created.id);
      await joinViaApi(first.client, created.id);
      await joinViaApi(second.client, created.id);
      await joinViaApi(third.client, created.id);

      const before = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(before.waitlist.map((entry) => entry.displayName)).toEqual([first.name, second.name, third.name]);

      await openMatchAs(page, adminPhone, created.title);
      await page.goto('/admin/fila');
      await expect(page.getByText(created.title, { exact: true })).toBeVisible();
      await expectReorderOrder(page, [first, second, third]);

      // UI-09: nas pontas, a seta que sairia da fila fica desabilitada.
      await expect(page.getByRole('button', { name: `Subir ${first.name}` })).toBeDisabled();
      await expect(page.getByRole('button', { name: `Descer ${third.name}` })).toBeDisabled();
      await expect(page.getByRole('button', { name: `Descer ${first.name}` })).toBeEnabled();
      await expect(page.getByRole('button', { name: `Subir ${third.name}` })).toBeEnabled();

      await page.getByRole('button', { name: `Subir ${third.name}` }).click();
      await page.getByRole('button', { name: `Subir ${third.name}` }).click();
      await expectReorderOrder(page, [third, first, second]);

      const movePosts: Array<{ playerProfileId: string; targetPosition: number; expectedVersion: number; reason?: string }> = [];
      page.on('request', (request) => {
        if (request.method() === 'POST' && request.url().includes('/waitlist/move')) {
          movePosts.push(request.postDataJSON() as (typeof movePosts)[number]);
        }
      });
      const responsePromise = page.waitForResponse(
        (response) => response.url().includes('/waitlist/move') && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Salvar ordem da fila' }).click();
      const response = await responsePromise;
      expect(response.status()).toBe(200);

      const thirdMe = await meOf(third.client);
      expect(movePosts).toHaveLength(1);
      expect(movePosts[0]).toMatchObject({
        playerProfileId: thirdMe.playerProfileId,
        targetPosition: 1,
        expectedVersion: before.version,
        reason: reorderReason,
      });
      await expect(page.getByRole('button', { name: 'Salvar ordem da fila' })).toBeDisabled();

      // A recarga relê a posição persistida, não o estado local.
      await page.reload();
      await expect(page.getByText(created.title, { exact: true })).toBeVisible();
      await expectReorderOrder(page, [third, first, second]);
      await expect(page.getByRole('button', { name: `Subir ${third.name}` })).toBeDisabled();
      await expect(page.getByRole('button', { name: `Descer ${second.name}` })).toBeDisabled();

      const after = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(after.waitlist.map((entry) => entry.displayName)).toEqual([third.name, first.name, second.name]);
      expect(after.waitlist.map((entry) => entry.waitlistPosition)).toEqual([1, 2, 3]);
      expect(after.match.confirmedCount).toBe(2);
    } finally {
      await removeMatchesCreatedAfter(admin, group.id, activeBefore);
      await third.client.dispose();
      await second.client.dispose();
      await first.client.dispose();
      await confirmedTwo.client.dispose();
      await confirmedOne.client.dispose();
      await admin.dispose();
    }
  });

  test('INT-WAITLIST-05 / MATCH-REGISTRATION-UI-08 conflito de versão recarrega a fila e não aplica a ordem antiga', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const confirmedOne = await playerClient('Fila Conflito Confirmado Um');
    const confirmedTwo = await playerClient('Fila Conflito Confirmado Dois');
    const first = await playerClient('Fila Conflito Primeiro');
    const second = await playerClient('Fila Conflito Segundo');
    const third = await playerClient('Fila Conflito Terceiro');
    const newcomer = await playerClient('Fila Conflito Novato');
    const activeBefore = await activeMatchIds(admin, group.id);
    try {
      const created = await createOpenMatch(admin, group.id, `Fila conflito ${Date.now()}`, 2);
      await joinViaApi(confirmedOne.client, created.id);
      await joinViaApi(confirmedTwo.client, created.id);
      await joinViaApi(first.client, created.id);
      await joinViaApi(second.client, created.id);
      await joinViaApi(third.client, created.id);

      await openMatchAs(page, adminPhone, created.title);
      await page.goto('/admin/fila');
      await expect(page.getByText(created.title, { exact: true })).toBeVisible();
      await expectReorderOrder(page, [first, second, third]);

      // A fila muda no servidor depois de a tela carregar: a versão esperada pela tela fica velha.
      await joinViaApi(newcomer.client, created.id);
      const serverBeforeSave = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(serverBeforeSave.waitlist.map((entry) => entry.displayName)).toEqual([
        first.name,
        second.name,
        third.name,
        newcomer.name,
      ]);

      await page.getByRole('button', { name: `Subir ${third.name}` }).click();
      const responsePromise = page.waitForResponse(
        (response) => response.url().includes('/waitlist/move') && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Salvar ordem da fila' }).click();
      const response = await responsePromise;
      expect(response.status()).toBe(409);
      expect((await response.json() as { code?: string }).code).toBe('waitlist_version_conflict');

      await expect(page.locator('p[role="alert"]')).toHaveText(
        'A fila mudou enquanto você editava. Recarregamos a ordem atual; ajuste de novo.',
      );
      // A tela recarregou do servidor e mostra os quatro, sem aplicar o movimento otimista.
      await expect(page.getByText(created.title, { exact: true })).toBeVisible();
      await expectReorderOrder(page, [first, second, third, newcomer]);

      const after = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(after.waitlist.map((entry) => entry.displayName)).toEqual([
        first.name,
        second.name,
        third.name,
        newcomer.name,
      ]);
      expect(after.waitlist.map((entry) => entry.waitlistPosition)).toEqual([1, 2, 3, 4]);

      // A recusa não toca a fila nem grava a reordenação na auditoria.
      const audit = await getJson<Array<{ action: string }>>(admin, `/api/matches/${created.id}/waitlist/audit`);
      expect(audit.some((entry) => entry.action === 'WaitlistReordered')).toBe(false);
    } finally {
      await removeMatchesCreatedAfter(admin, group.id, activeBefore);
      await newcomer.client.dispose();
      await third.client.dispose();
      await second.client.dispose();
      await first.client.dispose();
      await confirmedTwo.client.dispose();
      await confirmedOne.client.dispose();
      await admin.dispose();
    }
  });

  test('MATCH-REGISTRATION-UI-05 menu da linha confirma as ações e move o confirmado para o fim da fila', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const moved = await playerClient('Fila Menu Move');
    const stays = await playerClient('Fila Menu Fica');
    const firstInQueue = await playerClient('Fila Menu Primeiro');
    const secondInQueue = await playerClient('Fila Menu Segundo');
    const activeBefore = await activeMatchIds(admin, group.id);
    try {
      const created = await createOpenMatch(admin, group.id, `Fila menu ${Date.now()}`, 2);
      await joinViaApi(moved.client, created.id);
      await joinViaApi(stays.client, created.id);
      await joinViaApi(firstInQueue.client, created.id);
      await joinViaApi(secondInQueue.client, created.id);

      await openMatchAs(page, adminPhone, created.title);

      // Remover abre confirmação e cancelar não altera o elenco.
      await page.getByRole('button', { name: `Ações para ${stays.name}` }).click();
      await expect(page.getByRole('button', { name: 'Mover para a fila', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Remover', exact: true }).click();
      const removeDialog = page.getByRole('alertdialog');
      await expect(removeDialog.getByRole('heading', { name: `Remover ${stays.name}?` })).toBeVisible();
      await removeDialog.getByRole('button', { name: 'Cancelar' }).click();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(confirmedRows(page)).toHaveCount(2);
      expect(await confirmedRows(page).filter({ hasText: stays.name }).count()).toBe(1);

      // Mover para a fila: confirma, vai para o fim e o 1º da fila ocupa a vaga.
      await page.getByRole('button', { name: `Ações para ${moved.name}` }).click();
      await page.getByRole('button', { name: 'Mover para a fila', exact: true }).click();
      const moveDialog = page.getByRole('alertdialog');
      await expect(moveDialog.getByRole('heading', { name: `Mover ${moved.name} para a fila?` })).toBeVisible();
      await expect(moveDialog.getByText('A pessoa vai para o fim da fila e o próximo da fila entra na vaga.')).toBeVisible();

      const movedMe = await meOf(moved.client);
      const responsePromise = page.waitForResponse(
        (response) =>
          response.url().includes(`/api/matches/${created.id}/registrations/${movedMe.playerProfileId}/status`) &&
          response.request().method() === 'POST',
      );
      await moveDialog.getByRole('button', { name: 'Mover para a fila', exact: true }).click();
      await requireOk(await responsePromise, 'Mover para a fila pela web');
      await expect(page.locator('p[role="status"]').filter({ hasText: `${moved.name} foi para a fila de espera.` })).toBeVisible();

      await expect(page.locator('section[aria-label="Confirmados (2)"]')).toContainText(stays.name);
      await expect(page.locator('section[aria-label="Confirmados (2)"]')).toContainText(firstInQueue.name);
      await expectQueueOrder(page, [secondInQueue, moved]);

      // Recarrega: a vaga continua com o promovido e o movido segue no fim da fila.
      await page.reload();
      await expect(page.getByText(created.title, { exact: true })).toBeVisible();
      await expect(page.locator('section[aria-label="Confirmados (2)"]')).toContainText(firstInQueue.name);
      await expectQueueOrder(page, [secondInQueue, moved]);

      const detail = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(detail.match.confirmedCount).toBe(2);
      expect(detail.confirmed.map((entry) => entry.playerProfileId)).toEqual([
        (await meOf(stays.client)).playerProfileId,
        (await meOf(firstInQueue.client)).playerProfileId,
      ]);
      expect(detail.waitlist.map((entry) => entry.displayName)).toEqual([secondInQueue.name, moved.name]);
      expect(detail.waitlist.map((entry) => entry.waitlistPosition)).toEqual([1, 2]);
    } finally {
      await removeMatchesCreatedAfter(admin, group.id, activeBefore);
      await secondInQueue.client.dispose();
      await firstInQueue.client.dispose();
      await stays.client.dispose();
      await moved.client.dispose();
      await admin.dispose();
    }
  });

  test('INT-WAITLIST-07 / DOM-02 ordem publicada prevalece sobre a categoria na promoção', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const anchorOne = await playerClient('Fila Categoria Âncora Um');
    const anchorTwo = await playerClient('Fila Categoria Âncora Dois');
    const casual = await playerClient('Fila Categoria Avulso');
    const monthly = await playerClient('Fila Categoria Mensalista');
    const activeBefore = await activeMatchIds(admin, group.id);
    let autoPromoteBefore: Schedule | null = null;
    try {
      autoPromoteBefore = await setAutoPromote(admin, group.id, true);
      const monthlyMe = await meOf(monthly.client);
      const added = await admin.post(`/api/groups/${group.id}/memberships`, {
        data: { playerProfileId: monthlyMe.playerProfileId },
      });
      await requireOk(added, 'Tornar mensalista');

      const created = await createOpenMatch(admin, group.id, `Fila categoria ${Date.now()}`, 2);
      await joinViaApi(anchorOne.client, created.id);
      await joinViaApi(anchorTwo.client, created.id);
      await joinViaApi(casual.client, created.id);
      await joinViaApi(monthly.client, created.id);

      const queued = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(queued.waitlist.map((entry) => entry.displayName)).toEqual([casual.name, monthly.name]);
      expect(queued.waitlist.map((entry) => entry.priorityClass)).toEqual(['Casual', 'Monthly']);
      expect(queued.waitlist.map((entry) => entry.waitlistPosition)).toEqual([1, 2]);

      // A posição publicada governa: o avulso em 1º sobe, o mensalista em 2º espera.
      await leaveViaApi(anchorOne.client, created.id);
      const afterFirstLeave = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      const anchorTwoMe = await meOf(anchorTwo.client);
      const casualMe = await meOf(casual.client);
      const monthlyId = monthlyMe.playerProfileId;
      expect(afterFirstLeave.confirmed.map((entry) => entry.playerProfileId)).toEqual([
        anchorTwoMe.playerProfileId,
        casualMe.playerProfileId,
      ]);
      expect(afterFirstLeave.waitlist.map((entry) => entry.playerProfileId)).toEqual([monthlyId]);
      expect(afterFirstLeave.waitlist[0].waitlistPosition).toBe(1);

      // A próxima vaga promove o mensalista que aguardava, sem furar a ordem.
      await leaveViaApi(casual.client, created.id);
      const afterSecondLeave = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(afterSecondLeave.confirmed.map((entry) => entry.playerProfileId)).toEqual([
        anchorTwoMe.playerProfileId,
        monthlyId,
      ]);
      expect(afterSecondLeave.waitlist).toHaveLength(0);
      expect(afterSecondLeave.match.confirmedCount).toBe(2);

      const notifications = await getJson<{ items: NotificationItem[] }>(monthly.client, `/api/notifications/me?groupId=${group.id}`);
      expect(
        notifications.items.some((item) => item.category === 'WaitlistPromoted' && item.matchId === created.id),
        'aviso do mensalista promovido na ordem',
      ).toBe(true);

      // A tela do jogador confirma o estado final depois da recarga.
      await openMatchAs(page, monthly.phone, created.title);
      await expect(page.getByText('Você está na lista de linha · Mensalista', { exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByText('Você está na lista de linha · Mensalista', { exact: true })).toBeVisible();
    } finally {
      try {
        if (autoPromoteBefore) await putSchedule(admin, group.id, schedulePayload(autoPromoteBefore));
      } finally {
        await removeMatchesCreatedAfter(admin, group.id, activeBefore);
        await monthly.client.dispose();
        await casual.client.dispose();
        await anchorTwo.client.dispose();
        await anchorOne.client.dispose();
        await admin.dispose();
      }
    }
  });

  test('INT-WAITLIST-06 / DOM-01 disputa da vaga entre saída e entrada simultâneas não excede o limite', async () => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const leaver = await playerClient('Fila Corrida Sai');
    const staying = await playerClient('Fila Corrida Fica');
    const queuedFirst = await playerClient('Fila Corrida Primeiro');
    const queuedSecond = await playerClient('Fila Corrida Segundo');
    const newcomer = await playerClient('Fila Corrida Novato');
    const activeBefore = await activeMatchIds(admin, group.id);
    try {
      const created = await createOpenMatch(admin, group.id, `Fila corrida ${Date.now()}`, 2);
      await joinViaApi(leaver.client, created.id);
      await joinViaApi(staying.client, created.id);
      await joinViaApi(queuedFirst.client, created.id);
      await joinViaApi(queuedSecond.client, created.id);

      const [leaveResponse, joinResponse] = await Promise.all([
        leaver.client.post(`/api/matches/${created.id}/leave`),
        newcomer.client.post(`/api/matches/${created.id}/join`),
      ]);
      expect([leaveResponse.status(), joinResponse.status()].every((status) => status === 200 || status === 409)).toBe(true);

      // A capacidade é conferida já antes de eventual repetição por conflito.
      const halfway = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(halfway.match.confirmedCount).toBeLessThanOrEqual(halfway.match.playerLimit);
      expect(halfway.confirmed).toHaveLength(halfway.match.confirmedCount);

      if (!leaveResponse.ok()) await leaveViaApi(leaver.client, created.id);
      if (!joinResponse.ok()) await joinViaApi(newcomer.client, created.id);

      const final = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      const stayingMe = await meOf(staying.client);
      const queuedFirstMe = await meOf(queuedFirst.client);
      const queuedSecondMe = await meOf(queuedSecond.client);
      const newcomerMe = await meOf(newcomer.client);

      expect(final.match.confirmedCount).toBe(2);
      expect(final.match.playerLimit).toBe(2);
      expect(final.match.spotsRemaining).toBe(0);
      expect(final.confirmed.map((entry) => entry.playerProfileId)).toEqual([
        stayingMe.playerProfileId,
        queuedFirstMe.playerProfileId,
      ]);
      expect(final.waitlist.map((entry) => entry.playerProfileId)).toEqual([
        queuedSecondMe.playerProfileId,
        newcomerMe.playerProfileId,
      ]);
      expect(final.waitlist.map((entry) => entry.waitlistPosition)).toEqual([1, 2]);
      expect(final.confirmed.length + final.waitlist.length).toBe(4);
      const ids = final.confirmed.concat(final.waitlist).map((entry) => entry.playerProfileId);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain(stayingMe.playerProfileId);
      expect(ids).toContain(queuedFirstMe.playerProfileId);
      expect(ids).toContain(queuedSecondMe.playerProfileId);
      expect(ids).toContain(newcomerMe.playerProfileId);
      expect(ids).not.toContain((await meOf(leaver.client)).playerProfileId);
    } finally {
      await removeMatchesCreatedAfter(admin, group.id, activeBefore);
      await newcomer.client.dispose();
      await queuedSecond.client.dispose();
      await queuedFirst.client.dispose();
      await staying.client.dispose();
      await leaver.client.dispose();
      await admin.dispose();
    }
  });

  test('INT-WAITLIST-08 negativas de autorização, posição, motivo, versão e promoção sem rebaixar', async () => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const confirmedOne = await playerClient('Fila Negativa Confirmado Um');
    const confirmedTwo = await playerClient('Fila Negativa Confirmado Dois');
    const queuedOne = await playerClient('Fila Negativa Primeiro');
    const queuedTwo = await playerClient('Fila Negativa Segundo');
    const activeBefore = await activeMatchIds(admin, group.id);
    try {
      const created = await createOpenMatch(admin, group.id, `Fila negativas ${Date.now()}`, 2);
      await joinViaApi(confirmedOne.client, created.id);
      await joinViaApi(confirmedTwo.client, created.id);
      await joinViaApi(queuedOne.client, created.id);
      await joinViaApi(queuedTwo.client, created.id);

      const before = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      const queuedOneMe = await meOf(queuedOne.client);
      const confirmedOneMe = await meOf(confirmedOne.client);
      const validMove = {
        playerProfileId: queuedOneMe.playerProfileId,
        targetPosition: 1,
        expectedVersion: before.version,
        reason,
      };

      // Jogador não administra a fila: todas as rotas de ajuste negam com 403.
      const playerMove = await queuedOne.client.post(`/api/matches/${created.id}/waitlist/move`, { data: validMove });
      expect(playerMove.status()).toBe(403);
      const playerEnroll = await queuedOne.client.post(`/api/matches/${created.id}/registrations/admin-enroll`, {
        data: { playerProfileId: confirmedOneMe.playerProfileId, placement: 'Waitlist', expectedVersion: before.version, reason },
      });
      expect(playerEnroll.status()).toBe(403);
      const playerStatus = await queuedOne.client.post(
        `/api/matches/${created.id}/registrations/${confirmedOneMe.playerProfileId}/status`,
        { data: { targetStatus: 'Waitlisted', expectedVersion: before.version, reason } },
      );
      expect(playerStatus.status()).toBe(403);
      const playerRemove = await queuedOne.client.post(
        `/api/matches/${created.id}/registrations/${confirmedOneMe.playerProfileId}/remove`,
      );
      expect(playerRemove.status()).toBe(403);
      const playerAudit = await queuedOne.client.get(`/api/matches/${created.id}/waitlist/audit`);
      expect(playerAudit.status()).toBe(403);

      // Posição fora da fila e inscrição que não está nesse estado são recusadas.
      const zeroPosition = await admin.post(`/api/matches/${created.id}/waitlist/move`, {
        data: { ...validMove, targetPosition: 0 },
      });
      expect(zeroPosition.status()).toBe(400);
      expect((await zeroPosition.json() as { detail?: string }).detail).toContain('Posição da fila inválida.');
      const pastEnd = await admin.post(`/api/matches/${created.id}/waitlist/move`, {
        data: { ...validMove, targetPosition: 99 },
      });
      expect(pastEnd.status()).toBe(400);
      expect((await pastEnd.json() as { detail?: string }).detail).toContain('Posição da fila inválida.');
      const moveConfirmed = await admin.post(`/api/matches/${created.id}/waitlist/move`, {
        data: { ...validMove, playerProfileId: confirmedOneMe.playerProfileId },
      });
      expect(moveConfirmed.status()).toBe(400);
      expect((await moveConfirmed.json() as { detail?: string }).detail).toContain('não está no estado necessário');

      // Motivo e versão são obrigatórios para qualquer alteração administrativa da fila.
      const withoutReason = await admin.post(`/api/matches/${created.id}/waitlist/move`, {
        data: { playerProfileId: queuedOneMe.playerProfileId, targetPosition: 1, expectedVersion: before.version },
      });
      expect(withoutReason.status()).toBe(400);
      expect((await withoutReason.json() as { code?: string }).code).toBe('waitlist_reason_required');
      const staleVersion = await admin.post(`/api/matches/${created.id}/waitlist/move`, {
        data: { ...validMove, expectedVersion: before.version - 1 },
      });
      expect(staleVersion.status()).toBe(409);
      expect((await staleVersion.json() as { code?: string }).code).toBe('waitlist_version_conflict');

      // Com a lista cheia, promover exige escolher quem desce para a fila.
      const promoteFull = await admin.post(
        `/api/matches/${created.id}/registrations/${queuedOneMe.playerProfileId}/status`,
        { data: { targetStatus: 'Confirmed', expectedVersion: before.version, reason } },
      );
      expect(promoteFull.status()).toBe(400);
      expect((await promoteFull.json() as { code?: string }).code).toBe('waitlist_swap_required');

      const after = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(after.version).toBe(before.version);
      expect(after.confirmed.map((entry) => entry.playerProfileId)).toEqual(
        before.confirmed.map((entry) => entry.playerProfileId),
      );
      expect(after.waitlist.map((entry) => entry.playerProfileId)).toEqual(
        before.waitlist.map((entry) => entry.playerProfileId),
      );
      expect(after.waitlist.map((entry) => entry.waitlistPosition)).toEqual([1, 2]);
    } finally {
      await removeMatchesCreatedAfter(admin, group.id, activeBefore);
      await queuedTwo.client.dispose();
      await queuedOne.client.dispose();
      await confirmedTwo.client.dispose();
      await confirmedOne.client.dispose();
      await admin.dispose();
    }
  });
});
