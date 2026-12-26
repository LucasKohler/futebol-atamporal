import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { adminClient, adminPhone, chooseByValue, playerClient, selectedValue, testPassword } from './fixtures';

/**
 * Abertura da lista (task 2.3): agenda semanal, "Abrir agora", elegibilidade mensalista/avulso,
 * última vaga e lista fechada. Web e API reais sobre SQLite isolado; as fixtures criam apenas
 * as pré-condições (partidas e jogadores), as jornadas de tela agem na web e a disputa pela
 * última vaga usa chamadas concorrentes à API real.
 */

type Me = {
  playerProfileId: string;
  memberships: Array<{ groupId: string; role: string }>;
};

type Group = { id: string; timeZoneId: string };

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

type Registration = {
  playerProfileId: string;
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
  confirmed: Registration[];
  waitlist: Registration[];
  version: number;
  registrationWindows: {
    isConfigured: boolean;
    monthlyOpensAt: string | null;
    casualOpensAt: string | null;
    myEligibility: string;
    canJoinNow: boolean;
    reasonCode: string | null;
  };
};

type MatchCreated = { id: string; groupId: string; title: string; startsAt: string };

const persistedSchedule = (s: Schedule) => ({
  enabled: s.enabled,
  matchDay: s.matchDay,
  matchTime: s.matchTime,
  location: s.location,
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
const scheduleRestoreLocation = 'Arena restaurada pelo teste de integração';

function scheduleWithoutLocation(s: Schedule) {
  // Campos derivados (next*) não são configuração e mudam quando a agenda passa a existir.
  const copy: Partial<Schedule> = { ...persistedSchedule(s) };
  delete copy.location;
  return copy;
}

async function restoreSchedule(admin: APIRequestContext, groupId: string, original: Schedule) {
  const response = await admin.put(`/api/groups/${groupId}/registration-schedule`, {
    data: {
      enabled: original.enabled,
      matchDay: original.matchDay,
      matchTime: original.matchTime,
      location: original.location.trim() ? original.location : scheduleRestoreLocation,
      title: original.title,
      playerLimit: original.playerLimit,
      monthlyOpenDay: original.monthlyOpenDay,
      monthlyOpenTime: original.monthlyOpenTime,
      casualOpenDay: original.casualOpenDay,
      casualOpenTime: original.casualOpenTime,
      autoPromoteWaitlist: original.autoPromoteWaitlist,
      cancellationFineEnabled: original.cancellationFineEnabled,
      cancellationFineDeadline: original.cancellationFineDeadline,
      cancellationFineAmount: original.cancellationFineAmount,
    },
  });
  await requireOk(response, 'Restaurar a agenda anterior');
}

/** Mesmo formato de `openingText` em apps/web/src/lib/openings.ts. */
function openingText(iso: string | null, timeZone: string) {
  if (!iso) return '—';
  const date = new Date(iso);
  const weekday = date.toLocaleDateString('pt-BR', { weekday: 'long', timeZone }).split('-')[0];
  const day = date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone });
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone });
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${day} · ${time}`;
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

async function createOpenMatch(
  admin: APIRequestContext,
  groupId: string,
  title: string,
  minutesAhead: number,
  playerLimit: number,
): Promise<MatchCreated> {
  const response = await admin.post('/api/matches', {
    data: {
      groupId,
      title,
      startsAt: new Date(Date.now() + minutesAhead * 60_000).toISOString(),
      location: 'Arena Integrada',
      playerLimit,
      openRegistrations: true,
    },
  });
  await requireOk(response, 'Criar partida');
  return response.json() as Promise<MatchCreated>;
}

async function setWindows(admin: APIRequestContext, matchId: string, monthlyOpensAt: string, casualOpensAt: string) {
  const detail = await getJson<MatchDetail>(admin, `/api/matches/${matchId}`);
  const response = await admin.put(`/api/matches/${matchId}/registration-windows`, {
    data: {
      monthlyOpensAt,
      casualOpensAt,
      expectedVersion: detail.version,
      reason: 'Janelas preparadas pela jornada de integração.',
    },
  });
  await requireOk(response, 'Configurar janelas');
}

async function joinViaApi(client: APIRequestContext, matchId: string) {
  const response = await client.post(`/api/matches/${matchId}/join`);
  await requireOk(response, 'Entrar na lista');
}

const isActiveMatch = (status: string) => status !== 'Completed' && status !== 'Cancelled';

/** Snapshot das partidas que contam para MatchSelection.Upcoming (tudo menos encerrada/cancelada). */
async function activeMatchIds(admin: APIRequestContext, groupId: string): Promise<string[]> {
  const matches = await getJson<Array<{ id: string; status: string }>>(admin, `/api/matches?groupId=${groupId}`);
  return matches.filter((match) => isActiveMatch(match.status)).map((match) => match.id).sort();
}

/**
 * Remove do conjunto ativo somente as partidas que nasceram depois do snapshot do teste
 * (inclusive as materializadas pela agenda ao abrir a tela) e prova que o conjunto voltou
 * ao estado anterior, sem tocar em partidas de outras specs.
 */
async function removeMatchesCreatedAfter(admin: APIRequestContext, groupId: string, before: string[]) {
  const known = new Set(before);
  const created = (await getJson<Array<{ id: string; status: string }>>(admin, `/api/matches?groupId=${groupId}`))
    .filter((match) => isActiveMatch(match.status) && !known.has(match.id));
  for (const match of created) {
    // AwaitingClose só aceita Completed; os demais estados ativos aceitam Cancelled.
    const response = await admin.post(`/api/matches/${match.id}/transition`, {
      data: { status: match.status === 'AwaitingClose' ? 'Completed' : 'Cancelled' },
    });
    await requireOk(response, `Remover a partida ${match.id} do conjunto ativo`);
  }
  expect(await activeMatchIds(admin, groupId), 'partidas ativas após a limpeza').toEqual(before);
}

async function fillSchedule(
  page: Page,
  options: {
    monthlyDay: number;
    monthlyTime: string;
    casualDay: number;
    casualTime: string;
    matchDay: number;
    matchTime: string;
  },
) {
  await chooseByValue(page, page.getByLabel('Mensalistas abrem: dia da semana', { exact: true }), String(options.monthlyDay));
  await page.getByLabel('Mensalistas abrem: horário', { exact: true }).fill(options.monthlyTime);
  await chooseByValue(page, page.getByLabel('Avulsos abrem: dia da semana', { exact: true }), String(options.casualDay));
  await page.getByLabel('Avulsos abrem: horário', { exact: true }).fill(options.casualTime);
  await chooseByValue(page, page.getByLabel('Partida: dia da semana', { exact: true }), String(options.matchDay));
  await page.getByLabel('Partida: horário', { exact: true }).fill(options.matchTime);
}

test.describe('Abertura da lista', () => {
  let suiteAdmin: APIRequestContext;
  let suiteGroupId: string;
  let originalSchedule: Schedule;
  let originalActiveMatches: string[];
  /** Só a agenda salva pelo cenário 01 precisa ser restaurada; cenários sem escrita não tocam nela. */
  let scheduleTouched = false;

  test.beforeAll(async () => {
    suiteAdmin = await adminClient();
    const group = await groupOf(suiteAdmin);
    suiteGroupId = group.id;
    originalSchedule = await getJson<Schedule>(suiteAdmin, `/api/groups/${group.id}/registration-schedule`);
    originalActiveMatches = await activeMatchIds(suiteAdmin, group.id);
  });

  test.afterAll(async () => {
    try {
      expect(await activeMatchIds(suiteAdmin, suiteGroupId), 'partidas ativas ao fim da suíte').toEqual(originalActiveMatches);
      const restored = await getJson<Schedule>(suiteAdmin, `/api/groups/${suiteGroupId}/registration-schedule`);
      expect(scheduleWithoutLocation(restored), 'agenda restaurada').toEqual(scheduleWithoutLocation(originalSchedule));
      if (originalSchedule.location.trim()) {
        expect(restored.location).toBe(originalSchedule.location);
      } else {
        // A API não aceita local vazio: a semente sem local volta desativada com um local inerte.
        expect(restored.location).toBe(scheduleTouched ? scheduleRestoreLocation : '');
      }
    } finally {
      await suiteAdmin.dispose();
    }
  });

  test('REGISTRATION-OPENINGS-01 / -13 agenda válida mostra a próxima abertura, persiste e só salva o limite no fim', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const activeBefore = await activeMatchIds(admin, group.id);
    const baseline = await getJson<Schedule>(admin, `/api/groups/${group.id}/registration-schedule`);
    let scheduleSaved = false;
    try {
      await login(page, adminPhone);
      await page.goto('/admin/aberturas');
      const automatic = page.getByRole('button', { name: 'Abertura automática' });
      await expect(automatic).toBeVisible();
      if ((await automatic.getAttribute('aria-pressed')) !== 'true') await automatic.click();
      await expect(automatic).toHaveAttribute('aria-pressed', 'true');

      await fillSchedule(page, {
        monthlyDay: 2,
        monthlyTime: '12:00',
        casualDay: 3,
        casualTime: '12:00',
        matchDay: 4,
        matchTime: '20:00',
      });
      await page.getByLabel('Local', { exact: true }).fill('Arena da agenda');

      // Contador de vagas: o "+" muda só a tela até o "Salvar configuração".
      const limit = page.locator('span[aria-live="polite"]');
      const shownLimit = Number(await limit.textContent());
      await page.getByRole('button', { name: 'Aumentar vagas' }).click();
      await expect(limit).toHaveText(String(shownLimit + 1));
      const beforeSave = await getJson<Schedule>(admin, `/api/groups/${group.id}/registration-schedule`);
      expect(beforeSave.playerLimit).toBe(baseline.playerLimit);

      const responsePromise = page.waitForResponse(
        (response) => response.url().includes('/registration-schedule') && response.request().method() === 'PUT',
      );
      await page.getByRole('button', { name: 'Salvar configuração' }).click();
      const response = await responsePromise;
      expect(response.status()).toBe(200);
      scheduleSaved = true;
      scheduleTouched = true;
      const saved = (await response.json()) as Schedule;

      const expectedOpening = openingText(saved.nextMonthlyOpensAt, saved.groupTimeZoneId);
      expect(expectedOpening).toMatch(/^Terça, \d{2}\/\d{2} · 12:00$/);
      await expect(page.getByText(expectedOpening, { exact: true })).toBeVisible();

      const persisted = await getJson<Schedule>(admin, `/api/groups/${group.id}/registration-schedule`);
      expect(persisted).toMatchObject({
        enabled: true,
        monthlyOpenDay: 2,
        monthlyOpenTime: '12:00',
        casualOpenDay: 3,
        casualOpenTime: '12:00',
        matchDay: 4,
        matchTime: '20:00',
        location: 'Arena da agenda',
        playerLimit: baseline.playerLimit + 1,
      });
      expect(persisted.nextMonthlyOpensAt).toBe(saved.nextMonthlyOpensAt);

      // Na recarga, a próxima partida chega junto com os outros dados da abertura do app.
      const upcomingAfterReload = page.waitForResponse(
        (response) => response.url().includes('/api/home/bootstrap') && response.request().method() === 'GET',
      );
      await page.reload();
      await expect(page.getByRole('button', { name: 'Abertura automática' })).toHaveAttribute('aria-pressed', 'true');
      expect(await selectedValue(page, page.getByLabel('Mensalistas abrem: dia da semana', { exact: true }))).toBe('2');
      await expect(page.getByLabel('Mensalistas abrem: horário', { exact: true })).toHaveValue('12:00');
      expect(await selectedValue(page, page.getByLabel('Avulsos abrem: dia da semana', { exact: true }))).toBe('3');
      expect(await selectedValue(page, page.getByLabel('Partida: dia da semana', { exact: true }))).toBe('4');
      expect((await upcomingAfterReload).status()).toBe(200);
      await expect(page.getByText(expectedOpening, { exact: true })).toBeVisible();
    } finally {
      try {
        // A agenda é global ao grupo: volta ao estado anterior mesmo se o cenário falhar.
        if (scheduleSaved) await restoreSchedule(admin, group.id, baseline);
      } finally {
        // A recarga pode ter materializado a próxima partida enquanto a agenda estava ativa.
        await removeMatchesCreatedAfter(admin, group.id, activeBefore);
        await admin.dispose();
      }
    }
  });

  test('REGISTRATION-OPENINGS-02 agenda recusa avulsos antes dos mensalistas sem alterar a configuração', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const activeBefore = await activeMatchIds(admin, group.id);
    try {
      const before = await getJson<Schedule>(admin, `/api/groups/${group.id}/registration-schedule`);

      await login(page, adminPhone);
      await page.goto('/admin/aberturas');
      await expect(page.getByRole('button', { name: 'Abertura automática' })).toBeVisible();

      // Mensalistas na quarta e avulsos na terça: a janela geral começaria antes da prioritária.
      await fillSchedule(page, {
        monthlyDay: 3,
        monthlyTime: '12:00',
        casualDay: 2,
        casualTime: '12:00',
        matchDay: 4,
        matchTime: '20:00',
      });
      // Local é pré-requisito do formulário e não depende do cenário 01 ter salvado a agenda.
      await page.getByLabel('Local', { exact: true }).fill('Arena da agenda');

      const responsePromise = page.waitForResponse(
        (response) => response.url().includes('/registration-schedule') && response.request().method() === 'PUT',
      );
      await page.getByRole('button', { name: 'Salvar configuração' }).click();
      const response = await responsePromise;

      expect(response.status()).toBe(400);
      expect((await response.json() as { code?: string }).code).toBe('invalid_registration_windows');
      await expect(page.locator('p[role="alert"]')).toHaveText(
        'Os mensalistas abrem antes dos avulsos, e os dois antes do início da partida.',
      );

      const after = await getJson<Schedule>(admin, `/api/groups/${group.id}/registration-schedule`);
      expect(persistedSchedule(after)).toEqual(persistedSchedule(before));
    } finally {
      await removeMatchesCreatedAfter(admin, group.id, activeBefore);
      await admin.dispose();
    }
  });

  test('REGISTRATION-OPENINGS-03 agenda recusa abertura dos avulsos depois do início e mantém o que estava salvo', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const activeBefore = await activeMatchIds(admin, group.id);
    try {
      const before = await getJson<Schedule>(admin, `/api/groups/${group.id}/registration-schedule`);

      await login(page, adminPhone);
      await page.goto('/admin/aberturas');
      await expect(page.getByRole('button', { name: 'Abertura automática' })).toBeVisible();

      // Partida na quinta 20:00 e avulsos abrindo na sexta 12:00.
      await fillSchedule(page, {
        monthlyDay: 2,
        monthlyTime: '12:00',
        casualDay: 5,
        casualTime: '12:00',
        matchDay: 4,
        matchTime: '20:00',
      });
      await page.getByLabel('Local', { exact: true }).fill('Arena da agenda');

      const responsePromise = page.waitForResponse(
        (response) => response.url().includes('/registration-schedule') && response.request().method() === 'PUT',
      );
      await page.getByRole('button', { name: 'Salvar configuração' }).click();
      const response = await responsePromise;

      expect(response.status()).toBe(400);
      expect((await response.json() as { code?: string }).code).toBe('invalid_registration_windows');
      await expect(page.locator('p[role="alert"]')).toHaveText(
        'Os mensalistas abrem antes dos avulsos, e os dois antes do início da partida.',
      );

      const after = await getJson<Schedule>(admin, `/api/groups/${group.id}/registration-schedule`);
      expect(persistedSchedule(after)).toEqual(persistedSchedule(before));
    } finally {
      await removeMatchesCreatedAfter(admin, group.id, activeBefore);
      await admin.dispose();
    }
  });

  test('REGISTRATION-OPENINGS-08 abrir agora antecipa as janelas, registra auditoria e libera a entrada', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const player = await playerClient('Abertura Agora Jogador');
    const activeBefore = await activeMatchIds(admin, group.id);
    try {
      const created = await createOpenMatch(admin, group.id, 'Abertura agora integrada', 120, 14);
      const upcoming = await getJson<MatchDetail>(admin, `/api/matches/upcoming?groupId=${group.id}`);
      expect(upcoming.match.id).toBe(created.id);

      await login(page, adminPhone);
      await page.goto('/admin/aberturas');
      const openNow = page.getByRole('button', { name: 'Abrir agora' });
      await expect(openNow).toBeEnabled();
      await openNow.click();

      const dialog = page.getByRole('alertdialog');
      await expect(dialog.getByRole('heading', { name: 'Abrir a lista agora?' })).toBeVisible();
      await expect(dialog.getByText(/Mensalistas e avulsos conseguem entrar a partir de agora/)).toBeVisible();

      const responsePromise = page.waitForResponse(
        (response) => response.url().includes(`/api/matches/${created.id}/open-now`) && response.request().method() === 'POST',
      );
      await dialog.getByRole('button', { name: 'Abrir agora' }).click();
      const response = await responsePromise;
      await requireOk(response, 'Abrir agora');
      await expect(dialog).toHaveCount(0);

      const detail = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      const monthly = Date.parse(detail.registrationWindows.monthlyOpensAt!);
      const casual = Date.parse(detail.registrationWindows.casualOpensAt!);
      expect(detail.registrationWindows.isConfigured).toBe(true);
      expect(monthly).toBeLessThan(casual);
      expect(casual).toBeLessThanOrEqual(Date.now() + 5_000);

      const audit = await getJson<Array<{ action: string; reason: string }>>(
        admin,
        `/api/matches/${created.id}/waitlist/audit`,
      );
      expect(
        audit.some(
          (entry) => entry.action === 'MatchRegistrationWindowsUpdated' && entry.reason === 'Abrir agora pela tela de aberturas',
        ),
      ).toBe(true);

      const playerMe = await meOf(player.client);
      await page.context().clearCookies();
      await login(page, player.phone);
      await page.goto('/partida');
      await expect(page.getByRole('heading', { name: created.title, exact: true })).toBeVisible();

      const join = page.getByRole('button', { name: 'Entrar na lista', exact: true });
      await expect(join).toBeEnabled();
      await join.click();
      await expect(page.locator('p').filter({ hasText: 'Inscrição registrada.' })).toBeVisible();

      const joined = await getJson<MatchDetail>(player.client, `/api/matches/${created.id}`);
      expect(joined.myStatus).toBe('Confirmed');
      expect(joined.confirmed.some((registration) => registration.playerProfileId === playerMe.playerProfileId)).toBe(true);
      expect(joined.match.confirmedCount).toBe(1);
    } finally {
      await removeMatchesCreatedAfter(admin, group.id, activeBefore);
      await player.client.dispose();
      await admin.dispose();
    }
  });

  test('INT-OPENINGS-03 elegibilidade mensalista/avulso: admin torna mensalista e a web reflete a janela', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const monthly = await playerClient('Elegibilidade Mensalista');
    const casual = await playerClient('Elegibilidade Avulso');
    const activeBefore = await activeMatchIds(admin, group.id);
    try {
      const created = await createOpenMatch(admin, group.id, 'Elegibilidade integrada', 100, 5);
      const now = Date.now();
      await setWindows(
        admin,
        created.id,
        new Date(now - 60 * 60_000).toISOString(),
        new Date(now + 60 * 60_000).toISOString(),
      );

      const monthlyMe = await meOf(monthly.client);

      // O vínculo de mensalista nasce na tela Elenco & Notas.
      await login(page, adminPhone);
      await page.goto('/admin/elenco');
      await page.locator('#busca-elenco').fill(monthly.name);
      const card = page.getByRole('listitem').filter({
        has: page.getByRole('heading', { name: monthly.name, exact: true }),
      });
      await expect(card).toHaveCount(1);
      await card.getByRole('button', { name: 'Editar' }).click();
      await card.getByRole('button', { name: 'Tornar mensalista' }).click();
      await expect(card.getByText('Agora é mensalista. Confira a cobrança em Mensalidades.')).toBeVisible();

      const members = await getJson<Array<{ playerProfileId: string; status: string }>>(
        admin,
        `/api/groups/${group.id}/memberships`,
      );
      expect(members.some((member) => member.playerProfileId === monthlyMe.playerProfileId && member.status === 'Active')).toBe(true);

      // Mensalista entra na janela prioritária.
      await page.context().clearCookies();
      await login(page, monthly.phone);
      await page.goto('/partida');
      await expect(page.getByRole('heading', { name: created.title, exact: true })).toBeVisible();
      const monthlyDetail = await getJson<MatchDetail>(monthly.client, `/api/matches/${created.id}`);
      expect(monthlyDetail.registrationWindows.myEligibility).toBe('Monthly');
      expect(monthlyDetail.registrationWindows.canJoinNow).toBe(true);

      const monthlyJoin = page.getByRole('button', { name: 'Entrar na lista', exact: true });
      await expect(monthlyJoin).toBeEnabled();
      await monthlyJoin.click();
      await expect(page.locator('p').filter({ hasText: 'Inscrição registrada.' })).toBeVisible();

      // Avulso vê a janela fechada, a web desabilita a entrada e a API recusa.
      await page.context().clearCookies();
      await login(page, casual.phone);
      await page.goto('/partida');
      await expect(page.getByRole('heading', { name: created.title, exact: true })).toBeVisible();
      await expect(page.getByText(/A inscrição de diaristas abre em/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Entrar na lista', exact: true })).toBeDisabled();

      const casualDetail = await getJson<MatchDetail>(casual.client, `/api/matches/${created.id}`);
      expect(casualDetail.registrationWindows.myEligibility).toBe('Casual');
      expect(casualDetail.registrationWindows.canJoinNow).toBe(false);
      expect(casualDetail.registrationWindows.reasonCode).toBe('CASUAL_WINDOW_NOT_OPEN');
      expect(casualDetail.myStatus).toBeNull();

      const rejected = await casual.client.post(`/api/matches/${created.id}/join`);
      expect(rejected.status()).toBe(422);
      expect((await rejected.json() as { code?: string }).code).toBe('casual_window_not_open');

      const afterRejection = await getJson<MatchDetail>(casual.client, `/api/matches/${created.id}`);
      expect(afterRejection.myStatus).toBeNull();
      expect(afterRejection.match.confirmedCount).toBe(1);

      const adminDetail = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(adminDetail.match.confirmedCount).toBe(1);
      expect(adminDetail.confirmed[0].playerProfileId).toBe(monthlyMe.playerProfileId);
      expect(adminDetail.confirmed[0].priorityClass).toBe('Monthly');
    } finally {
      await removeMatchesCreatedAfter(admin, group.id, activeBefore);
      await casual.client.dispose();
      await monthly.client.dispose();
      await admin.dispose();
    }
  });

  test('REGISTRATION-OPENINGS-09 / DOM-01 limite de 2 vagas manda o excedente para a fila e a corrida não ultrapassa a capacidade', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const first = await playerClient('Última Vaga Um');
    const second = await playerClient('Última Vaga Dois');
    const third = await playerClient('Última Vaga Três');
    const activeBefore = await activeMatchIds(admin, group.id);
    try {
      const created = await createOpenMatch(admin, group.id, 'Última vaga integrada', 80, 2);
      const now = Date.now();
      await setWindows(
        admin,
        created.id,
        new Date(now - 2 * 60 * 60_000).toISOString(),
        new Date(now - 60 * 60_000).toISOString(),
      );

      const enter = async (phone: string) => {
        await page.context().clearCookies();
        await login(page, phone);
        await page.goto('/partida');
        await expect(page.getByRole('heading', { name: created.title, exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Entrar na lista', exact: true }).click();
        await expect(page.locator('p').filter({ hasText: 'Inscrição registrada.' })).toBeVisible();
      };

      await enter(first.phone);
      await expect(page.getByText('1/2 vagas · fila 0', { exact: true })).toBeVisible();
      await expect(page.getByText('Você está na lista de linha · Avulso', { exact: true })).toBeVisible();

      await enter(second.phone);
      await expect(page.getByText('2/2 vagas · fila 0', { exact: true })).toBeVisible();

      await enter(third.phone);
      await expect(page.getByText('Na fila · 1º', { exact: true })).toBeVisible();
      await expect(page.getByText('2/2 vagas · fila 1', { exact: true })).toBeVisible();

      const thirdMe = await meOf(third.client);
      const detail = await getJson<MatchDetail>(admin, `/api/matches/${created.id}`);
      expect(detail.match.confirmedCount).toBe(2);
      expect(detail.match.playerLimit).toBe(2);
      expect(detail.match.spotsRemaining).toBe(0);
      expect(detail.confirmed).toHaveLength(2);
      expect(detail.waitlist).toHaveLength(1);
      expect(detail.waitlist[0].playerProfileId).toBe(thirdMe.playerProfileId);
      expect(detail.waitlist[0].waitlistPosition).toBe(1);

      // Dois jogadores disputam a última vaga ao mesmo tempo (API real, mesmo banco).
      const race = await createOpenMatch(admin, group.id, 'Disputa da última vaga', 70, 2);
      await setWindows(
        admin,
        race.id,
        new Date(now - 2 * 60 * 60_000).toISOString(),
        new Date(now - 60 * 60_000).toISOString(),
      );
      const anchor = await playerClient('Disputa Âncora');
      const contenderA = await playerClient('Disputa Um');
      const contenderB = await playerClient('Disputa Dois');
      try {
        const anchorMe = await meOf(anchor.client);
        const contenderAMe = await meOf(contenderA.client);
        const contenderBMe = await meOf(contenderB.client);
        await joinViaApi(anchor.client, race.id);

        const [responseA, responseB] = await Promise.all([
          contenderA.client.post(`/api/matches/${race.id}/join`),
          contenderB.client.post(`/api/matches/${race.id}/join`),
        ]);
        const statuses = [responseA.status(), responseB.status()];
        expect(statuses.every((status) => status === 200 || status === 409), `status da corrida: ${statuses.join(' / ')}`).toBe(true);

        // Capacidade comprovada já antes de qualquer repetição: um 409 não pode ter duplicado a vaga.
        const beforeRetry = await getJson<MatchDetail>(admin, `/api/matches/${race.id}`);
        expect(beforeRetry.match.confirmedCount).toBeLessThanOrEqual(beforeRetry.match.playerLimit);
        expect(beforeRetry.confirmed.length).toBe(beforeRetry.match.confirmedCount);
        expect(beforeRetry.confirmed).toHaveLength(2);

        // Se o conflito de versão recusou um dos lados, a repetição entra na fila: a vaga nunca é duplicada.
        for (const [response, client] of [
          [responseA, contenderA.client],
          [responseB, contenderB.client],
        ] as const) {
          if (!response.ok()) await joinViaApi(client, race.id);
        }

        const finalDetail = await getJson<MatchDetail>(admin, `/api/matches/${race.id}`);
        expect(finalDetail.match.confirmedCount).toBe(2);
        expect(finalDetail.match.playerLimit).toBe(2);
        expect(finalDetail.confirmed).toHaveLength(2);
        expect(finalDetail.waitlist).toHaveLength(1);
        expect(finalDetail.confirmed.some((registration) => registration.playerProfileId === anchorMe.playerProfileId)).toBe(true);
        const contenders = finalDetail.confirmed
          .concat(finalDetail.waitlist)
          .map((registration) => registration.playerProfileId)
          .filter((id) => id === contenderAMe.playerProfileId || id === contenderBMe.playerProfileId);
        expect(contenders).toHaveLength(2);
        expect(new Set(contenders).size).toBe(2);
      } finally {
        await contenderB.client.dispose();
        await contenderA.client.dispose();
        await anchor.client.dispose();
      }
    } finally {
      await removeMatchesCreatedAfter(admin, group.id, activeBefore);
      await third.client.dispose();
      await second.client.dispose();
      await first.client.dispose();
      await admin.dispose();
    }
  });

  test('MATCH-REGISTRATION-UI-01 lista fechada preserva o elenco, esconde a saída e recusa a desistência', async ({ page }) => {
    const admin = await adminClient();
    const group = await groupOf(admin);
    const confirmedOne = await playerClient('Lista Fechada Um');
    const confirmedTwo = await playerClient('Lista Fechada Dois');
    const observer = await playerClient('Lista Fechada Observador');
    const activeBefore = await activeMatchIds(admin, group.id);
    try {
      const created = await createOpenMatch(admin, group.id, 'Lista fechada integrada', 60, 2);
      const now = Date.now();
      await setWindows(
        admin,
        created.id,
        new Date(now - 2 * 60 * 60_000).toISOString(),
        new Date(now - 60 * 60_000).toISOString(),
      );
      await joinViaApi(confirmedOne.client, created.id);
      await joinViaApi(confirmedTwo.client, created.id);

      for (const status of ['RegistrationClosed', 'Drawn', 'InProgress']) {
        const transition = await admin.post(`/api/matches/${created.id}/transition`, { data: { status } });
        await requireOk(transition, `Transição para ${status}`);
      }

      const before = await getJson<MatchDetail>(confirmedOne.client, `/api/matches/${created.id}`);
      expect(before.match.status).toBe('InProgress');
      expect(before.myStatus).toBe('Confirmed');
      expect(before.match.confirmedCount).toBe(2);

      await login(page, confirmedOne.phone);
      await page.goto('/partida');
      await expect(page.getByRole('heading', { name: created.title, exact: true })).toBeVisible();
      await expect(page.getByText('Elenco fechado após o início. Não vai jogar? Avise o admin.')).toBeVisible();
      await expect(page.getByText('Você está na lista de linha · Avulso', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Sair da lista' })).toHaveCount(0);

      const leave = await confirmedOne.client.post(`/api/matches/${created.id}/leave`);
      expect(leave.status()).toBe(400);
      expect((await leave.json() as { detail?: string }).detail).toMatch(/A partida já começou/);
      const after = await getJson<MatchDetail>(confirmedOne.client, `/api/matches/${created.id}`);
      expect(after.myStatus).toBe('Confirmed');
      expect(after.match.confirmedCount).toBe(2);
      expect(after.confirmed).toHaveLength(2);

      // Quem não está na lista vê a inscrição fechada na web e na API.
      await page.context().clearCookies();
      await login(page, observer.phone);
      await page.goto('/partida');
      await expect(page.getByRole('heading', { name: created.title, exact: true })).toBeVisible();
      await expect(page.getByText('As inscrições estão fechadas.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Entrar na lista', exact: true })).toBeDisabled();

      const observerDetail = await getJson<MatchDetail>(observer.client, `/api/matches/${created.id}`);
      expect(observerDetail.myStatus).toBeNull();
      expect(observerDetail.registrationWindows.canJoinNow).toBe(false);
      expect(observerDetail.registrationWindows.reasonCode).toBe('STATUS_CLOSED');
      expect(observerDetail.match.confirmedCount).toBe(2);
    } finally {
      await removeMatchesCreatedAfter(admin, group.id, activeBefore);
      await observer.client.dispose();
      await confirmedTwo.client.dispose();
      await confirmedOne.client.dispose();
      await admin.dispose();
    }
  });
});
