import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { adminClient, adminPhone, chooseByValue, playerClient, selectedValue, testPassword } from './fixtures';

/**
 * Central administrativa (task 4.3 / admin-hub-ui): etapa da rodada no hub, cópia do resumo,
 * elenco com filtros/busca e configurações do grupo, além da recusa por papel.
 *
 * Web + API reais sobre o SQLite isolado do runner; nenhum `page.route` de `/api/*`.
 * As fixtures preparam jogadores, notas, vínculo e a partida pelas APIs existentes; o
 * estado observado nas telas (etapa, resumo copiado, filtro, configuração salva) nasce
 * das ações da web. As transições de status preparadas pela API são pré-condição de etapa,
 * como nas jornadas de sorteio e de dia de jogo.
 */

type Me = {
  playerProfileId: string;
  memberships: Array<{ groupId: string; role: string }>;
};

type Group = { id: string; timeZoneId: string };

type GroupPlayer = {
  playerProfileId: string;
  registeredName: string;
  nickname: string | null;
  phone: string;
  isMonthlyMember: boolean;
  lineRating: number;
  canPlayGoalkeeper: boolean;
  goalkeeperRating: number | null;
};

type MatchCreated = { id: string; groupId: string; title: string };

type MatchDetail = {
  match: {
    id: string;
    title: string | null;
    status: string;
    startsAt: string;
    location: string;
    playerLimit: number;
    confirmedCount: number;
    waitlistCount: number;
  };
  confirmed: Array<{ playerProfileId: string; displayName: string }>;
  waitlist: Array<{ playerProfileId: string; displayName: string; waitlistPosition: number | null }>;
  version: number;
};

type DrawTeam = {
  id: string;
  name: string;
  color: string | null;
  members: Array<{ playerProfileId: string; displayName: string; role: string }>;
};

type Draw = {
  id: string;
  matchId: string;
  status: string;
  teams: DrawTeam[];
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

type GatewayStatus = {
  mode: string;
  isConfigured: boolean;
  isSimulated: boolean;
  webhookSecretConfigured: boolean;
  defaultMonthlyFee: number;
  defaultMatchDayFee: number;
  pixExpirationMinutes: number;
  webhookPath: string;
};

type PlayerHandle = Awaited<ReturnType<typeof playerClient>>;

type ApiResponseLike = {
  ok(): boolean;
  status(): number;
  text(): Promise<string>;
};

const arena = 'Arena da Central Administrativa';
/** A API recusa agenda sem local; restaurar a semente sem local usa um local inerte e a deixa desativada. */
const scheduleRestoreLocation = 'Arena restaurada pelo teste da central administrativa';

const isActiveMatch = (status: string) => status !== 'Completed' && status !== 'Cancelled';

async function requireOk(response: ApiResponseLike, action: string) {
  if (!response.ok()) throw new Error(`${action}: HTTP ${response.status()} ${await response.text()}`);
}

async function deactivateMembershipsBestEffort(
  client: Pick<APIRequestContext, 'post'>,
  groupId: string,
  membershipIds: Array<string | null>,
) {
  const failures: unknown[] = [];
  for (const id of membershipIds) {
    if (!id) continue;
    try {
      const deactivate = await client.post(`/api/groups/${groupId}/memberships/${id}/status`, {
        data: { status: 'Inactive' },
      });
      await requireOk(deactivate, 'Desativar o mensalista do RowMenu');
      expect(deactivate.status()).toBe(200);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) throw failures[0];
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

async function listGroupPlayers(client: APIRequestContext, groupId: string): Promise<GroupPlayer[]> {
  return getJson<GroupPlayer[]>(client, `/api/groups/${groupId}/players`);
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

async function createOpenMatch(
  admin: APIRequestContext,
  groupId: string,
  title: string,
  playerLimit: number,
  minutesAhead = 15,
): Promise<MatchCreated> {
  const response = await admin.post('/api/matches', {
    data: {
      groupId,
      title,
      // À frente da fixture persistente: a partida do cenário é a próxima ativa do hub.
      startsAt: new Date(Date.now() + minutesAhead * 60_000).toISOString(),
      location: arena,
      playerLimit,
      openRegistrations: true,
    },
  });
  await requireOk(response, 'Criar a partida da central');
  return response.json() as Promise<MatchCreated>;
}

async function joinViaApi(client: APIRequestContext, matchId: string) {
  await requireOk(await client.post(`/api/matches/${matchId}/join`), 'Entrar na lista da central');
}

async function setGoalkeeperRating(admin: APIRequestContext, groupId: string, playerProfileId: string, goalkeeperRating: number) {
  await requireOk(
    await admin.put(`/api/groups/${groupId}/players/${playerProfileId}/ratings`, {
      data: { lineRating: 5, canPlayGoalkeeper: true, goalkeeperRating },
    }),
    'Definir nota de goleiro',
  );
}

/** Sorteio confirmado pela API: pré-condição da etapa "Jogo" (o sorteio em si é coberto pela task 3.1). */
async function createConfirmedDraw(admin: APIRequestContext, matchId: string, seed: string): Promise<Draw> {
  const draftResponse = await admin.post(`/api/matches/${matchId}/draw`, { data: { seed } });
  await requireOk(draftResponse, 'Gerar sorteio da central');
  const draft = (await draftResponse.json()) as Draw;
  const confirmResponse = await admin.post(`/api/matches/${matchId}/draw/${draft.id}/confirm`);
  await requireOk(confirmResponse, 'Confirmar escalação da central');
  return (await confirmResponse.json()) as Draw;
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

/** Campos persistidos da agenda; os derivados (next*) mudam quando a agenda passa a existir. */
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

/** Cartões do elenco: cada jogador é um item com o botão "Editar" (a navegação também usa listas). */
function playerCards(page: Page) {
  return page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Editar' }) });
}

/** Confere a ordem no DOM (articulações com role region em seções que não se aninham). */
async function expectBefore(first: Locator, second: Locator, reason: string) {
  const firstHandle = await first.elementHandle();
  const secondHandle = await second.elementHandle();
  expect(firstHandle && secondHandle, `${reason}: elementos presentes`).toBeTruthy();
  const comesFirst = await firstHandle!.evaluate(
    (element, other) => Boolean(other && element.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING),
    secondHandle,
  );
  expect(comesFirst, reason).toBe(true);
}

test.describe('Central administrativa', () => {
  test('INT-ADMIN-01 / ADMIN-HUB-UI-01 / ADMIN-HUB-UI-02 central acompanha a etapa e copia o resumo', async ({ page }) => {
    test.setTimeout(150_000);
    const admin = await adminClient();
    const players: PlayerHandle[] = [];
    let match: MatchCreated | null = null;
    let groupId = '';
    let activeBefore: string[] = [];
    let snapshotTaken = false;
    try {
      const group = await groupOf(admin);
      groupId = group.id;
      activeBefore = await activeMatchIds(admin, group.id);
      snapshotTaken = true;

      const title = `Central administrativa ${Date.now()}`;
      match = await createOpenMatch(admin, group.id, title, 4);
      for (let index = 1; index <= 3; index += 1) {
        const player = await playerClient(`Central Jogador ${index}`);
        players.push(player);
        await joinViaApi(player.client, match.id);
      }

      const open = await getJson<MatchDetail>(admin, `/api/matches/${match.id}`);
      expect(open.match.status).toBe('RegistrationOpen');
      expect(open.match.confirmedCount).toBe(3);
      expect(open.match.playerLimit).toBe(4);

      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await login(page, adminPhone);
      await page.goto('/admin');

      await expect(page.getByRole('heading', { level: 1, name: 'CENTRAL DO ADMIN' })).toBeVisible();
      await expect(page.getByText('PAINEL DO ADMIN', { exact: true })).toBeVisible();
      const heroCard = page.locator('section[aria-labelledby="partida-titulo"]');
      await expect(heroCard).toBeVisible();
      await expect(heroCard.locator('#partida-titulo')).toContainText(title);
      await expect(page.getByText('Lista aberta', { exact: true })).toBeVisible();
      await expect(page.getByText('Modo simulador', { exact: true })).toBeVisible();

      // Hierarquia da Central: card da partida -> RODADA SEMANAL -> indicadores -> PESSOAS, FINANCEIRO e GRUPO.
      const roundModules = page.getByRole('region', { name: 'RODADA SEMANAL' });
      const indicators = page.getByRole('region', { name: 'Indicadores da rodada' });
      const peopleModules = page.getByRole('region', { name: 'PESSOAS' });
      const financeModules = page.getByRole('region', { name: 'FINANCEIRO' });
      const groupModules = page.getByRole('region', { name: 'GRUPO' });
      for (const region of [roundModules, indicators, peopleModules, financeModules, groupModules]) {
        await expect(region).toBeVisible();
      }
      await expectBefore(heroCard, roundModules, 'card da partida antes de RODADA SEMANAL');
      await expectBefore(roundModules, indicators, 'RODADA SEMANAL antes dos indicadores');
      await expectBefore(indicators, peopleModules, 'indicadores antes de PESSOAS');
      await expectBefore(peopleModules, financeModules, 'PESSOAS antes de FINANCEIRO');
      await expectBefore(financeModules, groupModules, 'FINANCEIRO antes de GRUPO');
      await expect(roundModules.getByRole('link', { name: /Aberturas da lista/ })).toBeVisible();
      await expect(peopleModules.getByRole('link', { name: /Elenco & Notas/ })).toHaveAttribute('href', '/admin/elenco');
      await expect(financeModules.getByRole('link', { name: /Mensalidades & Pix/ })).toHaveAttribute('href', '/admin/mensalistas');
      await expect(groupModules.getByRole('link', { name: /Notificações/ })).toHaveAttribute('href', '/admin/notificacoes');

      // Etapa 1 — Lista: o stepper marca a etapa e o primário leva ao sorteio.
      const stepper = page.getByRole('navigation', { name: 'Etapas da rodada semanal' });
      await expect(stepper.locator('li[aria-current="step"]')).toHaveText(/Lista/);
      const sortear = page.getByRole('link', { name: /Sortear times/ });
      await expect(sortear).toHaveAttribute('href', '/admin/sorteio');

      const vagas = indicators.getByText('Vagas', { exact: true }).locator('..');
      await expect(vagas).toContainText('3/4');
      await expect(vagas).toContainText('0 na fila');

      const aberturas = roundModules.getByRole('link', { name: /Aberturas da lista/ });
      await expect(aberturas).toHaveAttribute('href', '/admin/aberturas');
      await expect(aberturas).toContainText('Abertura automática, vagas e multa');

      // ADMIN-HUB-UI-02: o texto do WhatsApp vai para a área de transferência real.
      await page.getByRole('button', { name: 'Copiar resumo' }).click();
      await expect(page.getByText('Resumo copiado. Cole no grupo do WhatsApp.', { exact: true })).toBeVisible();
      const clipboard = await page.evaluate(() => navigator.clipboard.readText());
      expect(clipboard).toContain(`⚽ *${title}*`);
      expect(clipboard).toContain(`📍 ${arena}`);
      expect(clipboard).toContain('Vagas: 3/4 · lista aberta');
      expect(clipboard).toContain('✅ Confirmados (3)');
      for (const player of players) expect(clipboard).toContain(player.name);
      expect(clipboard).toContain('Confirme ou desista pelo app:');
      await expect(stepper.locator('li[aria-current="step"]')).toHaveText(/Lista/);

      // Etapa 2 — Sorteio: lista encerrada e sorteio pendente.
      await requireOk(
        await admin.post(`/api/matches/${match.id}/transition`, { data: { status: 'RegistrationClosed' } }),
        'Fechar a lista da central',
      );
      await page.reload();
      await expect(page.getByText('Lista fechada', { exact: true })).toBeVisible();
      await expect(stepper.locator('li[aria-current="step"]')).toHaveText(/Sorteio/);
      await expect(page.getByText('Lista encerrada, sorteio pendente', { exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: /Sortear times/ })).toHaveAttribute('href', '/admin/sorteio');

      const draw = await createConfirmedDraw(admin, match.id, 'central-administrativa');
      expect(draw.status).toBe('Confirmed');
      expect(draw.teams).toHaveLength(3);

      // Etapa 3 — Jogo: partida sorteada; "Súmula ao vivo" é o CTA principal e "Editar times" fica em destaque.
      await page.reload();
      await expect(page.getByText('Times sorteados', { exact: true })).toBeVisible();
      await expect(stepper.locator('li[aria-current="step"]')).toHaveText(/Jogo/);
      await expect(page.getByText('Escalação confirmada', { exact: true })).toBeVisible();
      const liveSheet = page.getByRole('link', { name: 'Súmula ao vivo' });
      await expect(liveSheet).toBeVisible();
      await expect(liveSheet).toHaveAttribute('href', '/admin/registro');
      await expect(liveSheet).toHaveClass(/bg-action/);
      const editTeams = page.getByRole('link', { name: 'Editar times' });
      await expect(editTeams).toBeVisible();
      await expect(editTeams).toHaveAttribute('href', '/admin/sorteio');
      await expect(editTeams).toHaveClass(/border-action/);
      await expect(editTeams).toHaveClass(/bg-selected/);
      await expectBefore(liveSheet, editTeams, 'Súmula ao vivo antes de Editar times');

      await liveSheet.click();
      await expect(page).toHaveURL(/\/admin\/registro$/);
      const daySelect = page.getByLabel('Dia da pelada');
      await expect(daySelect).toBeVisible();
      await chooseByValue(page, daySelect, match.id);
      const startLive = page.getByRole('button', { name: 'Iniciar Partida #1' });
      await expect(startLive).toBeVisible();
      const startResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' && response.url().endsWith(`/api/matches/${match!.id}/live/games`),
      );
      await startLive.click();
      expect((await startResponse).status()).toBe(201);
      await expect(page.getByRole('heading', { name: /Partida #1 · ao vivo/i })).toBeVisible();
      expect((await getJson<MatchDetail>(admin, `/api/matches/${match.id}`)).match.status).toBe('InProgress');

      await page.goto('/admin');
      await expect(page.getByText('Em andamento', { exact: true })).toBeVisible();
      await expect(page.getByText('Partida em andamento', { exact: true })).toBeVisible();
      await expect(stepper.locator('li[aria-current="step"]')).toHaveText(/Jogo/);
      const liveInProgress = page.getByRole('link', { name: 'Súmula ao vivo' });
      await expect(liveInProgress).toHaveAttribute('href', '/admin/registro');
      await expect(page.getByRole('link', { name: 'Editar times' })).toHaveAttribute('href', '/admin/sorteio');

      // Etapa 4 — Súmula: aguardando resultado, o primário continua abrindo a súmula do dia.
      await requireOk(
        await admin.post(`/api/matches/${match.id}/transition`, { data: { status: 'AwaitingClose' } }),
        'Levar a partida a aguardando súmula',
      );
      await page.reload();
      await expect(page.getByText('Aguardando súmula', { exact: true })).toBeVisible();
      await expect(stepper.locator('li[aria-current="step"]')).toHaveText(/Súmula/);
      await expect(page.getByText('Aguardando a súmula', { exact: true })).toBeVisible();
      const liveAwaitingClose = page.getByRole('link', { name: 'Súmula ao vivo' });
      await expect(liveAwaitingClose).toHaveAttribute('href', '/admin/registro');
      await expect(page.getByRole('link', { name: 'Editar times' })).toHaveAttribute('href', '/admin/sorteio');
      await liveAwaitingClose.click();
      await expect(page).toHaveURL(/\/admin\/registro$/);
      await expect(page.getByRole('navigation', { name: 'Trilha' })).toContainText(/ETAPA 4 DE 4 · SÚMULA/);
      await expect(page.getByRole('heading', { level: 1, name: 'Partida #1' })).toBeVisible();
      expect((await getJson<MatchDetail>(admin, `/api/matches/${match.id}`)).match.status).toBe('AwaitingClose');
    } finally {
      try {
        if (snapshotTaken) await removeMatchesCreatedAfter(admin, groupId, activeBefore);
      } finally {
        for (const player of [...players].reverse()) await player.client.dispose();
        await admin.dispose();
      }
    }
  });

  test('INT-ADMIN-02 / ADMIN-HUB-UI-03 / ADMIN-HUB-UI-04 elenco filtra goleiros, busca vazia e limpa filtros', async ({ page }) => {
    test.setTimeout(120_000);
    const admin = await adminClient();
    const players: PlayerHandle[] = [];
    try {
      const group = await groupOf(admin);
      const goalkeepers: PlayerHandle[] = [];
      for (let index = 1; index <= 3; index += 1) {
        const keeper = await playerClient(`Admin Elenco Goleiro ${index}`);
        players.push(keeper);
        goalkeepers.push(keeper);
        const me = await meOf(keeper.client);
        await setGoalkeeperRating(admin, group.id, me.playerProfileId, 9 - index);
      }
      const line = await playerClient('Admin Elenco Jogador de Linha');
      players.push(line);
      const monthly = await playerClient('Admin Elenco Mensalista');
      players.push(monthly);
      const monthlyMe = await meOf(monthly.client);
      await requireOk(
        await admin.post(`/api/groups/${group.id}/memberships`, { data: { playerProfileId: monthlyMe.playerProfileId } }),
        'Tornar o jogador do cenário mensalista',
      );

      const roster = await listGroupPlayers(admin, group.id);
      const apiGoalkeepers = roster.filter((player) => player.goalkeeperRating !== null);
      const apiMonthly = roster.filter((player) => player.isMonthlyMember);
      for (const keeper of goalkeepers) {
        const me = await meOf(keeper.client);
        expect(apiGoalkeepers.some((player) => player.playerProfileId === me.playerProfileId)).toBe(true);
      }
      expect(apiMonthly.some((player) => player.playerProfileId === monthlyMe.playerProfileId)).toBe(true);

      await login(page, adminPhone);
      await page.goto('/admin/elenco');
      await expect(page.getByRole('heading', { level: 1, name: 'ELENCO & NOTAS' })).toBeVisible();
      await expect(page.locator('#busca-elenco')).toBeVisible();

      await page.getByRole('button', { name: `Todos (${roster.length})` }).click();
      await expect(playerCards(page)).toHaveCount(roster.length);

      // ADMIN-HUB-UI-03: o chip de goleiros usa a contagem real da API e mostra só quem tem nota de goleiro.
      await page.getByRole('button', { name: `Goleiros aptos (${apiGoalkeepers.length})` }).click();
      await expect(playerCards(page)).toHaveCount(apiGoalkeepers.length);
      for (const keeper of goalkeepers) {
        await expect(page.getByRole('heading', { name: keeper.name, exact: true })).toBeVisible();
      }
      await expect(page.getByRole('heading', { name: line.name, exact: true })).toHaveCount(0);

      await page.getByRole('button', { name: `Mensalistas (${apiMonthly.length})` }).click();
      await expect(playerCards(page)).toHaveCount(apiMonthly.length);
      await expect(page.getByRole('heading', { name: monthly.name, exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: line.name, exact: true })).toHaveCount(0);

      await page.getByRole('button', { name: `Todos (${roster.length})` }).click();
      await page.locator('#busca-elenco').fill(line.phone);
      await expect(page.getByRole('heading', { name: line.name, exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: monthly.name, exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Limpar', exact: true }).click();
      await expect(page.locator('#busca-elenco')).toHaveValue('');

      // ADMIN-HUB-UI-04: busca sem resultado mostra o termo e permite limpar tudo.
      const term = `sem-resultado-${Date.now()}`;
      await page.locator('#busca-elenco').fill(term);
      await expect(page.getByText(`Nenhum jogador encontrado para “${term}”`, { exact: true })).toBeVisible();
      await expect(page.getByText(`Não encontramos ninguém com “${term}”. Tente outro nome, apelido ou celular.`)).toBeVisible();
      await page.getByRole('button', { name: 'Limpar busca e filtros' }).click();
      await expect(page.locator('#busca-elenco')).toHaveValue('');
      await expect(playerCards(page)).toHaveCount(roster.length);
    } finally {
      for (const player of [...players].reverse()) await player.client.dispose();
      await admin.dispose();
    }
  });

  test('INT-ADMIN-03 configurações do grupo salvam pela web, persistem após recarga e voltam à central', async ({ page }) => {
    test.setTimeout(120_000);
    const admin = await adminClient();
    let groupId = '';
    let activeBefore: string[] = [];
    let snapshotTaken = false;
    let baseline: Schedule | null = null;
    let scheduleSaved = false;
    try {
      const group = await groupOf(admin);
      groupId = group.id;
      baseline = await getJson<Schedule>(admin, `/api/groups/${group.id}/registration-schedule`);
      activeBefore = await activeMatchIds(admin, group.id);
      snapshotTaken = true;

      await login(page, adminPhone);
      await page.goto('/admin');
      const moduleLink = page.getByRole('link', { name: /Aberturas da lista/ });
      await expect(moduleLink).toHaveAttribute('href', '/admin/aberturas');
      await moduleLink.click();
      await expect(page).toHaveURL(/\/admin\/aberturas$/);
      await expect(page.getByRole('heading', { level: 1, name: 'ABERTURAS DA LISTA' })).toBeVisible();

      const automatic = page.getByRole('button', { name: 'Abertura automática' });
      await expect(automatic).toBeVisible();
      const autoPromote = page.getByRole('button', { name: 'Promoção automática' });
      const autoPromoteBefore = (await autoPromote.getAttribute('aria-pressed')) === 'true';
      const autoPromoteAfter = !autoPromoteBefore;
      await autoPromote.click();
      await expect(autoPromote).toHaveAttribute('aria-pressed', String(autoPromoteAfter));

      // Janelas válidas e local preenchido: o formulário exige local e ordem mensalistas < avulsos < partida.
      await chooseByValue(page, page.getByLabel('Mensalistas abrem: dia da semana', { exact: true }), '2');
      await page.getByLabel('Mensalistas abrem: horário', { exact: true }).fill('12:00');
      await chooseByValue(page, page.getByLabel('Avulsos abrem: dia da semana', { exact: true }), '3');
      await page.getByLabel('Avulsos abrem: horário', { exact: true }).fill('12:00');
      await chooseByValue(page, page.getByLabel('Partida: dia da semana', { exact: true }), '4');
      await page.getByLabel('Partida: horário', { exact: true }).fill('20:00');
      await page.getByLabel('Local', { exact: true }).fill('Arena das configurações integradas');

      const limit = page.locator('span[aria-live="polite"]');
      const beforeLimit = Number(await limit.textContent());
      await page.getByRole('button', { name: 'Aumentar vagas' }).click();
      await expect(limit).toHaveText(String(beforeLimit + 1));

      const saveResponse = page.waitForResponse(
        (response) => response.request().method() === 'PUT' && response.url().includes('/registration-schedule'),
      );
      await page.getByRole('button', { name: 'Salvar configuração' }).click();
      const response = await saveResponse;
      expect(response.status()).toBe(200);
      scheduleSaved = true;

      const persisted = await getJson<Schedule>(admin, `/api/groups/${group.id}/registration-schedule`);
      expect(persisted).toMatchObject({
        enabled: baseline.enabled,
        autoPromoteWaitlist: autoPromoteAfter,
        playerLimit: beforeLimit + 1,
        monthlyOpenDay: 2,
        monthlyOpenTime: '12:00',
        casualOpenDay: 3,
        casualOpenTime: '12:00',
        matchDay: 4,
        matchTime: '20:00',
        location: 'Arena das configurações integradas',
      });

      await page.reload();
      await expect(page.getByRole('button', { name: 'Abertura automática' })).toHaveAttribute(
        'aria-pressed',
        String(baseline.enabled),
      );
      await expect(page.getByRole('button', { name: 'Promoção automática' })).toHaveAttribute(
        'aria-pressed',
        String(autoPromoteAfter),
      );
      expect(await selectedValue(page, page.getByLabel('Mensalistas abrem: dia da semana', { exact: true }))).toBe('2');
      await expect(page.getByLabel('Partida: horário', { exact: true })).toHaveValue('20:00');
      await expect(page.locator('span[aria-live="polite"]')).toHaveText(String(beforeLimit + 1));

      await page.getByRole('button', { name: 'Voltar' }).click();
      await expect(page).toHaveURL(/\/admin$/);
      await expect(page.getByRole('heading', { level: 1, name: 'CENTRAL DO ADMIN' })).toBeVisible();
    } finally {
      try {
        if (scheduleSaved && baseline) await restoreSchedule(admin, groupId, baseline);
      } finally {
        if (snapshotTaken) await removeMatchesCreatedAfter(admin, groupId, activeBefore);
        await admin.dispose();
      }
    }
  });

  test('INT-ADMIN-05 RowMenu de Mensalidades abre em portal fixo sem corte e fecha com Esc', async ({ page }) => {
    test.setTimeout(120_000);
    const admin = await adminClient();
    const stamp = Date.now();
    // "Aaa" fica antes do mensalista de apoio "Zzz", deixando conteúdo abaixo para rolar o botão até a borda.
    const player = await playerClient(`Aaa Admin Menu ${stamp}`);
    const filler = await playerClient(`Zzz Admin Menu ${stamp}`);
    let groupId = '';
    let membershipId: string | null = null;
    let fillerMembershipId: string | null = null;
    try {
      const group = await groupOf(admin);
      groupId = group.id;
      const me = await meOf(player.client);
      const membershipResponse = await admin.post(`/api/groups/${group.id}/memberships`, {
        data: { playerProfileId: me.playerProfileId },
      });
      await requireOk(membershipResponse, 'Tornar o jogador mensalista do menu');
      membershipId = ((await membershipResponse.json()) as { id: string }).id;
      const fillerMe = await meOf(filler.client);
      const fillerResponse = await admin.post(`/api/groups/${group.id}/memberships`, {
        data: { playerProfileId: fillerMe.playerProfileId },
      });
      await requireOk(fillerResponse, 'Tornar o jogador de apoio mensalista do menu');
      fillerMembershipId = ((await fillerResponse.json()) as { id: string }).id;

      await login(page, adminPhone);
      await page.setViewportSize({ width: 375, height: 420 });
      await page.goto('/admin/mensalistas');
      await expect(page.getByRole('tablist', { name: 'Visão financeira' })).toBeVisible();
      await expect(page.getByRole('tab', { name: 'Mensais' })).toHaveAttribute('aria-selected', 'true');

      const row = page.locator('li[data-pix-item^="m:"]').filter({ hasText: player.name });
      await expect(row).toBeVisible({ timeout: 20_000 });
      const menuButton = row.getByRole('button', { name: `Mais ações da mensalidade de ${player.name}` });
      await expect(menuButton).toBeVisible();
      // Encosta o acionador na borda inferior (acima da barra fixa) para faltar espaço abaixo do menu.
      await menuButton.evaluate((element) => element.scrollIntoView({ block: 'end', inline: 'nearest' }));
      await page.evaluate(() => window.scrollBy(0, 88));
      const viewport = page.viewportSize();
      expect(viewport).not.toBeNull();
      const triggerBox = await menuButton.boundingBox();
      expect(triggerBox).not.toBeNull();
      expect(viewport!.height - (triggerBox!.y + triggerBox!.height), 'espaço abaixo do acionador').toBeLessThan(100);
      await menuButton.click();
      await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
      const menuId = await menuButton.getAttribute('aria-controls');
      expect(menuId, 'aria-controls aponta o painel do RowMenu').toBeTruthy();
      const menu = page.locator(`[id="${menuId}"]`);
      await expect(menu).toBeVisible();

      // O painel sai da lista com overflow-hidden e vive em portal no body, com position fixed dentro da viewport.
      expect(await menu.evaluate((element) => element.parentElement === document.body)).toBe(true);
      expect(await menu.evaluate((element) => getComputedStyle(element).position)).toBe('fixed');
      const menuBox = await menu.boundingBox();
      const buttonBox = await menuButton.boundingBox();
      expect(menuBox).not.toBeNull();
      expect(buttonBox).not.toBeNull();
      expect(menuBox!.x).toBeGreaterThanOrEqual(0);
      expect(menuBox!.y).toBeGreaterThanOrEqual(0);
      expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(viewport!.width + 1);
      expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(viewport!.height + 1);
      expect(
        menuBox!.y + menuBox!.height,
        'sem espaço abaixo, o menu abre acima do acionador',
      ).toBeLessThanOrEqual(buttonBox!.y + 1);

      const actions = menu.getByRole('button');
      const actionCount = await actions.count();
      expect(actionCount).toBeGreaterThan(0);
      await expect(menu.getByRole('button', { name: /Gerar Pix|Ver QR Code Pix/ })).toBeVisible();
      for (let index = 0; index < actionCount; index += 1) {
        const item = actions.nth(index);
        await expect(item).toBeVisible();
        await expect(item).toBeInViewport({ ratio: 1 });
        const itemBox = await item.boundingBox();
        expect(itemBox).not.toBeNull();
        expect(itemBox!.x).toBeGreaterThanOrEqual(0);
        expect(itemBox!.x + itemBox!.width).toBeLessThanOrEqual(viewport!.width + 1);
        expect(itemBox!.y).toBeGreaterThanOrEqual(0);
        expect(itemBox!.y + itemBox!.height).toBeLessThanOrEqual(viewport!.height + 1);
      }

      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
      await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
      await expect(menuButton).toBeFocused();
    } finally {
      try {
        if (groupId) await deactivateMembershipsBestEffort(admin, groupId, [membershipId, fillerMembershipId]);
      } finally {
        await player.client.dispose();
        await filler.client.dispose();
        await admin.dispose();
      }
    }
  });

  test('INT-ADMIN-05-CLEANUP tenta desativar o segundo mensalista de apoio mesmo se o primeiro falhar', async () => {
    const calls: string[] = [];
    const client = {
      post: async (url: string) => {
        calls.push(url);
        const failed = url.endsWith('/memberships/primeiro/status');
        return {
          ok: () => !failed,
          status: () => (failed ? 500 : 200),
          text: async () => (failed ? 'falha simulada' : ''),
        };
      },
    } as unknown as Pick<APIRequestContext, 'post'>;
    await expect(
      deactivateMembershipsBestEffort(client, 'grupo-1', ['primeiro', 'segundo']),
    ).rejects.toThrow(/Desativar o mensalista do RowMenu: HTTP 500/);
    expect(calls).toEqual([
      '/api/groups/grupo-1/memberships/primeiro/status',
      '/api/groups/grupo-1/memberships/segundo/status',
    ]);
  });

  test('INT-ADMIN-04 jogador recebe Área restrita e a API nega elenco, agenda e configurações', async ({ page }) => {
    test.setTimeout(120_000);
    const admin = await adminClient();
    const player = await playerClient('Admin Recusa Jogador');
    try {
      const group = await groupOf(admin);
      const playerMe = await meOf(player.client);
      expect(playerMe.memberships[0]?.groupId).toBe(group.id);
      expect(playerMe.memberships[0]?.role).toBe('Player');

      const baselineSchedule = await getJson<Schedule>(admin, `/api/groups/${group.id}/registration-schedule`);
      const baselineGateway = await getJson<GatewayStatus>(admin, `/api/groups/${group.id}/payments/settings`);
      const baselineRoster = await listGroupPlayers(admin, group.id);
      const baselineNickname = baselineRoster.find((row) => row.playerProfileId === playerMe.playerProfileId)?.nickname ?? null;

      await login(page, player.phone);
      for (const route of ['/admin', '/admin/elenco', '/admin/aberturas', '/admin/mensalistas']) {
        await page.goto(route);
        await expect(page.getByRole('heading', { level: 1, name: 'Área restrita' })).toBeVisible();
        await expect(page.getByText('Só administradores do grupo acessam o painel de admin.')).toBeVisible();
      }

      const forbiddenRoster = await page.request.get(`/api/groups/${group.id}/players`);
      expect(forbiddenRoster.status()).toBe(403);
      expect((await forbiddenRoster.json() as { code?: string }).code).toBe('forbidden');

      const forbiddenNickname = await page.request.put(`/api/groups/${group.id}/players/${playerMe.playerProfileId}/nickname`, {
        data: { nickname: 'Tentativa Admin' },
      });
      expect(forbiddenNickname.status()).toBe(403);

      const forbiddenSchedule = await page.request.put(`/api/groups/${group.id}/registration-schedule`, {
        data: {
          ...persistedSchedule(baselineSchedule),
          location: baselineSchedule.location.trim() ? baselineSchedule.location : scheduleRestoreLocation,
          autoPromoteWaitlist: !baselineSchedule.autoPromoteWaitlist,
          playerLimit: baselineSchedule.playerLimit + 1,
        },
      });
      expect(forbiddenSchedule.status()).toBe(403);
      expect((await forbiddenSchedule.json() as { code?: string }).code).toBe('forbidden');

      const forbiddenSettings = await page.request.get(`/api/groups/${group.id}/payments/settings`);
      expect(forbiddenSettings.status()).toBe(403);

      const forbiddenSettingsWrite = await page.request.put(`/api/groups/${group.id}/payments/settings`, {
        data: {
          defaultMonthlyFee: baselineGateway.defaultMonthlyFee + 1,
          defaultMatchDayFee: baselineGateway.defaultMatchDayFee + 1,
          pixExpirationMinutes: baselineGateway.pixExpirationMinutes,
        },
      });
      expect(forbiddenSettingsWrite.status()).toBe(403);

      const forbiddenCreate = await page.request.post('/api/matches', {
        data: {
          groupId: group.id,
          startsAt: new Date(Date.now() + 60 * 60_000).toISOString(),
          location: arena,
          playerLimit: 4,
          openRegistrations: true,
        },
      });
      expect(forbiddenCreate.status()).toBe(403);
      expect((await forbiddenCreate.json() as { code?: string }).code).toBe('forbidden');

      // Leitura de membro continua permitida, mas nada foi gravado.
      expect((await page.request.get('/api/auth/me')).ok()).toBe(true);
      expect((await page.request.get(`/api/groups/${group.id}/registration-schedule`)).ok()).toBe(true);

      const afterSchedule = await getJson<Schedule>(admin, `/api/groups/${group.id}/registration-schedule`);
      expect(persistedSchedule(afterSchedule)).toEqual(persistedSchedule(baselineSchedule));
      const afterGateway = await getJson<GatewayStatus>(admin, `/api/groups/${group.id}/payments/settings`);
      expect(afterGateway).toMatchObject({
        defaultMonthlyFee: baselineGateway.defaultMonthlyFee,
        defaultMatchDayFee: baselineGateway.defaultMatchDayFee,
        pixExpirationMinutes: baselineGateway.pixExpirationMinutes,
      });
      const afterRoster = await listGroupPlayers(admin, group.id);
      expect(afterRoster.find((row) => row.playerProfileId === playerMe.playerProfileId)?.nickname ?? null).toBe(
        baselineNickname,
      );
    } finally {
      await player.client.dispose();
      await admin.dispose();
    }
  });
});
