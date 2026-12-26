import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { adminClient, adminPhone, chooseByLabel, chooseByValue, closeSelect, openSelect, playerClient, selectOptionById, testPassword } from './fixtures';
import { createState, MATCH, mockApi, PAST_MATCH, roundHalfToEven } from '../fixtures/mock-api';

/**
 * Sorteio de três cores (TEAM-COLORS-01): o admin configura as 3 cores ativas do grupo (dentre as
 * 4 do catálogo), sorteia Time 1/Time 2/Time 3 e atribui as cores sem repetir, pela web contra a
 * API real sobre SQLite isolado; a API confere a semente, as cores e a mesma escalação depois da
 * recarga. As fixtures preparam somente jogadores, notas de goleiro e a partida — o resultado
 * testado (configuração, sorteio, cores e confirmação) nasce das ações na web.
 */

type Me = {
  playerProfileId: string;
  memberships: Array<{ groupId: string }>;
};

type Group = { id: string; timeZoneId: string };

type TeamColors = {
  availableColors: string[];
  activeColors: string[];
};

type MatchCreated = { id: string; groupId: string; title: string };

type MatchDetail = {
  match: {
    id: string;
    status: string;
    confirmedCount: number;
    goalkeeperConfirmedCount: number;
    waitlistCount: number;
  };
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
  lineAverage: number | null;
  members: DrawMember[];
};

type Draw = {
  id: string;
  matchId: string;
  seed: string;
  status: string;
  teamCount: number;
  algorithmVersion: string | null;
  confirmedAt: string | null;
  strengthDelta: number | null;
  lineAverageSpread: number | null;
  lineSumSpread: number | null;
  lineCountSpread: number;
  totalCountSpread: number;
  goalkeepersAssigned: number;
  goalkeeperSpread: number | null;
  blockers: string[];
  canConfirm: boolean;
  isLocked: boolean;
  teams: DrawTeam[];
};

type PlayerHandle = Awaited<ReturnType<typeof playerClient>>;

const drawSeed = 'integracao-sorteio-3cores';
const availableColors = ['Vermelho', 'Verde', 'Laranja', 'Preto'];
const desiredActiveColors = ['Vermelho', 'Verde', 'Preto'];
const assignedColors = ['Laranja', 'Vermelho', 'Verde'];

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

async function joinViaApi(client: APIRequestContext, matchId: string, slot: 'Line' | 'Goalkeeper' = 'Line') {
  const response = await client.post(`/api/matches/${matchId}/join`, { data: { slot } });
  await requireOk(response, 'Entrar na lista do sorteio');
}

async function setGoalkeeperRating(
  admin: APIRequestContext,
  groupId: string,
  playerProfileId: string,
  goalkeeperRating: number,
) {
  const response = await admin.put(`/api/groups/${groupId}/players/${playerProfileId}/ratings`, {
    data: { lineRating: 4, canPlayGoalkeeper: true, goalkeeperRating },
  });
  await requireOk(response, 'Definir nota de goleiro');
}

async function createDrawMatch(admin: APIRequestContext, groupId: string, title: string): Promise<MatchCreated> {
  const response = await admin.post('/api/matches', {
    data: {
      groupId,
      title,
      // A partida nasce vinte minutos à frente para ser a próxima ativa da tela de sorteio.
      startsAt: new Date(Date.now() + 20 * 60_000).toISOString(),
      location: 'Arena Integrada do Sorteio',
      playerLimit: 12,
      openRegistrations: true,
    },
  });
  await requireOk(response, 'Criar partida do sorteio');
  return response.json() as Promise<MatchCreated>;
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

const teamCards = (page: Page) => page.locator('section[aria-label="Times do sorteio"] > article');

/** Mesma identidade, semente, cores e composição (nome/função) por time, sem depender da ordem do JSON. */
function teamSignature(draw: Draw) {
  return [...draw.teams]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((team) => ({
      name: team.name,
      color: team.color,
      sortOrder: team.sortOrder,
      members: [...team.members].map((member) => `${member.displayName}:${member.role}`).sort(),
    }));
}

/** O quadro de times da tela precisa refletir exatamente a escalação persistida e as 4 cores sem duplicar. */
async function expectBoard(page: Page, draw: Draw) {
  const cards = teamCards(page);
  const teams = [...draw.teams].sort((a, b) => a.sortOrder - b.sortOrder);
  await expect(cards).toHaveCount(3);
  for (const [index, team] of teams.entries()) {
    const card = cards.nth(index);
    await expect(card).toHaveAttribute('aria-label', team.name);
    await expect(card.locator('h3')).toContainText(team.name);
    const colorSelect = card.getByLabel(`Cor do ${team.name}`);
    await expect(colorSelect).toContainText(team.color ?? 'Sem cor');
    const usedByOthers = teams.filter((other) => other.id !== team.id && other.color).map((other) => other.color as string);
    const colorOptions = await openSelect(page, colorSelect);
    await expect(selectOptionById(colorOptions, team.color ?? '')).toHaveAttribute('aria-selected', 'true');
    for (const color of availableColors) {
      const option = selectOptionById(colorOptions, color);
      if (usedByOthers.includes(color)) await expect(option, `${color} repetida no ${team.name}`).toBeDisabled();
      else await expect(option, `${color} disponível no ${team.name}`).toBeEnabled();
    }
    await closeSelect(page);
    await expect(card.locator('button')).toHaveCount(team.members.length);
    for (const member of team.members) {
      await expect(card.getByText(member.displayName, { exact: true })).toBeVisible();
      const role = member.role === 'Goalkeeper' ? 'goleiro' : 'linha';
      await expect(
        card.getByRole('button', { name: `${member.displayName}, ${role} do ${team.name}` }),
      ).toBeVisible();
    }
  }
}

async function chooseActiveColors(page: Page, colors: string[]) {
  // Desmarca primeiro o que sai e depois marca o que entra: a tela recusa a 4ª cor ativa.
  for (const color of availableColors) {
    if (colors.includes(color)) continue;
    const box = page.getByRole('checkbox', { name: color, exact: true });
    if (await box.isChecked()) await box.click();
  }
  for (const color of availableColors) {
    if (!colors.includes(color)) continue;
    const box = page.getByRole('checkbox', { name: color, exact: true });
    if (!(await box.isChecked())) await box.click();
  }
}

async function assignTeamColor(page: Page, matchId: string, drawId: string, teamName: string, color: string) {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      response.url().endsWith(`/api/matches/${matchId}/draws/${drawId}/colors`),
  );
  await chooseByValue(page, page.getByLabel(`Cor do ${teamName}`), color);
  const response = await responsePromise;
  expect(response.status(), `atribuir ${color} ao ${teamName}`).toBe(200);
  await expect(page.getByText(`Cor ${color} aplicada ao ${teamName}.`, { exact: true })).toBeVisible();
}

type MockResponse<T> = { status: number; body: T };

async function mockRequest<T>(
  page: Page,
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<MockResponse<T>> {
  return page.evaluate(
    async ({ path: requestPath, method, body }) => {
      const response = await fetch(requestPath, {
        method,
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
      });
      const text = await response.text();
      let parsed: unknown = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = text;
        }
      }
      return { status: response.status, body: parsed };
    },
    { path, method: options.method ?? 'GET', body: options.body },
  ) as Promise<MockResponse<T>>;
}

async function openMockDrawPage(page: Page) {
  const state = createState();
  await mockApi(page, state);
  await page.goto('/login');
  return state;
}

function sortedTeams(draw: Draw): DrawTeam[] {
  return [...draw.teams].sort((a, b) => a.sortOrder - b.sortOrder);
}

function rosterFromDraw(draw: Draw, omitPlayerProfileId?: string) {
  return {
    teams: sortedTeams(draw).map((team) => ({
      teamId: team.id,
      name: team.name,
      members: team.members
        .filter((member) => member.playerProfileId !== omitPlayerProfileId)
        .map((member) => ({ playerProfileId: member.playerProfileId, role: member.role })),
    })),
  };
}

function manualBody(
  membersByTeam: Array<Array<{ playerProfileId: string; role: string }>>,
  teamIds?: Array<string | null>,
) {
  return {
    teams: membersByTeam.map((members, index) => ({
      ...(teamIds?.[index] ? { teamId: teamIds[index] } : {}),
      name: `Time ${index + 1}`,
      members,
    })),
  };
}

function splitConfirmedIds(ids: string[]) {
  const teams: string[][] = [[], [], []];
  ids.forEach((id, index) => teams[index % 3].push(id));
  return teams.map((team) => team.map((playerProfileId) => ({ playerProfileId, role: 'Line' })));
}

test.describe('Sorteio de três cores', () => {
  test('INT-DRAW-01 / TEAM-COLORS-01 quatro cores, 3 ativas do grupo e atribuição sem duplicar persistem após recarga', async ({ page }) => {
    test.setTimeout(120_000);
    const admin = await adminClient();
    const players: PlayerHandle[] = [];
    let match: MatchCreated | null = null;
    let groupId = '';
    let activeBefore: string[] = [];
    let snapshotTaken = false;
    let baselineActiveColors: string[] | null = null;
    try {
      const group = await groupOf(admin);
      groupId = group.id;
      activeBefore = await activeMatchIds(admin, group.id);
      snapshotTaken = true;

      const initialColors = await getJson<TeamColors>(admin, `/api/groups/${group.id}/team-colors`);
      expect(initialColors.availableColors).toEqual(availableColors);
      expect(initialColors.activeColors).toHaveLength(3);
      expect(new Set(initialColors.activeColors).size).toBe(3);
      baselineActiveColors = initialColors.activeColors;

      match = await createDrawMatch(admin, group.id, `Sorteio três cores ${Date.now()}`);

      // Nove confirmados: três goleiros com nota e seis jogadores de linha (três por time).
      const goalkeeperRatings = [9, 8, 7];
      for (let index = 0; index < 9; index += 1) {
        const isGoalkeeper = index < 3;
        const player = await playerClient(isGoalkeeper ? `Sorteio Goleiro ${index + 1}` : `Sorteio Linha ${index - 2}`);
        players.push(player);
        if (isGoalkeeper) {
          // A lista de goleiros só aceita quem o admin já marcou como apto para o gol.
          const me = await meOf(player.client);
          await setGoalkeeperRating(admin, group.id, me.playerProfileId, goalkeeperRatings[index]);
        }
        await joinViaApi(player.client, match.id, isGoalkeeper ? 'Goalkeeper' : 'Line');
      }

      const upcoming = await getJson<MatchDetail>(admin, `/api/matches/upcoming?groupId=${group.id}`);
      expect(upcoming.match.id).toBe(match.id);
      // A API conta as duas listas separadas: seis de linha e três goleiros.
      expect(upcoming.match.confirmedCount).toBe(6);
      expect(upcoming.match.goalkeeperConfirmedCount).toBe(3);

      await page.context().clearCookies();
      await login(page, adminPhone);
      await page.goto('/admin/sorteio');
      await expect(page.getByRole('button', { name: 'Sortear times' })).toBeVisible();
      await expect(page.getByText('6 confirmados', { exact: false })).toBeVisible();
      await expect(page.getByText('Nenhum sorteio ainda', { exact: true })).toBeVisible();

      // Configuração das 3 cores ativas do grupo dentre as 4 do catálogo, persistida na API e na recarga.
      const colorsCard = page.locator('section[aria-label="Cores ativas do grupo"]');
      await expect(colorsCard).toBeVisible();
      await expect(colorsCard.getByRole('checkbox')).toHaveCount(4);
      for (const color of availableColors) {
        await expect(colorsCard.getByRole('checkbox', { name: color, exact: true })).toBeVisible();
      }
      await chooseActiveColors(page, desiredActiveColors);
      for (const color of availableColors) {
        const box = colorsCard.getByRole('checkbox', { name: color, exact: true });
        if (desiredActiveColors.includes(color)) await expect(box).toBeChecked();
        else await expect(box).not.toBeChecked();
      }
      const saveColorsResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith(`/api/groups/${group.id}/team-colors`),
      );
      await page.getByRole('button', { name: 'Salvar cores ativas' }).click();
      const saveColorsResponse = await saveColorsResponsePromise;
      expect(saveColorsResponse.status()).toBe(200);
      expect(saveColorsResponse.request().postDataJSON()).toEqual({ activeColors: desiredActiveColors });
      await expect(page.getByText('Cores ativas do grupo atualizadas.', { exact: true })).toBeVisible();
      const savedColors = await getJson<TeamColors>(admin, `/api/groups/${group.id}/team-colors`);
      expect(savedColors).toEqual({ availableColors, activeColors: desiredActiveColors });

      await page.reload();
      await expect(page.locator('section[aria-label="Cores ativas do grupo"]')).toBeVisible();
      for (const color of availableColors) {
        const box = page.locator('section[aria-label="Cores ativas do grupo"]').getByRole('checkbox', { name: color, exact: true });
        if (desiredActiveColors.includes(color)) await expect(box).toBeChecked();
        else await expect(box).not.toBeChecked();
      }
      expect((await getJson<TeamColors>(admin, `/api/groups/${group.id}/team-colors`)).activeColors).toEqual(
        desiredActiveColors,
      );

      // A semente é digitada na própria tela e fica registrada na auditoria do sorteio.
      await page.locator('summary').filter({ hasText: 'Semente do sorteio' }).click();
      await page.getByLabel('Semente (opcional, para repetir um sorteio)').fill(drawSeed);

      const drawResponsePromise = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/matches/${match!.id}/draw`),
      );
      await page.getByRole('button', { name: 'Sortear times' }).click();
      const drawResponse = await drawResponsePromise;
      expect(drawResponse.status()).toBe(200);
      expect(drawResponse.request().postDataJSON()).toEqual({ seed: drawSeed });
      const draft = (await drawResponse.json()) as Draw;

      expect(draft.matchId).toBe(match.id);
      expect(draft.seed).toBe(drawSeed);
      expect(draft.status).toBe('Draft');
      expect(draft.teamCount).toBe(3);
      expect(draft.algorithmVersion).toBe('3cores-v1');
      expect(draft.blockers).toEqual([]);
      expect(draft.canConfirm).toBe(true);
      expect(draft.goalkeepersAssigned).toBe(3);
      expect(draft.teams.map((team) => team.sortOrder)).toEqual([0, 1, 2]);
      expect(draft.teams.map((team) => team.name)).toEqual(['Time 1', 'Time 2', 'Time 3']);
      expect(draft.teams.map((team) => team.color)).toEqual([null, null, null]);
      expect(draft.teams.map((team) => team.members.length)).toEqual([3, 3, 3]);
      expect(draft.teams.map((team) => team.members.filter((member) => member.role === 'Goalkeeper').length)).toEqual([1, 1, 1]);

      await expect(page.getByText('Sorteio gerado. Revise antes de confirmar.', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Confirmar escalação' })).toBeEnabled();
      await expectBoard(page, draft);

      // O sorteio já está persistido na API antes da confirmação.
      const persistedDraft = await getJson<Draw>(admin, `/api/matches/${match.id}/draw`);
      expect(persistedDraft.id).toBe(draft.id);
      expect(persistedDraft.seed).toBe(drawSeed);
      expect(teamSignature(persistedDraft)).toEqual(teamSignature(draft));
      const closed = await getJson<MatchDetail>(admin, `/api/matches/${match.id}`);
      expect(closed.match.status).toBe('RegistrationClosed');

      const ordered = [...draft.teams].sort((a, b) => a.sortOrder - b.sortOrder);

      // Trocar Laranja por Preto nas cores ativas e aplicar o padrão do grupo aos times já sorteados.
      const applyDefaultsPromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          response.url().endsWith(`/api/matches/${match!.id}/draws/${draft.id}/colors`),
      );
      await page.getByRole('button', { name: 'Aplicar cores padrão' }).click();
      const applyDefaultsResponse = await applyDefaultsPromise;
      expect(applyDefaultsResponse.status()).toBe(200);
      const appliedDefaults = (await applyDefaultsResponse.json()) as Draw;
      expect(appliedDefaults.status).toBe('Draft');
      expect(
        [...appliedDefaults.teams].sort((a, b) => a.sortOrder - b.sortOrder).map((team) => team.color),
      ).toEqual(desiredActiveColors);
      await expect(page.getByText('Cores padrão do grupo aplicadas aos times.', { exact: true })).toBeVisible();
      await expectBoard(page, appliedDefaults);
      const defaultsFromApi = await getJson<Draw>(admin, `/api/matches/${match.id}/draw`);
      expect(
        [...defaultsFromApi.teams].sort((a, b) => a.sortOrder - b.sortOrder).map((team) => team.color),
      ).toEqual(desiredActiveColors);
      expect(teamSignature(defaultsFromApi)).toEqual(teamSignature(appliedDefaults));

      // Edição manual do elenco pela tela: move um jogador de linha do Time 1 para o Time 2.
      const movedMember = ordered[0].members.find((member) => member.role === 'Line');
      expect(movedMember, 'jogador de linha no Time 1 para mover manualmente').toBeTruthy();
      const destinationTeam = ordered[1];
      await page.getByRole('button', { name: 'Editar escalação' }).click();
      const manualEditor = page.locator('section[aria-label="Editar escalação"]');
      await expect(manualEditor).toBeVisible();
      await chooseByLabel(page, manualEditor.getByLabel(`Time de ${movedMember!.displayName}`, { exact: true }), destinationTeam.name);
      const rosterResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          response.url().endsWith(`/api/matches/${match!.id}/draws/${draft.id}/roster`),
      );
      await manualEditor.getByRole('button', { name: 'Salvar alterações' }).click();
      const rosterResponse = await rosterResponsePromise;
      expect(rosterResponse.status()).toBe(200);
      const editedDraw = (await rosterResponse.json()) as Draw;
      expect(editedDraw.id).toBe(draft.id);
      expect(editedDraw.status).toBe('Draft');
      const editedTeams = [...editedDraw.teams].sort((a, b) => a.sortOrder - b.sortOrder);
      const originAfterEdit = editedTeams.find((team) => team.id === ordered[0].id);
      const destinationAfterEdit = editedTeams.find((team) => team.id === destinationTeam.id);
      expect(originAfterEdit).toBeTruthy();
      expect(destinationAfterEdit).toBeTruthy();
      expect(
        originAfterEdit!.members.some((member) => member.playerProfileId === movedMember!.playerProfileId),
      ).toBe(false);
      expect(
        destinationAfterEdit!.members.some((member) => member.playerProfileId === movedMember!.playerProfileId),
      ).toBe(true);
      expect(editedTeams.map((team) => team.color)).toEqual(desiredActiveColors);
      await expect(
        page.getByText('Escalação atualizada. Revise o equilíbrio antes de confirmar.', { exact: true }),
      ).toBeVisible();
      await expect(teamCards(page).nth(0).getByText(movedMember!.displayName, { exact: true })).toHaveCount(0);
      await expect(teamCards(page).nth(1).getByText(movedMember!.displayName, { exact: true })).toBeVisible();
      await expectBoard(page, editedDraw);

      const editedFromApi = await getJson<Draw>(admin, `/api/matches/${match.id}/draw`);
      expect(teamSignature(editedFromApi)).toEqual(teamSignature(editedDraw));
      await page.reload();
      await expect(page.locator('section[aria-label="Times do sorteio"]')).toBeVisible();
      await expect(teamCards(page).nth(0).getByText(movedMember!.displayName, { exact: true })).toHaveCount(0);
      await expect(teamCards(page).nth(1).getByText(movedMember!.displayName, { exact: true })).toBeVisible();
      await expectBoard(page, editedFromApi);
      const editedAfterReload = await getJson<Draw>(admin, `/api/matches/${match.id}/draw`);
      expect(teamSignature(editedAfterReload)).toEqual(teamSignature(editedDraw));
      expect(
        [...editedAfterReload.teams].sort((a, b) => a.sortOrder - b.sortOrder).map((team) => team.color),
      ).toEqual(desiredActiveColors);

      // Atribuição das cores pela tela, uma por time, dentre as 4 cores parametrizadas.
      for (const [index, team] of ordered.entries()) {
        await assignTeamColor(page, match.id, draft.id, team.name, assignedColors[index]);
      }
      const draftWithColors = (await getJson<Draw>(admin, `/api/matches/${match.id}/draw`)) as Draw;
      expect(
        [...draftWithColors.teams].sort((a, b) => a.sortOrder - b.sortOrder).map((team) => team.color),
      ).toEqual(assignedColors);
      expect(new Set(assignedColors).size).toBe(assignedColors.length);
      expect(draftWithColors.teams.map((team) => team.name)).toEqual(['Time 1', 'Time 2', 'Time 3']);
      await expectBoard(page, draftWithColors);

      // A API recusa repetir cor entre times; o quadro permanece com uma cor por time.
      const teamTwo = ordered[1];
      const duplicatedColor = assignedColors[0];
      expect(assignedColors[1]).not.toBe(duplicatedColor);
      const duplicateColor = await admin.put(`/api/matches/${match.id}/draws/${draft.id}/colors`, {
        data: { teams: [{ teamId: teamTwo.id, color: duplicatedColor }] },
      });
      expect(duplicateColor.status()).toBe(400);
      expect((await duplicateColor.json() as { detail?: string }).detail).toBe(
        'Não repita a mesma cor em times do sorteio.',
      );
      const afterDuplicate = await getJson<Draw>(admin, `/api/matches/${match.id}/draw`);
      expect(teamSignature(afterDuplicate)).toEqual(teamSignature(draftWithColors));

      // Recarregar a tela lê o mesmo sorteio e as mesmas cores do servidor, sem estado local.
      await page.reload();
      await expect(page.getByRole('button', { name: 'Confirmar escalação' })).toBeVisible();
      await expect(page.getByText(`Semente do sorteio (${drawSeed})`, { exact: true })).toBeVisible();
      await expect(page.getByText('Não confirmado', { exact: true })).toBeVisible();
      await expectBoard(page, draftWithColors);
      const draftAfterReload = await getJson<Draw>(admin, `/api/matches/${match.id}/draw`);
      expect(draftAfterReload.id).toBe(draft.id);
      expect(teamSignature(draftAfterReload)).toEqual(teamSignature(draftWithColors));

      const confirmResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith(`/api/matches/${match!.id}/draw/${draft.id}/confirm`),
      );
      await page.getByRole('button', { name: 'Confirmar escalação' }).click();
      const confirmResponse = await confirmResponsePromise;
      expect(confirmResponse.status()).toBe(200);
      const confirmed = (await confirmResponse.json()) as Draw;
      expect(confirmed.id).toBe(draft.id);
      expect(confirmed.status).toBe('Confirmed');
      expect(teamSignature(confirmed)).toEqual(teamSignature(draftWithColors));

      await expect(page.getByText('Escalação confirmada.', { exact: true })).toBeVisible();
      await expect(page.getByText('Confirmado', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Iniciar partida' })).toBeVisible();

      const persistedConfirmed = await getJson<Draw>(admin, `/api/matches/${match.id}/draw`);
      expect(persistedConfirmed.id).toBe(draft.id);
      expect(persistedConfirmed.status).toBe('Confirmed');
      expect(teamSignature(persistedConfirmed)).toEqual(teamSignature(draftWithColors));
      expect(
        [...persistedConfirmed.teams].sort((a, b) => a.sortOrder - b.sortOrder).map((team) => team.color),
      ).toEqual(assignedColors);
      const drawn = await getJson<MatchDetail>(admin, `/api/matches/${match.id}`);
      expect(drawn.match.status).toBe('Drawn');

      // Edição manual a partir de um sorteio já CONFIRMED: PUT /roster volta à prévia e a partida
      // deixa de estar Drawn; a tela permite confirmar novamente.
      await page.getByRole('button', { name: 'Editar escalação' }).click();
      const confirmedEditor = page.locator('section[aria-label="Editar escalação"]');
      await expect(confirmedEditor).toBeVisible();
      await chooseByLabel(page, confirmedEditor.getByLabel(`Time de ${movedMember!.displayName}`, { exact: true }), ordered[0].name);
      const reconfirmRosterPromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          response.url().endsWith(`/api/matches/${match!.id}/draws/${draft.id}/roster`),
      );
      await confirmedEditor.getByRole('button', { name: 'Salvar alterações' }).click();
      const reconfirmRosterResponse = await reconfirmRosterPromise;
      expect(reconfirmRosterResponse.status()).toBe(200);
      const reEditedDraw = (await reconfirmRosterResponse.json()) as Draw;
      expect(reEditedDraw.id).toBe(draft.id);
      expect(reEditedDraw.status).toBe('Draft');
      expect(reEditedDraw.confirmedAt).toBeNull();
      const reEditedTeams = sortedTeams(reEditedDraw);
      const restoredOrigin = reEditedTeams.find((team) => team.id === ordered[0].id);
      const restoredDestination = reEditedTeams.find((team) => team.id === destinationTeam.id);
      expect(restoredOrigin!.members.some((member) => member.playerProfileId === movedMember!.playerProfileId)).toBe(true);
      expect(restoredDestination!.members.some((member) => member.playerProfileId === movedMember!.playerProfileId)).toBe(false);
      expect(reEditedTeams.map((team) => team.color)).toEqual(assignedColors);
      await expect(
        page.getByText('Escalação atualizada. Revise o equilíbrio antes de confirmar.', { exact: true }),
      ).toBeVisible();
      await expect(page.getByText('Não confirmado', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Confirmar escalação' })).toBeEnabled();
      await expect(page.getByRole('button', { name: 'Iniciar partida' })).toHaveCount(0);
      const afterInvalidation = await getJson<MatchDetail>(admin, `/api/matches/${match.id}`);
      expect(afterInvalidation.match.status).toBe('RegistrationClosed');
      const reEditedFromApi = await getJson<Draw>(admin, `/api/matches/${match.id}/draw`);
      expect(reEditedFromApi.status).toBe('Draft');
      expect(teamSignature(reEditedFromApi)).toEqual(teamSignature(reEditedDraw));

      const reconfirmResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith(`/api/matches/${match!.id}/draw/${draft.id}/confirm`),
      );
      await page.getByRole('button', { name: 'Confirmar escalação' }).click();
      const reconfirmResponse = await reconfirmResponsePromise;
      expect(reconfirmResponse.status()).toBe(200);
      const reconfirmed = (await reconfirmResponse.json()) as Draw;
      expect(reconfirmed.id).toBe(draft.id);
      expect(reconfirmed.status).toBe('Confirmed');
      expect(teamSignature(reconfirmed)).toEqual(teamSignature(reEditedDraw));
      await expect(page.getByText('Escalação confirmada.', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Iniciar partida' })).toBeVisible();
      const drawnAgain = await getJson<MatchDetail>(admin, `/api/matches/${match.id}`);
      expect(drawnAgain.match.status).toBe('Drawn');

      // Depois da reconfirmação, a recarga mantém a mesma escalação, as cores e o status confirmado.
      await page.reload();
      await expect(page.getByRole('button', { name: 'Iniciar partida' })).toBeVisible();
      await expect(page.getByText('Confirmado', { exact: true })).toBeVisible();
      await expectBoard(page, reEditedDraw);
      const confirmedAfterReload = await getJson<Draw>(admin, `/api/matches/${match.id}/draw`);
      expect(confirmedAfterReload.id).toBe(draft.id);
      expect(confirmedAfterReload.seed).toBe(drawSeed);
      expect(confirmedAfterReload.status).toBe('Confirmed');
      expect(teamSignature(confirmedAfterReload)).toEqual(teamSignature(reEditedDraw));
    } finally {
      try {
        if (snapshotTaken) await removeMatchesCreatedAfter(admin, groupId, activeBefore);
      } finally {
        try {
          if (baselineActiveColors && groupId) {
            await requireOk(
              await admin.put(`/api/groups/${groupId}/team-colors`, {
                data: { activeColors: baselineActiveColors },
              }),
              'Restaurar as cores ativas anteriores',
            );
          }
        } finally {
          for (const player of [...players].reverse()) await player.client.dispose();
          await admin.dispose();
        }
      }
    }
  });
});

test.describe('Contrato da API simulada do sorteio', () => {
  test('MOCK-DRAW-01 rejeita cores e elenco com drawId de outra partida ou desconhecido com 404', async ({ page }) => {
    await openMockDrawPage(page);
    const created = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`, { method: 'POST' });
    expect(created.status).toBe(200);
    const draw = created.body;
    const teams = sortedTeams(draw);
    const roster = rosterFromDraw(draw);
    const colors = { teams: [{ teamId: teams[0].id, color: 'Vermelho' }] };

    const crossMatchColors = await mockRequest(page, `/api/matches/${PAST_MATCH}/draws/${draw.id}/colors`, {
      method: 'PUT',
      body: colors,
    });
    expect(crossMatchColors.status).toBe(404);
    const crossMatchRoster = await mockRequest(page, `/api/matches/${PAST_MATCH}/draws/${draw.id}/roster`, {
      method: 'PUT',
      body: roster,
    });
    expect(crossMatchRoster.status).toBe(404);
    const unknownDraw = await mockRequest(page, `/api/matches/${MATCH}/draws/draw-inexistente/roster`, {
      method: 'PUT',
      body: roster,
    });
    expect(unknownDraw.status).toBe(404);

    const persisted = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`);
    expect(persisted.body.id).toBe(draw.id);
    expect(persisted.body.status).toBe('Draft');
    expect(sortedTeams(persisted.body).map((team) => team.color)).toEqual([null, null, null]);
  });

  test('MOCK-DRAW-02 gera id único a cada sorteio automático ou manual e invalida a prévia anterior', async ({ page }) => {
    const state = await openMockDrawPage(page);
    const first = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`, { method: 'POST' });
    const second = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`, { method: 'POST' });
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.id).not.toBe(first.body.id);

    const staleColors = await mockRequest(page, `/api/matches/${MATCH}/draws/${first.body.id}/colors`, {
      method: 'PUT',
      body: { teams: [{ teamId: sortedTeams(first.body)[0].id, color: 'Vermelho' }] },
    });
    expect(staleColors.status).toBe(404);

    const manualPayload = manualBody(splitConfirmedIds(state.match.confirmed.map((player) => player.playerProfileId)));
    const manualFirst = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw/manual`, {
      method: 'POST',
      body: manualPayload,
    });
    const manualSecond = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw/manual`, {
      method: 'POST',
      body: manualPayload,
    });
    expect(manualFirst.status).toBe(200);
    expect(manualSecond.status).toBe(200);
    expect(new Set([first.body.id, second.body.id, manualFirst.body.id, manualSecond.body.id]).size).toBe(4);

    const staleManual = await mockRequest(page, `/api/matches/${MATCH}/draws/${manualFirst.body.id}/roster`, {
      method: 'PUT',
      body: rosterFromDraw(manualSecond.body),
    });
    expect(staleManual.status).toBe(404);
  });

  test('MOCK-DRAW-03 recusa montagem manual e edição de elenco em partida em andamento ou encerrada', async ({ page }) => {
    const state = await openMockDrawPage(page);
    const created = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`, { method: 'POST' });
    const draw = created.body;
    const confirm = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw/${draw.id}/confirm`, { method: 'POST' });
    expect(confirm.status).toBe(200);
    const manualPayload = manualBody(splitConfirmedIds(state.match.confirmed.map((player) => player.playerProfileId)));
    const roster = rosterFromDraw(draw);

    state.match.match.status = 'InProgress';
    const inProgressManual = await mockRequest(page, `/api/matches/${MATCH}/draw/manual`, {
      method: 'POST',
      body: manualPayload,
    });
    expect(inProgressManual.status).toBe(400);
    const inProgressRoster = await mockRequest(page, `/api/matches/${MATCH}/draws/${draw.id}/roster`, {
      method: 'PUT',
      body: roster,
    });
    expect(inProgressRoster.status).toBe(400);
    const afterInProgress = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`);
    expect(afterInProgress.body.id).toBe(draw.id);
    expect(afterInProgress.body.status).toBe('Confirmed');

    state.match.match.status = 'Completed';
    const completedManual = await mockRequest(page, `/api/matches/${MATCH}/draw/manual`, {
      method: 'POST',
      body: manualPayload,
    });
    expect(completedManual.status).toBe(400);
    const completedRoster = await mockRequest(page, `/api/matches/${MATCH}/draws/${draw.id}/roster`, {
      method: 'PUT',
      body: roster,
    });
    expect(completedRoster.status).toBe(400);
    const afterCompleted = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`);
    expect(afterCompleted.body.id).toBe(draw.id);
    expect(afterCompleted.body.status).toBe('Confirmed');
  });

  test('MOCK-DRAW-04 recusa teamIds repetidos ou times faltando na edição do elenco', async ({ page }) => {
    await openMockDrawPage(page);
    const created = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`, { method: 'POST' });
    const teams = sortedTeams(created.body);
    const teamPayload = (team: DrawTeam, teamId = team.id, name = team.name) => ({
      teamId,
      name,
      members: team.members.map((member) => ({ playerProfileId: member.playerProfileId, role: member.role })),
    });

    const duplicateRoster = await mockRequest(page, `/api/matches/${MATCH}/draws/${created.body.id}/roster`, {
      method: 'PUT',
      body: {
        teams: [
          teamPayload(teams[0]),
          teamPayload(teams[1], teams[0].id, teams[1].name),
          teamPayload(teams[2]),
        ],
      },
    });
    expect(duplicateRoster.status).toBe(400);

    const missingRoster = await mockRequest(page, `/api/matches/${MATCH}/draws/${created.body.id}/roster`, {
      method: 'PUT',
      body: {
        teams: [
          teamPayload(teams[1]),
          {
            name: teams[1].name,
            members: teams[0].members.map((member) => ({ playerProfileId: member.playerProfileId, role: member.role })),
          },
          teamPayload(teams[2]),
        ],
      },
    });
    expect(missingRoster.status).toBe(400);
  });

  test('MOCK-DRAW-05 exige todos os confirmados alocados na montagem manual e na edição', async ({ page }) => {
    const state = await openMockDrawPage(page);
    const confirmedIds = state.match.confirmed.map((player) => player.playerProfileId);
    const missingId = confirmedIds[confirmedIds.length - 1];
    const manualPayload = manualBody(splitConfirmedIds(confirmedIds.slice(0, -1)));

    const manualResult = await mockRequest(page, `/api/matches/${MATCH}/draw/manual`, {
      method: 'POST',
      body: manualPayload,
    });
    expect(manualResult.status).toBe(400);

    const created = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`, { method: 'POST' });
    expect(created.status).toBe(200);
    const rosterResult = await mockRequest(page, `/api/matches/${MATCH}/draws/${created.body.id}/roster`, {
      method: 'PUT',
      body: rosterFromDraw(created.body, missingId),
    });
    expect(rosterResult.status).toBe(400);
  });

  test('MOCK-DRAW-06 recalcula métricas agregadas do sorteio ao montar e ao editar o elenco', async ({ page }) => {
    await openMockDrawPage(page);
    const manualResult = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw/manual`, {
      method: 'POST',
      body: {
        teams: [
          {
            name: 'Time 1',
            members: [
              { playerProfileId: 'p-13', role: 'Goalkeeper' },
              { playerProfileId: 'p-me', role: 'Line' },
              { playerProfileId: 'p-1', role: 'Line' },
              { playerProfileId: 'p-2', role: 'Line' },
              { playerProfileId: 'p-3', role: 'Line' },
              { playerProfileId: 'p-4', role: 'Line' },
              { playerProfileId: 'p-5', role: 'Line' },
            ],
          },
          {
            name: 'Time 2',
            members: [
              { playerProfileId: 'p-14', role: 'Goalkeeper' },
              { playerProfileId: 'p-6', role: 'Line' },
              { playerProfileId: 'p-7', role: 'Line' },
              { playerProfileId: 'p-12', role: 'Line' },
            ],
          },
          {
            name: 'Time 3',
            members: [
              { playerProfileId: 'p-8', role: 'Line' },
              { playerProfileId: 'p-9', role: 'Line' },
              { playerProfileId: 'p-10', role: 'Line' },
              { playerProfileId: 'p-11', role: 'Line' },
            ],
          },
        ],
      },
    });
    expect(manualResult.status).toBe(200);
    const manualDraw = manualResult.body;
    expect(manualDraw.lineCountSpread).toBe(3);
    expect(manualDraw.totalCountSpread).toBe(3);
    expect(manualDraw.lineSumSpread).toBeCloseTo(23.3, 5);
    expect(manualDraw.lineAverageSpread).toBeCloseTo(0.55, 5);
    expect(manualDraw.strengthDelta).toBeCloseTo(23.3, 5);
    expect(manualDraw.goalkeepersAssigned).toBe(2);
    expect(manualDraw.goalkeeperSpread).toBeCloseTo(0.3, 5);
    expect(manualDraw.blockers).toEqual([]);
    expect(manualDraw.canConfirm).toBe(true);

    const teams = sortedTeams(manualDraw);
    const editedResult = await mockRequest<Draw>(
      page,
      `/api/matches/${MATCH}/draws/${manualDraw.id}/roster`,
      {
        method: 'PUT',
        body: {
          teams: [
            {
              teamId: teams[0].id,
              name: teams[0].name,
              members: [
                { playerProfileId: 'p-13', role: 'Goalkeeper' },
                { playerProfileId: 'p-6', role: 'Line' },
                { playerProfileId: 'p-7', role: 'Line' },
                { playerProfileId: 'p-8', role: 'Line' },
              ],
            },
            {
              teamId: teams[1].id,
              name: teams[1].name,
              members: [
                { playerProfileId: 'p-14', role: 'Goalkeeper' },
                { playerProfileId: 'p-me', role: 'Line' },
                { playerProfileId: 'p-1', role: 'Line' },
                { playerProfileId: 'p-2', role: 'Line' },
              ],
            },
            {
              teamId: teams[2].id,
              name: teams[2].name,
              members: [
                { playerProfileId: 'p-3', role: 'Line' },
                { playerProfileId: 'p-4', role: 'Line' },
                { playerProfileId: 'p-5', role: 'Line' },
                { playerProfileId: 'p-9', role: 'Line' },
                { playerProfileId: 'p-10', role: 'Line' },
                { playerProfileId: 'p-11', role: 'Line' },
                { playerProfileId: 'p-12', role: 'Line' },
              ],
            },
          ],
        },
      },
    );
    expect(editedResult.status).toBe(200);
    const editedDraw = editedResult.body;
    expect(editedDraw.id).toBe(manualDraw.id);
    expect(editedDraw.status).toBe('Draft');
    expect(editedDraw.lineCountSpread).toBe(4);
    expect(editedDraw.totalCountSpread).toBe(3);
    expect(editedDraw.lineSumSpread).toBeCloseTo(31.8, 5);
    expect(editedDraw.lineAverageSpread).toBeCloseTo(0.63, 5);
    expect(editedDraw.strengthDelta).toBeCloseTo(31.8, 5);
    expect(editedDraw.goalkeepersAssigned).toBe(2);
    expect(editedDraw.goalkeeperSpread).toBeCloseTo(0.3, 5);
    expect(editedDraw.blockers).toEqual([]);
    expect(editedDraw.canConfirm).toBe(true);
  });

  test('MOCK-DRAW-07 confirmação valida matchId/drawId, mantém isLocked falso em Drawn e aceita edição', async ({ page }) => {
    const state = await openMockDrawPage(page);
    const created = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`, { method: 'POST' });
    expect(created.status).toBe(200);
    const draw = created.body;

    const wrongMatch = await mockRequest(page, `/api/matches/${PAST_MATCH}/draw/${draw.id}/confirm`, { method: 'POST' });
    expect(wrongMatch.status).toBe(404);
    const wrongDraw = await mockRequest(page, `/api/matches/${MATCH}/draw/draw-inexistente/confirm`, { method: 'POST' });
    expect(wrongDraw.status).toBe(404);
    const untouched = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`);
    expect(untouched.body.id).toBe(draw.id);
    expect(untouched.body.status).toBe('Draft');
    expect(state.match.match.status).not.toBe('Drawn');

    const confirmed = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw/${draw.id}/confirm`, { method: 'POST' });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.id).toBe(draw.id);
    expect(confirmed.body.status).toBe('Confirmed');
    expect(confirmed.body.isLocked).toBe(false);
    const afterConfirm = await mockRequest<MatchDetail>(page, `/api/matches/${MATCH}`);
    expect(afterConfirm.body.match.status).toBe('Drawn');

    const editAfterConfirm = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draws/${draw.id}/roster`, {
      method: 'PUT',
      body: rosterFromDraw(confirmed.body),
    });
    expect(editAfterConfirm.status).toBe(200);
    expect(editAfterConfirm.body.id).toBe(draw.id);
    expect(editAfterConfirm.body.status).toBe('Draft');
    expect(editAfterConfirm.body.isLocked).toBe(false);
    const afterEdit = await mockRequest<MatchDetail>(page, `/api/matches/${MATCH}`);
    expect(afterEdit.body.match.status).toBe('RegistrationClosed');
  });

  test('MOCK-DRAW-08 montagem manual usa posição (ignora teamId) e aceita nomes repetidos', async ({ page }) => {
    const state = await openMockDrawPage(page);
    const manualTeams = splitConfirmedIds(state.match.confirmed.map((player) => player.playerProfileId));
    const outOfOrderTeamIds = ['t-green', 't-orange', 't-black'];
    const manual = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw/manual`, {
      method: 'POST',
      body: {
        teams: manualTeams.map((members, index) => ({
          teamId: outOfOrderTeamIds[index],
          name: 'Time 1',
          members,
        })),
      },
    });
    expect(manual.status).toBe(200);
    const teams = sortedTeams(manual.body);
    expect(teams.map((team) => team.name)).toEqual(['Time 1', 'Time 2', 'Time 3']);
    expect(teams.map((team) => team.id)).toEqual(['t-orange', 't-black', 't-green']);
    expect(teams.map((team) => team.members.map((member) => member.playerProfileId))).toEqual(
      manualTeams.map((members) => members.map((member) => member.playerProfileId)),
    );
  });

  test('MOCK-DRAW-09 arredonda média de linha e spreads com half-to-even', async ({ page }) => {
    await openMockDrawPage(page);
    const manual = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw/manual`, {
      method: 'POST',
      body: {
        teams: [
          {
            name: 'Time 1',
            members: [
              { playerProfileId: 'p-4', role: 'Line' },
              { playerProfileId: 'p-7', role: 'Line' },
              { playerProfileId: 'p-8', role: 'Line' },
              { playerProfileId: 'p-11', role: 'Line' },
            ],
          },
          {
            name: 'Time 2',
            members: [
              { playerProfileId: 'p-12', role: 'Goalkeeper' },
              { playerProfileId: 'p-me', role: 'Line' },
              { playerProfileId: 'p-1', role: 'Line' },
              { playerProfileId: 'p-2', role: 'Line' },
              { playerProfileId: 'p-3', role: 'Line' },
            ],
          },
          {
            name: 'Time 3',
            members: [
              { playerProfileId: 'p-13', role: 'Goalkeeper' },
              { playerProfileId: 'p-14', role: 'Line' },
              { playerProfileId: 'p-5', role: 'Line' },
              { playerProfileId: 'p-6', role: 'Line' },
              { playerProfileId: 'p-9', role: 'Line' },
              { playerProfileId: 'p-10', role: 'Line' },
            ],
          },
        ],
      },
    });
    expect(manual.status).toBe(200);
    const byName = new Map(sortedTeams(manual.body).map((team) => [team.name, team]));
    expect(byName.get('Time 1')!.lineAverage).toBe(7.12);
    expect(byName.get('Time 2')!.lineAverage).toBe(8.08);
    expect(byName.get('Time 3')!.lineAverage).toBe(8.14);
    expect(manual.body.lineAverageSpread).toBe(1.02);
    expect(manual.body.lineSumSpread).toBe(12.2);
    expect(manual.body.goalkeeperSpread).toBe(0.9);
    expect(roundHalfToEven(0.125, 2)).toBe(0.12);
    expect(roundHalfToEven(0.135, 2)).toBe(0.14);
    expect(roundHalfToEven(0.12345, 4)).toBe(0.1234);
    expect(roundHalfToEven(0.12355, 4)).toBe(0.1236);
  });

  test('MOCK-DRAW-10 confirmação de rascunho é recusada em partida bloqueada mantendo Draft', async ({ page }) => {
    const state = await openMockDrawPage(page);
    const created = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`, { method: 'POST' });
    expect(created.status).toBe(200);

    for (const status of ['Draft', 'InProgress', 'AwaitingClose', 'Completed', 'Cancelled']) {
      state.match.match.status = status;
      const attempt = await mockRequest<{ message?: string }>(
        page,
        `/api/matches/${MATCH}/draw/${created.body.id}/confirm`,
        { method: 'POST' },
      );
      expect(attempt.status, `confirmar Draft em ${status}`).toBe(400);
      const currentDraw = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`);
      expect(currentDraw.status).toBe(200);
      expect(currentDraw.body.id).toBe(created.body.id);
      expect(currentDraw.body.status).toBe('Draft');
      expect(currentDraw.body.confirmedAt).toBeNull();
      const currentMatch = await mockRequest<MatchDetail>(page, `/api/matches/${MATCH}`);
      expect(currentMatch.body.match.status).toBe(status);
    }
  });

  test('MOCK-DRAW-11 confirmação idempotente zera canConfirm e usa critério completo de bloqueio em isLocked', async ({ page }) => {
    const state = await openMockDrawPage(page);
    const seeded = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`, { method: 'POST' });
    expect(seeded.status).toBe(200);
    state.draw!.status = 'Confirmed';
    state.draw!.canConfirm = true;
    const initialConfirmed = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw/${seeded.body.id}/confirm`, {
      method: 'POST',
    });
    expect(initialConfirmed.status).toBe(200);
    expect(initialConfirmed.body.id).toBe(seeded.body.id);
    expect(initialConfirmed.body.status).toBe('Confirmed');
    expect(initialConfirmed.body.canConfirm).toBe(false);
    expect(initialConfirmed.body.isLocked).toBe(false);
    const afterInitial = await mockRequest<MatchDetail>(page, `/api/matches/${MATCH}`);
    expect(afterInitial.body.match.status).toBe('RegistrationClosed');

    const created = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw`, { method: 'POST' });
    expect(created.status).toBe(200);
    const confirmed = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw/${created.body.id}/confirm`, {
      method: 'POST',
    });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.status).toBe('Confirmed');
    expect(confirmed.body.isLocked).toBe(false);
    expect(confirmed.body.canConfirm).toBe(false);
    expect(confirmed.body.confirmedAt).not.toBeNull();
    const afterConfirm = await mockRequest<MatchDetail>(page, `/api/matches/${MATCH}`);
    expect(afterConfirm.body.match.status).toBe('Drawn');

    // Em Drawn com snapshot antigo isLocked=true, a reconfirmação idempotente recalcula false pelo status.
    state.match.match.status = 'Drawn';
    state.draw!.isLocked = true;
    const drawnIdempotent = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw/${created.body.id}/confirm`, {
      method: 'POST',
    });
    expect(drawnIdempotent.status).toBe(200);
    expect(drawnIdempotent.body.id).toBe(created.body.id);
    expect(drawnIdempotent.body.status).toBe('Confirmed');
    expect(drawnIdempotent.body.isLocked).toBe(false);
    expect(drawnIdempotent.body.canConfirm).toBe(false);
    expect(drawnIdempotent.body.confirmedAt).toBe(confirmed.body.confirmedAt);
    const afterDrawnIdempotent = await mockRequest<MatchDetail>(page, `/api/matches/${MATCH}`);
    expect(afterDrawnIdempotent.body.match.status).toBe('Drawn');

    // Cada status bloqueado parte de um Confirmed com isLocked=false e recalcula true pelo status atual.
    for (const status of ['InProgress', 'AwaitingClose', 'Completed']) {
      state.draw!.isLocked = false;
      expect(state.draw!.isLocked).toBe(false);
      state.match.match.status = status;
      const idempotent = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draw/${created.body.id}/confirm`, {
        method: 'POST',
      });
      expect(idempotent.status, `reconfirmar em ${status}`).toBe(200);
      expect(idempotent.body.id).toBe(created.body.id);
      expect(idempotent.body.status).toBe('Confirmed');
      expect(idempotent.body.isLocked).toBe(true);
      expect(idempotent.body.canConfirm).toBe(false);
      expect(idempotent.body.confirmedAt).toBe(confirmed.body.confirmedAt);
      const afterIdempotent = await mockRequest<MatchDetail>(page, `/api/matches/${MATCH}`);
      expect(afterIdempotent.body.match.status).toBe(status);
    }

    // PUT /colors em partida bloqueada calcula isLocked=true e não carrega canConfirm=true do snapshot Draft.
    state.draw!.status = 'Draft';
    state.draw!.isLocked = false;
    state.draw!.canConfirm = true;
    state.match.match.status = 'AwaitingClose';
    const colorsLocked = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draws/${created.body.id}/colors`, {
      method: 'PUT',
      body: { teams: [{ teamId: sortedTeams(confirmed.body)[0].id, color: 'Vermelho' }] },
    });
    expect(colorsLocked.status).toBe(200);
    expect(colorsLocked.body.status).toBe('Draft');
    expect(colorsLocked.body.isLocked).toBe(true);
    expect(colorsLocked.body.canConfirm).toBe(false);

    // PUT /colors em sorteio já Confirmed (status != Draft) também força canConfirm=false.
    state.draw!.status = 'Confirmed';
    state.draw!.isLocked = false;
    state.draw!.canConfirm = true;
    state.match.match.status = 'Drawn';
    const colorsConfirmed = await mockRequest<Draw>(page, `/api/matches/${MATCH}/draws/${created.body.id}/colors`, {
      method: 'PUT',
      body: { teams: [{ teamId: sortedTeams(confirmed.body)[0].id, color: 'Verde' }] },
    });
    expect(colorsConfirmed.status).toBe(200);
    expect(colorsConfirmed.body.isLocked).toBe(false);
    expect(colorsConfirmed.body.canConfirm).toBe(false);
  });
});
