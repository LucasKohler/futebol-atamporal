import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { adminClient, adminPhone, playerClient, testPassword } from './fixtures';

/**
 * Home e navegação (task 2.5): etapas do card da Home do jogador, estado sem partida,
 * confirmação/saída pela Home, diária depois do fechamento, barra inferior, trilha do
 * admin e central de avisos. Tudo contra web + API reais sobre SQLite isolado; as
 * fixtures preparam jogadores, partidas e avisos por endpoints existentes e as ações
 * observadas passam pela web. Nenhum `page.route` de `/api/*` é usado.
 *
 * Divergências com a spec vigente ficam registradas em `coverage.md` em vez de
 * alterar código de produto nesta task.
 */

type Group = { id: string; timeZoneId: string };

type MatchDetail = {
  match: {
    id: string;
    title: string | null;
    startsAt: string;
    location: string;
    status: string;
    playerLimit: number;
    confirmedCount: number;
    waitlistCount: number;
    spotsRemaining: number;
  };
  myStatus: string | null;
  myWaitlistPosition: number | null;
  version: number;
  leaveFineAmount: number | null;
  registrationWindows: {
    isConfigured: boolean;
    monthlyOpensAt: string | null;
    casualOpensAt: string | null;
    myEligibility: string;
    canJoinNow: boolean;
    myOpensAt: string | null;
    reasonCode: string | null;
  };
};

type Me = {
  playerProfileId: string;
};

type SeasonStats = {
  rounds: Array<{ matchId: string; localDate: string }>;
  players: Array<{ playerProfileId: string; roundsPlayed: number; goals: number }>;
  monthScorers: Array<{ playerProfileId: string; position: number; goals: number }>;
};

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

type MatchCreated = {
  id: string;
  groupId: string;
  title: string;
  startsAt: string;
};

type DrawTeam = {
  id: string;
  name: string;
  color: string | null;
  sortOrder: number;
  members: Array<{ playerProfileId: string; displayName: string; role: string }>;
};

type Draw = {
  id: string;
  matchId: string;
  status: string;
  blockers: string[];
  warnings: string[];
  teams: DrawTeam[];
};

type NotificationItem = {
  id: string;
  category: string;
  title: string;
  body: string;
  actionUrl: string;
  matchId: string | null;
  createdAt: string;
  readAt: string | null;
};

type MyNotifications = {
  items: NotificationItem[];
  unreadCount: number;
};

type Fee = {
  matchFeeId: string | null;
  matchId: string;
  matchTitle: string;
  startsAt: string;
  location: string;
  amount: number;
  status: string;
  dueAt: string | null;
};

type MyPayments = {
  matchDays: Fee[];
};

type PlayerHandle = {
  client: APIRequestContext;
  phone: string;
  name: string;
};

type ApiResponseLike = {
  ok(): boolean;
  status(): number;
  text(): Promise<string>;
};

const scheduleRestoreLocation = 'Arena da Home restaurada pelo teste de integração';
const fineDialogText = /Sair agora gera multa de R\$\s*15,00\./;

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

async function getSchedule(client: APIRequestContext, groupId: string): Promise<Schedule> {
  return getJson<Schedule>(client, `/api/groups/${groupId}/registration-schedule`);
}

/** Campos aceitos no PUT da agenda; local vazio da semente vira um local inerte. */
function scheduleBody(schedule: Schedule) {
  return {
    enabled: schedule.enabled,
    matchDay: schedule.matchDay,
    matchTime: schedule.matchTime,
    location: schedule.location.trim() ? schedule.location : scheduleRestoreLocation,
    title: schedule.title,
    playerLimit: schedule.playerLimit,
    monthlyOpenDay: schedule.monthlyOpenDay,
    monthlyOpenTime: schedule.monthlyOpenTime,
    casualOpenDay: schedule.casualOpenDay,
    casualOpenTime: schedule.casualOpenTime,
    autoPromoteWaitlist: schedule.autoPromoteWaitlist,
    cancellationFineEnabled: schedule.cancellationFineEnabled,
    cancellationFineDeadline: schedule.cancellationFineDeadline,
    cancellationFineAmount: schedule.cancellationFineAmount,
  };
}

async function putSchedule(client: APIRequestContext, groupId: string, schedule: Schedule) {
  const response = await client.put(`/api/groups/${groupId}/registration-schedule`, { data: scheduleBody(schedule) });
  await requireOk(response, 'Salvar agenda da jornada da Home');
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

async function setRegistrationWindows(
  admin: APIRequestContext,
  matchId: string,
  monthlyOpensAt: string,
  casualOpensAt: string,
): Promise<MatchDetail> {
  const detail = await getJson<MatchDetail>(admin, `/api/matches/${matchId}`);
  const response = await admin.put(`/api/matches/${matchId}/registration-windows`, {
    data: {
      monthlyOpensAt,
      casualOpensAt,
      expectedVersion: detail.version,
      reason: 'Janela futura preparada pela jornada da Home.',
    },
  });
  await requireOk(response, 'Configurar janelas da Home');
  return response.json() as Promise<MatchDetail>;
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

async function gotoHome(page: Page) {
  await page.goto('/');
  await expect(page.locator('section[aria-label="Seu resumo"]')).toBeVisible({ timeout: 15_000 });
}

async function createOpenMatch(
  admin: APIRequestContext,
  groupId: string,
  title: string,
  startsAt: Date,
  playerLimit: number,
): Promise<MatchCreated> {
  const response = await admin.post('/api/matches', {
    data: {
      groupId,
      title,
      startsAt: startsAt.toISOString(),
      location: 'Arena da Home integrada',
      playerLimit,
      openRegistrations: true,
    },
  });
  await requireOk(response, 'Criar partida da Home');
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

async function createDrawnMatch(
  admin: APIRequestContext,
  groupId: string,
  title: string,
  startsAt: Date,
  players: PlayerHandle[],
  playerLimit = 10,
): Promise<{ match: MatchCreated; draw: Draw }> {
  const match = await createOpenMatch(admin, groupId, title, startsAt, playerLimit);
  for (const player of players) await joinViaApi(player.client, match.id);

  const draftResponse = await admin.post(`/api/matches/${match.id}/draw`, {
    data: { seed: `home-${match.id}` },
  });
  await requireOk(draftResponse, 'Sortear times da Home');
  const draft = await draftResponse.json() as Draw;
  expect(draft.blockers, 'sorteio sem bloqueios').toEqual([]);

  const confirmResponse = await admin.post(`/api/matches/${match.id}/draw/${draft.id}/confirm`);
  await requireOk(confirmResponse, 'Confirmar sorteio da Home');
  const draw = await confirmResponse.json() as Draw;
  expect(draw.status).toBe('Confirmed');
  expect(draw.teams).toHaveLength(3);

  return { match, draw };
}

/** Fecha a rodada pelo endpoint real; o fechamento lança a diária dos presentes. */
async function closeRound(admin: APIRequestContext, matchId: string, draw: Draw) {
  const [home, away] = draw.teams;
  const scorer = home.members[0].playerProfileId;
  const response = await admin.post(`/api/matches/${matchId}/result/round`, {
    data: {
      presence: [],
      games: [{ homeTeamId: home.id, awayTeamId: away.id, homeScore: 1, awayScore: 0, penaltyWinnerTeamId: null }],
      goals: [{ game: 1, playerProfileId: scorer, ownGoal: false }],
      bestPlayerProfileId: null,
      bestGoalkeeperProfileId: null,
      notes: 'Rodada fechada pela jornada de integração da Home.',
      reason: null,
    },
  });
  await requireOk(response, 'Fechar rodada da Home');
}

async function broadcast(admin: APIRequestContext, groupId: string, title: string, body: string, actionUrl = '/partida') {
  const response = await admin.post(`/api/groups/${groupId}/admin/notifications/broadcast`, {
    data: { audience: 'AllMembers', title, body, actionUrl },
  });
  await requireOk(response, 'Enviar aviso do admin');
  return response.json() as Promise<{ id: string; recipientCount: number }>;
}

async function notificationsOf(client: APIRequestContext, groupId: string): Promise<MyNotifications> {
  return getJson<MyNotifications>(client, `/api/notifications/me?groupId=${groupId}&limit=50`);
}

async function paymentsOf(client: APIRequestContext, groupId: string): Promise<MyPayments> {
  return getJson<MyPayments>(client, `/api/groups/${groupId}/my-payments`);
}

function feeFor(payments: MyPayments, matchId: string): Fee {
  const fee = payments.matchDays.find((item) => item.matchId === matchId);
  expect(fee, `diária da partida ${matchId}`).toBeTruthy();
  return fee!;
}

function shortDate(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone });
}

function localYearMonth(iso: string, timeZone: string): { year: number; month: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone })
      .formatToParts(new Date(iso))
      .map((part) => [part.type, part.value]),
  );
  return { year: Number(parts.year), month: Number(parts.month) };
}

function matchCard(page: Page, title: string) {
  return page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
}

test.describe('Home e navegação', () => {
  let suiteAdmin: APIRequestContext;
  let suiteGroup: Group;
  let originalSchedule: Schedule;
  let suiteSchedule: Schedule;
  let originalActiveMatches: string[];

  test.beforeAll(async () => {
    suiteAdmin = await adminClient();
    suiteGroup = await groupOf(suiteAdmin);
    originalSchedule = await getSchedule(suiteAdmin, suiteGroup.id);
    originalActiveMatches = await activeMatchIds(suiteAdmin, suiteGroup.id);

    // Etapas da Home são determinísticas: agenda desligada (não materializa partida na
    // leitura) e multa desligada por padrão. O estado original volta no afterAll.
    suiteSchedule = { ...originalSchedule, enabled: false, cancellationFineEnabled: false };
    await putSchedule(suiteAdmin, suiteGroup.id, suiteSchedule);
    suiteSchedule = await getSchedule(suiteAdmin, suiteGroup.id);
  });

  test.afterAll(async () => {
    try {
      await putSchedule(suiteAdmin, suiteGroup.id, originalSchedule);
      const restored = await getSchedule(suiteAdmin, suiteGroup.id);
      expect(restored.enabled, 'agenda restaurada').toBe(originalSchedule.enabled);
      expect(restored.cancellationFineEnabled, 'multa restaurada').toBe(originalSchedule.cancellationFineEnabled);
      expect(restored.cancellationFineDeadline, 'horário-limite restaurado').toBe(originalSchedule.cancellationFineDeadline);
      expect(restored.cancellationFineAmount, 'valor da multa restaurado').toBe(originalSchedule.cancellationFineAmount);
      if (originalSchedule.location.trim()) {
        expect(restored.location, 'local restaurado').toBe(originalSchedule.location);
      } else {
        expect(restored.location, 'local inerte da semente sem local').toBe(scheduleRestoreLocation);
      }
      expect(await activeMatchIds(suiteAdmin, suiteGroup.id), 'partidas ativas ao fim da suíte').toEqual(originalActiveMatches);
    } finally {
      await suiteAdmin.dispose();
    }
  });

  test('PLAYER-HOME-03 hero do jogador sem dados no mês mostra 0, 0/N e —', async ({ page }) => {
    const player = await playerClient('Home Sem Dados');
    try {
      const me = await meOf(player.client);
      const season = await getJson<SeasonStats>(player.client, `/api/groups/${suiteGroup.id}/season`);
      const totalRounds = season.rounds.length;
      const row = season.players.find((entry) => entry.playerProfileId === me.playerProfileId);
      expect(row?.roundsPlayed ?? 0, 'presenças do jogador novo').toBe(0);
      expect(row?.goals ?? 0, 'gols do jogador novo').toBe(0);
      expect(
        season.monthScorers.some((scorer) => scorer.playerProfileId === me.playerProfileId),
        'jogador novo sem posição na artilharia',
      ).toBe(false);

      await login(page, player.phone);
      await gotoHome(page);

      const hero = page.locator('section[aria-label="Seu resumo"]');
      await expect(hero.getByText('Jogador · Linha', { exact: true })).toBeVisible();

      const stats = hero.locator('dl > div');
      await expect(stats).toHaveCount(3);
      await expect(stats.nth(0).locator('dd')).toHaveText('0');
      await expect(stats.nth(0).locator('dt')).toHaveText('GOLS NO MÊS');
      await expect(stats.nth(1).locator('dd')).toHaveText(`0/${totalRounds}`);
      await expect(stats.nth(1).locator('dt')).toHaveText('PRESENÇAS');
      await expect(stats.nth(2).locator('dd')).toHaveText('—');
      await expect(stats.nth(2).locator('dt')).toHaveText('ARTILHARIA');
    } finally {
      await player.client.dispose();
    }
  });

  test('INT-HOME-01 Home sem próxima partida usa o estado da API real', async ({ page }) => {
    const player = await playerClient('Home Sem Partida');
    try {
      // A fixture de `fixtures.spec.ts` cancela a própria partida no finally; a API real
      // precisa responder 404 antes de a Home abrir, sem skip e sem tocar dados alheios.
      const upcoming = await suiteAdmin.get(`/api/matches/upcoming?groupId=${suiteGroup.id}`);
      expect(upcoming.status(), 'API real sem próxima partida').toBe(404);

      await login(page, player.phone);
      await gotoHome(page);

      await expect(
        page.getByText('Nenhuma lista aberta ainda. Você recebe um aviso quando o admin liberar.', { exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'Criar partida' })).toHaveCount(0);
    } finally {
      await player.client.dispose();
    }
  });

  test('PLAYER-HOME-05 / INT-HOME-02 Home com vaga livre oferece Confirmar presença e persiste após recarga', async ({ page }) => {
    const player = await playerClient('Home Vaga Livre');
    const activeBefore = await activeMatchIds(suiteAdmin, suiteGroup.id);
    try {
      const match = await createOpenMatch(
        suiteAdmin,
        suiteGroup.id,
        `Home vaga livre ${Date.now()}`,
        new Date(Date.now() + 1 * 24 * 60 * 60 * 1000),
        3,
      );

      await login(page, player.phone);
      await gotoHome(page);

      const card = matchCard(page, match.title);
      await expect(card.getByText('Inscrições abertas', { exact: true })).toBeVisible();
      await expect(card.getByText('0/3 vagas', { exact: true })).toBeVisible();
      await expect(card.getByRole('button', { name: 'Confirmar presença' })).toBeVisible();
      await expect(card.getByRole('link', { name: 'Ver lista' })).toBeVisible();

      const joinResponse = page.waitForResponse(
        (response) => response.url().includes(`/api/matches/${match.id}/join`) && response.request().method() === 'POST',
      );
      await card.getByRole('button', { name: 'Confirmar presença' }).click();
      await requireOk(await joinResponse, 'Confirmar presença pela Home');

      await expect(card.getByText(/Você está\s+Confirmado/)).toBeVisible();
      await expect(card.getByText('1/3 vagas', { exact: true })).toBeVisible();
      await expect(card.getByRole('link', { name: 'Ver lista e fila' })).toBeVisible();
      await expect(card.getByRole('button', { name: 'Sair da lista' })).toBeVisible();

      await page.reload();
      await expect(page.locator('section[aria-label="Seu resumo"]')).toBeVisible();
      const reloaded = matchCard(page, match.title);
      await expect(reloaded.getByText(/Você está\s+Confirmado/)).toBeVisible();
      await expect(reloaded.getByRole('link', { name: 'Ver lista e fila' })).toBeVisible();

      const detail = await getJson<MatchDetail>(player.client, `/api/matches/${match.id}`);
      expect(detail.myStatus).toBe('Confirmed');
      expect(detail.match.confirmedCount).toBe(1);
      expect(detail.match.spotsRemaining).toBe(2);
    } finally {
      await removeMatchesCreatedAfter(suiteAdmin, suiteGroup.id, activeBefore);
      await player.client.dispose();
    }
  });

  test('PLAYER-HOME-05 / INT-HOME-03 Home sem vaga oferece Entrar na fila e mostra a posição real', async ({ page }) => {
    const player = await playerClient('Home Fila Alvo');
    const confirmedOne = await playerClient('Home Fila Confirmado Um');
    const confirmedTwo = await playerClient('Home Fila Confirmado Dois');
    const activeBefore = await activeMatchIds(suiteAdmin, suiteGroup.id);
    try {
      const match = await createOpenMatch(
        suiteAdmin,
        suiteGroup.id,
        `Home lista cheia ${Date.now()}`,
        new Date(Date.now() + 1 * 24 * 60 * 60 * 1000),
        2,
      );
      await joinViaApi(confirmedOne.client, match.id);
      await joinViaApi(confirmedTwo.client, match.id);

      await login(page, player.phone);
      await gotoHome(page);

      const card = matchCard(page, match.title);
      await expect(card.getByText('2/2 vagas', { exact: true })).toBeVisible();
      await expect(card.getByRole('button', { name: 'Entrar na fila' })).toBeVisible();

      const joinResponse = page.waitForResponse(
        (response) => response.url().includes(`/api/matches/${match.id}/join`) && response.request().method() === 'POST',
      );
      await card.getByRole('button', { name: 'Entrar na fila' }).click();
      await requireOk(await joinResponse, 'Entrar na fila pela Home');

      await expect(card.getByText(/Na fila · posição #1/)).toBeVisible();
      await expect(card.getByText('2/2 vagas', { exact: true })).toBeVisible();
      await expect(card.getByText('1 na fila', { exact: true })).toBeVisible();
      await expect(card.getByRole('button', { name: 'Sair da lista' })).toBeVisible();

      await page.reload();
      await expect(page.locator('section[aria-label="Seu resumo"]')).toBeVisible();
      const reloaded = matchCard(page, match.title);
      await expect(reloaded.getByText(/Na fila · posição #1/)).toBeVisible();

      const detail = await getJson<MatchDetail>(player.client, `/api/matches/${match.id}`);
      expect(detail.myStatus).toBe('Waitlisted');
      expect(detail.myWaitlistPosition).toBe(1);
      expect(detail.match.confirmedCount).toBe(2);
      expect(detail.match.waitlistCount).toBe(1);
    } finally {
      await removeMatchesCreatedAfter(suiteAdmin, suiteGroup.id, activeBefore);
      await confirmedTwo.client.dispose();
      await confirmedOne.client.dispose();
      await player.client.dispose();
    }
  });

  test('PLAYER-HOME-04 / INT-HOME-04 Home com inscrição aberta e confirmado mostra o estado da API e o link da lista', async ({ page }) => {
    const player = await playerClient('Home Confirmado');
    const activeBefore = await activeMatchIds(suiteAdmin, suiteGroup.id);
    try {
      const match = await createOpenMatch(
        suiteAdmin,
        suiteGroup.id,
        `Home confirmado ${Date.now()}`,
        new Date(Date.now() + 1 * 24 * 60 * 60 * 1000),
        4,
      );
      await joinViaApi(player.client, match.id);

      await login(page, player.phone);
      await gotoHome(page);

      const card = matchCard(page, match.title);
      await expect(card.getByText('Inscrições abertas', { exact: true })).toBeVisible();
      await expect(card.getByText('1/4 vagas', { exact: true })).toBeVisible();
      await expect(card.getByText(/Você está\s+Confirmado/)).toBeVisible();
      await expect(card.getByRole('link', { name: 'Ver lista e fila' })).toBeVisible();
      await expect(card.getByRole('button', { name: 'Sair da lista' })).toBeVisible();

      await card.getByRole('link', { name: 'Ver lista e fila' }).click();
      await expect(page).toHaveURL(/\/partida$/);
      await expect(page.getByRole('heading', { name: match.title, exact: true })).toBeVisible();
    } finally {
      await removeMatchesCreatedAfter(suiteAdmin, suiteGroup.id, activeBefore);
      await player.client.dispose();
    }
  });

  test('PLAYER-HOME-10 / INT-HOME-05 Home sem multa explica o prazo e registra a saída pela web', async ({ page }) => {
    const player = await playerClient('Home Saida Sem Multa');
    const activeBefore = await activeMatchIds(suiteAdmin, suiteGroup.id);
    try {
      const match = await createOpenMatch(
        suiteAdmin,
        suiteGroup.id,
        `Home saída sem multa ${Date.now()}`,
        new Date(Date.now() + 1 * 24 * 60 * 60 * 1000),
        6,
      );
      await joinViaApi(player.client, match.id);

      await login(page, player.phone);
      await gotoHome(page);

      const card = matchCard(page, match.title);
      await card.getByRole('button', { name: 'Sair da lista' }).click();

      const dialog = page.getByRole('alertdialog');
      await expect(dialog.getByRole('heading', { name: 'Sair da lista?' })).toBeVisible();
      await expect(dialog.getByText('Sua vaga vai para o primeiro da fila de espera.', { exact: true })).toBeVisible();
      await expect(dialog.getByText('Cancelamentos dentro do prazo não geram multa.', { exact: true })).toBeVisible();
      await expect(dialog.getByText(/Sair agora gera multa/)).toHaveCount(0);

      const leaveResponse = page.waitForResponse(
        (response) => response.url().includes(`/api/matches/${match.id}/leave`) && response.request().method() === 'POST',
      );
      await dialog.getByRole('button', { name: 'Confirmar saída' }).click();
      await requireOk(await leaveResponse, 'Sair da lista pela Home');

      await expect(card.getByRole('button', { name: 'Confirmar presença' })).toBeVisible();
      await expect(card.getByRole('button', { name: 'Sair da lista' })).toHaveCount(0);

      const detail = await getJson<MatchDetail>(player.client, `/api/matches/${match.id}`);
      expect(detail.myStatus).toBeNull();
      expect(detail.match.confirmedCount).toBe(0);
    } finally {
      await removeMatchesCreatedAfter(suiteAdmin, suiteGroup.id, activeBefore);
      await player.client.dispose();
    }
  });

  test('PLAYER-HOME-11 / INT-HOME-06 Home com multa mostra o valor antes de confirmar a saída', async ({ page }) => {
    const player = await playerClient('Home Saida Com Multa');
    const activeBefore = await activeMatchIds(suiteAdmin, suiteGroup.id);
    const scheduleBefore = await getSchedule(suiteAdmin, suiteGroup.id);
    try {
      await putSchedule(suiteAdmin, suiteGroup.id, {
        ...scheduleBefore,
        enabled: false,
        cancellationFineEnabled: true,
        cancellationFineDeadline: '00:00',
        cancellationFineAmount: 15,
      });

      // Partida no dia local de hoje: o horário-limite 00:00 já passou, então a multa vale.
      const match = await createOpenMatch(
        suiteAdmin,
        suiteGroup.id,
        `Home saída com multa ${Date.now()}`,
        new Date(),
        6,
      );
      await joinViaApi(player.client, match.id);

      const detail = await getJson<MatchDetail>(player.client, `/api/matches/${match.id}`);
      expect(detail.leaveFineAmount).toBe(15);

      await login(page, player.phone);
      await gotoHome(page);

      const card = matchCard(page, match.title);
      await card.getByRole('button', { name: 'Sair da lista' }).click();

      const dialog = page.getByRole('alertdialog');
      await expect(dialog.getByRole('heading', { name: 'Sair da lista?' })).toBeVisible();
      await expect(dialog.getByText(fineDialogText)).toBeVisible();
      await expect(dialog.getByText('Sua vaga vai para o primeiro da fila de espera.', { exact: true })).toBeVisible();

      await dialog.getByRole('button', { name: 'Manter minha vaga' }).click();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(card.getByText(/Você está\s+Confirmado/)).toBeVisible();

      const stillConfirmed = await getJson<MatchDetail>(player.client, `/api/matches/${match.id}`);
      expect(stillConfirmed.myStatus).toBe('Confirmed');
    } finally {
      await putSchedule(suiteAdmin, suiteGroup.id, scheduleBefore);
      await removeMatchesCreatedAfter(suiteAdmin, suiteGroup.id, activeBefore);
      await player.client.dispose();
    }
  });

  test('PLAYER-HOME-12 promoção real da fila dispara o brilho ao voltar para a Home', async ({ page }) => {
    const player = await playerClient('Home Promovido');
    const confirmedOne = await playerClient('Home Promocao Confirmado Um');
    const confirmedTwo = await playerClient('Home Promocao Confirmado Dois');
    const activeBefore = await activeMatchIds(suiteAdmin, suiteGroup.id);
    const scheduleBefore = await getSchedule(suiteAdmin, suiteGroup.id);
    try {
      await putSchedule(suiteAdmin, suiteGroup.id, {
        ...scheduleBefore,
        enabled: false,
        autoPromoteWaitlist: true,
      });

      const match = await createOpenMatch(
        suiteAdmin,
        suiteGroup.id,
        `Home promoção ${Date.now()}`,
        new Date(Date.now() + 1 * 24 * 60 * 60 * 1000),
        2,
      );
      await joinViaApi(confirmedOne.client, match.id);
      await joinViaApi(confirmedTwo.client, match.id);
      const queued = await joinViaApi(player.client, match.id);
      expect(queued.myStatus).toBe('Waitlisted');

      // A janela casual fica no futuro depois de a pessoa já estar na fila. A Home
      // montada registra o refresh real de `useRegistrationWindowRefresh`.
      const monthly = new Date(Date.now() - 60 * 60 * 1000);
      const casual = new Date(Date.now() + 2 * 60 * 1000);
      await setRegistrationWindows(suiteAdmin, match.id, monthly.toISOString(), casual.toISOString());

      const detail = await getJson<MatchDetail>(player.client, `/api/matches/${match.id}`);
      expect(detail.myStatus).toBe('Waitlisted');
      expect(detail.registrationWindows.myOpensAt, 'abertura futura do jogador').toBeTruthy();
      expect(Date.parse(detail.registrationWindows.myOpensAt!), 'janela ainda futura').toBeGreaterThan(Date.now());

      await login(page, player.phone);
      await gotoHome(page);
      const card = matchCard(page, match.title);
      await expect(card.getByText(/Na fila · posição #1/)).toBeVisible();

      // Primeiro retorno: prova que o listener de visibilitychange está ativo e
      // recarrega o detalhe real da partida.
      const firstRefresh = page.waitForResponse(
        (response) => response.url().includes(`/api/matches/${match.id}`) && response.request().method() === 'GET',
      );
      expect(await page.evaluate(() => document.visibilityState)).toBe('visible');
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await requireOk(await firstRefresh, 'Atualizar a Home pela janela futura');
      await expect(card.getByText(/Na fila · posição #1/)).toBeVisible();

      // Operação normal: um confirmado sai e a promoção automática sobe o 1º da fila.
      await leaveViaApi(confirmedOne.client, match.id);
      const promoted = await getJson<MatchDetail>(player.client, `/api/matches/${match.id}`);
      expect(promoted.myStatus).toBe('Confirmed');
      expect(promoted.myWaitlistPosition).toBeNull();
      const notices = await notificationsOf(player.client, suiteGroup.id);
      expect(
        notices.items.some((item) => item.category === 'WaitlistPromoted' && item.matchId === match.id),
        'aviso real de promoção da fila',
      ).toBe(true);

      // Segundo retorno pela mesma via real: a Home troca o selo e aplica o brilho.
      const secondRefresh = page.waitForResponse(
        (response) => response.url().includes(`/api/matches/${match.id}`) && response.request().method() === 'GET',
      );
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await requireOk(await secondRefresh, 'Atualizar a Home após a promoção');
      await expect(card.getByText(/Você está\s+Confirmado/)).toBeVisible();
      await expect(card.locator('section[data-tone]')).toHaveClass(/fa-promote-glow/);
    } finally {
      await putSchedule(suiteAdmin, suiteGroup.id, scheduleBefore);
      await removeMatchesCreatedAfter(suiteAdmin, suiteGroup.id, activeBefore);
      await confirmedTwo.client.dispose();
      await confirmedOne.client.dispose();
      await player.client.dispose();
    }
  });

  test('PLAYER-HOME-06 / PLAYER-HOME-09 / INT-HOME-07 Home em dia de jogo usa o estado real e não cobra diária antes do fechamento', async ({ page }) => {
    const player = await playerClient('Home Dia De Jogo');
    const fillerOne = await playerClient('Home Dia Filler Um');
    const fillerTwo = await playerClient('Home Dia Filler Dois');
    const activeBefore = await activeMatchIds(suiteAdmin, suiteGroup.id);
    try {
      const { match } = await createDrawnMatch(
        suiteAdmin,
        suiteGroup.id,
        `Home dia de jogo ${Date.now()}`,
        new Date(Date.now() + 1 * 24 * 60 * 60 * 1000),
        [player, fillerOne, fillerTwo],
      );

      const transition = await suiteAdmin.post(`/api/matches/${match.id}/transition`, { data: { status: 'InProgress' } });
      await requireOk(transition, 'Iniciar partida da Home');

      await login(page, player.phone);
      await gotoHome(page);

      const card = matchCard(page, match.title);
      await expect(card.getByText('Dia de jogo · ao vivo', { exact: true })).toBeVisible();
      await expect(card.getByText('3/10 vagas', { exact: true })).toBeVisible();
      await expect(card.getByText(/A pelada está rolando\./)).toBeVisible();
      await expect(card.getByText(/Você está Confirmado/)).toBeVisible();
      await expect(card.getByRole('link', { name: 'Ver time e placar' })).toBeVisible();
      // O atalho de pagamentos é um card irmão do card da partida, como no Stitch 03_p2.
      await expect(page.getByRole('link', { name: /A diária desta rodada abre após o fechamento\./ })).toBeVisible();

      // Antes do fechamento não existe cobrança nem checkout de diária na Home.
      await expect(page.getByRole('link', { name: /Pagar R\$/ })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^Pagar/ })).toHaveCount(0);
      await expect(page.getByText('Pelada encerrada', { exact: true })).toHaveCount(0);
      await expect(page.getByText('Diária em atraso', { exact: true })).toHaveCount(0);

      await card.getByRole('link', { name: 'Ver time e placar' }).click();
      await expect(page).toHaveURL(/\/partida$/);
      await expect(page.getByRole('heading', { name: match.title, exact: true })).toBeVisible();
    } finally {
      await removeMatchesCreatedAfter(suiteAdmin, suiteGroup.id, activeBefore);
      await fillerTwo.client.dispose();
      await fillerOne.client.dispose();
      await player.client.dispose();
    }
  });

  test('PLAYER-HOME-07 / PLAYER-HOME-08 evidência: fechar partida de data passada ainda nasce pendente', async ({ page }) => {
    const player = await playerClient('Home Diaria Pendente');
    const fillerOne = await playerClient('Home Diaria Filler Um');
    const fillerTwo = await playerClient('Home Diaria Filler Dois');
    const activeBefore = await activeMatchIds(suiteAdmin, suiteGroup.id);
    try {
      // Investigação de PLAYER-HOME-08: a partida começa dois dias no passado. O fechamento
      // acontece agora, então o contrato calcula o vencimento na meia-noite seguinte.
      const { match, draw } = await createDrawnMatch(
        suiteAdmin,
        suiteGroup.id,
        `Home diária pendente ${Date.now()}`,
        new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        [player, fillerOne, fillerTwo],
      );
      await closeRound(suiteAdmin, match.id, draw);

      const closed = await getJson<MatchDetail>(suiteAdmin, `/api/matches/${match.id}`);
      expect(closed.match.status).toBe('Completed');

      const payments = await paymentsOf(player.client, suiteGroup.id);
      const fee = feeFor(payments, match.id);
      expect(fee.matchFeeId).toBeTruthy();
      expect(fee.amount).toBe(25);
      expect(fee.status).toBe('Pending');
      expect(fee.dueAt).toBeTruthy();
      expect(Date.parse(fee.dueAt!), 'vencimento calculado no fechamento atual').toBeGreaterThan(Date.now());
      test.info().annotations.push({
        type: 'evidência PLAYER-HOME-08',
        description: `startsAt=${match.startsAt}; dueAt=${fee.dueAt}; status=${fee.status}; o contrato não aceita closedAt no passado.`,
      });

      const matchPeriod = localYearMonth(match.startsAt, suiteGroup.timeZoneId);
      const seasonAfterClose = await getJson<SeasonStats>(
        player.client,
        `/api/groups/${suiteGroup.id}/season?year=${matchPeriod.year}&month=${matchPeriod.month}`,
      );
      expect(seasonAfterClose.rounds.some((round) => round.matchId === match.id), 'rodada fechada registrada').toBe(true);

      await login(page, player.phone);
      await gotoHome(page);

      const feeCard = page.locator('section[aria-labelledby^="fee-"]');
      await expect(feeCard).toHaveCount(1);
      await expect(feeCard.getByText('Pelada encerrada', { exact: true })).toBeVisible();
      await expect(feeCard.getByText('Pendente', { exact: true })).toBeVisible();
      await expect(feeCard.getByText('Atrasada', { exact: true })).toHaveCount(0);
      await expect(page.getByText('Diária em atraso', { exact: true })).toHaveCount(0);
      await expect(feeCard.getByRole('heading', { level: 3 })).toHaveText(
        new RegExp(`Diária de ${shortDate(match.startsAt, suiteGroup.timeZoneId)} · R\\$\\s*25,00`),
      );
      await expect(feeCard.getByText(/pague até 00:00 de \d{2}\/\d{2}/)).toBeVisible();

      const pixLink = feeCard.getByRole('link', { name: /Pagar R\$\s*25,00 com Pix/ });
      await expect(pixLink).toHaveAttribute('href', `/pagamentos?diaria=${match.id}`);
      await pixLink.click();
      await expect(page).toHaveURL(/\/pagamentos(\?.*)?$/);
      await expect(page.getByRole('heading', { name: /MEUS PAGAMENTOS/ })).toBeVisible();
    } finally {
      // A partida já nasceu encerrada para o conjunto ativo; a limpeza cobre falha antes do fechamento.
      await removeMatchesCreatedAfter(suiteAdmin, suiteGroup.id, activeBefore);
      await fillerTwo.client.dispose();
      await fillerOne.client.dispose();
      await player.client.dispose();
    }
  });

  test('APP-NAVIGATION-01 cabeçalho mostra o selo e o rótulo acessível com 5 avisos não lidos', async ({ page }) => {
    const player = await playerClient('Nav Cinco Avisos');
    try {
      const before = await notificationsOf(player.client, suiteGroup.id);
      expect(before.unreadCount).toBe(0);

      const stamp = Date.now();
      for (let index = 1; index <= 5; index += 1) {
        await broadcast(
          suiteAdmin,
          suiteGroup.id,
          `Aviso ${index} da navegação ${stamp}`,
          'Comunicado preparado pela jornada de integração.',
        );
      }

      const after = await notificationsOf(player.client, suiteGroup.id);
      expect(after.unreadCount).toBe(5);

      await login(page, player.phone);
      await gotoHome(page);

      const bell = page.getByRole('link', { name: 'Avisos, 5 não lidos', exact: true });
      await expect(bell).toBeVisible();
      await expect(bell.getByText('5', { exact: true })).toBeVisible();

      await bell.click();
      await expect(page).toHaveURL(/\/avisos$/);
      await expect(page.getByRole('heading', { name: /AVISOS/ })).toBeVisible();
    } finally {
      await player.client.dispose();
    }
  });

  test('APP-NAVIGATION-02 cabeçalho sem não lidos não mostra selo numérico', async ({ page }) => {
    const player = await playerClient('Nav Sem Avisos');
    try {
      const notificationsResponse = page.waitForResponse(
        (response) => response.url().includes('/api/notifications/me') && response.status() === 200,
      );
      await login(page, player.phone);
      const body = await (await notificationsResponse).json() as MyNotifications;
      expect(body.unreadCount).toBe(0);

      await gotoHome(page);
      const bell = page.getByRole('link', { name: 'Avisos', exact: true });
      await expect(bell).toBeVisible();
      await expect(bell.locator('span[aria-hidden="true"]')).toHaveCount(0);
    } finally {
      await player.client.dispose();
    }
  });

  test('APP-NAVIGATION-03 barra inferior marca só Rankings com aria-current e a cápsula dourada', async ({ page }) => {
    const player = await playerClient('Nav Rankings');
    try {
      await login(page, player.phone);
      await page.goto('/rankings');
      await expect(page.getByRole('heading', { name: /RANKINGS/ })).toBeVisible();

      const nav = page.getByRole('navigation', { name: 'Principal' });
      await expect(nav.getByRole('link')).toHaveCount(4);
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
      await expect(nav.getByRole('link', { name: 'Rankings' })).toHaveAttribute('aria-current', 'page');
      await expect(nav.getByRole('link', { name: 'Início' })).not.toHaveAttribute('aria-current', 'page');

      const capsule = nav.locator('[data-nav-capsule]');
      await expect(capsule).toHaveAttribute('style', /translateX\(200%\)/);
      await expect(capsule.locator('span')).toHaveCSS('background-color', 'rgb(255, 194, 14)');
    } finally {
      await player.client.dispose();
    }
  });

  test('APP-NAVIGATION-04 admin em /admin/sorteio mantém a barra de 4 itens com Partida ativo', async ({ page }) => {
    await login(page, adminPhone);
    await page.goto('/admin/sorteio');
    // Etapa do dia usa a trilha de etapa no lugar dos chips de módulos (spec app-navigation).
    const trail = page.getByRole('navigation', { name: 'Trilha' });
    await expect(trail).toContainText(/ETAPA \d+ DE 4 · SORTEIO/);
    await expect(page.getByRole('navigation', { name: 'Módulos do admin' })).toHaveCount(0);

    const nav = page.getByRole('navigation', { name: 'Principal' });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('link')).toHaveCount(4);
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(nav.getByRole('link', { name: 'Partida' })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: 'Início' })).not.toHaveAttribute('aria-current', 'page');
  });

  test('APP-NAVIGATION-05 trilha de Elenco & Notas volta para a Central do admin', async ({ page }) => {
    await login(page, adminPhone);
    await page.goto('/admin/elenco');
    await expect(page.getByRole('heading', { name: /ELENCO & NOTAS/ })).toBeVisible();

    const trail = page.getByRole('navigation', { name: 'Trilha' });
    await expect(trail.getByRole('link', { name: 'Admin', exact: true })).toBeVisible();
    await trail.getByRole('link', { name: 'Admin', exact: true }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: /CENTRAL DO ADMIN/ })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Partida' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  test('APP-NAVIGATION-06 Marcar lidas chama a API real, zera o sino e remove o destaque após recarga', async ({ page }) => {
    const player = await playerClient('Nav Marcar Lidas');
    try {
      const stamp = Date.now();
      for (let index = 1; index <= 2; index += 1) {
        await broadcast(
          suiteAdmin,
          suiteGroup.id,
          `Aviso para marcar ${index} · ${stamp}`,
          'Comunicado para a jornada de marcar lidas.',
        );
      }

      await login(page, player.phone);
      const bellWithUnread = page.getByRole('link', { name: 'Avisos, 2 não lidos', exact: true });
      await expect(bellWithUnread).toBeVisible();
      // Entra pela Central pelo sino do cabeçalho para o Voltar ter a Home no histórico.
      await bellWithUnread.click();
      await expect(page).toHaveURL('/avisos');
      await expect(page.getByRole('heading', { name: /AVISOS/ })).toBeVisible();
      await expect(page.locator('button[data-unread]')).toHaveCount(2);

      const readAllResponse = page.waitForResponse(
        (response) => response.url().includes('/api/notifications/read-all') && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Marcar lidas', exact: true }).click();
      const response = await readAllResponse;
      expect(response.status()).toBe(200);

      await expect(page.getByText('Tudo lido', { exact: true })).toBeVisible();
      await expect(page.locator('button[data-unread]')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Marcar lidas', exact: true })).toBeDisabled();

      // A Central é subpágina: sem cabeçalho do app; o Voltar retorna à Home e o sino já está zerado.
      await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Voltar' }).click();
      await expect(page).toHaveURL('/');
      const bell = page.getByRole('link', { name: 'Avisos', exact: true });
      await expect(bell).toBeVisible();
      await expect(bell.locator('span[aria-hidden="true"]')).toHaveCount(0);

      const apiAfter = await notificationsOf(player.client, suiteGroup.id);
      expect(apiAfter.unreadCount).toBe(0);
      expect(apiAfter.items.every((item) => item.readAt !== null)).toBe(true);

      await page.goto('/avisos');
      await page.reload();
      await expect(page.getByText('Tudo lido', { exact: true })).toBeVisible();
      await expect(page.locator('button[data-unread]')).toHaveCount(0);
      await expect(page.getByRole('heading', { name: /AVISOS/ })).toBeVisible();
    } finally {
      await player.client.dispose();
    }
  });

  test('APP-NAVIGATION-07 aviso Times sorteados é marcado como lido e abre a Partida', async ({ page }) => {
    const player = await playerClient('Nav Aviso Destino');
    try {
      const campaign = await broadcast(
        suiteAdmin,
        suiteGroup.id,
        'Times sorteados',
        'Os times do dia já estão no app.',
        '/partida',
      );
      const notifications = await notificationsOf(player.client, suiteGroup.id);
      const notice = notifications.items.find((item) => item.id === campaign.id)
        ?? notifications.items.find((item) => item.title === 'Times sorteados');
      expect(notice, 'aviso Times sorteados criado pela API').toBeTruthy();
      expect(notice!.readAt).toBeNull();

      await login(page, player.phone);
      await page.goto('/avisos');
      await expect(page.getByRole('heading', { name: /AVISOS/ })).toBeVisible();

      const item = page.getByRole('button').filter({ hasText: 'Times sorteados' }).first();
      const readResponse = page.waitForResponse(
        (response) =>
          response.url().includes(`/api/notifications/${notice!.id}/read`) && response.request().method() === 'POST',
      );
      await item.click();
      const response = await readResponse;
      expect(response.status()).toBe(204);

      await expect(page).toHaveURL(/\/partida$/);
      const after = await notificationsOf(player.client, suiteGroup.id);
      const read = after.items.find((item) => item.id === notice!.id);
      expect(read?.readAt, 'aviso marcado como lido na API real').toBeTruthy();
      await expect(page.getByRole('link', { name: 'Avisos', exact: true })).toBeVisible();
    } finally {
      await player.client.dispose();
    }
  });

  test('APP-NAVIGATION-08 central de avisos mostra push desativado com o botão de ativar', async ({ page }) => {
    const player = await playerClient('Nav Push Desativado');
    try {
      // Aparelho com permissão concedida e nenhuma inscrição ativa. O Chromium headless
      // informa `Notification.permission` como "denied" mesmo com grantPermissions; a
      // simulação abaixo fixa a permissão do navegador e o app lê a ausência de subscription.
      await page.addInitScript(() => {
        Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
      });
      await login(page, player.phone);
      await page.goto('/avisos');
      await expect(page.getByRole('heading', { name: /AVISOS/ })).toBeVisible();

      const pushCard = page.locator('section[aria-label="Avisos no celular"]');
      await expect(pushCard.getByRole('heading', { name: 'Avisos no celular' })).toBeVisible();
      await expect(pushCard.getByText('Desativado', { exact: true })).toBeVisible();
      await expect(pushCard.getByRole('button', { name: 'Ativar notificações' })).toBeVisible();
      await expect(pushCard.getByText('Ativado', { exact: true })).toHaveCount(0);
    } finally {
      await player.client.dispose();
    }
  });

  test('INT-HOME-ADMIN-01 Home do admin leva à central e mantém Início ativo na barra', async ({ page }) => {
    await login(page, adminPhone);
    await gotoHome(page);

    const hero = page.locator('section[aria-label="Seu resumo"]');
    await expect(hero.getByRole('heading', { name: 'Administrador', exact: true })).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'Principal' });
    await expect(nav.getByRole('link', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: 'Partida' })).not.toHaveAttribute('aria-current', 'page');

    const adminLink = page.getByRole('link', { name: 'Abrir central do admin' });
    await expect(adminLink).toBeVisible();
    await adminLink.click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: /CENTRAL DO ADMIN/ })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Partida' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
