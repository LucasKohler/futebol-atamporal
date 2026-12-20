import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { adminClient, adminPhone, playerClient, testPassword } from './fixtures';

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
  members: DrawMember[];
};

type Draw = {
  id: string;
  matchId: string;
  seed: string;
  status: string;
  teamCount: number;
  algorithmVersion: string | null;
  goalkeepersAssigned: number;
  blockers: string[];
  canConfirm: boolean;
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

async function joinViaApi(client: APIRequestContext, matchId: string) {
  const response = await client.post(`/api/matches/${matchId}/join`);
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
    await expect(colorSelect).toHaveValue(team.color ?? '');
    const usedByOthers = teams.filter((other) => other.id !== team.id && other.color).map((other) => other.color as string);
    for (const color of availableColors) {
      const option = colorSelect.locator('option').filter({ hasText: color });
      if (usedByOthers.includes(color)) await expect(option, `${color} repetida no ${team.name}`).toBeDisabled();
      else await expect(option, `${color} disponível no ${team.name}`).toBeEnabled();
    }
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
  await page.getByLabel(`Cor do ${teamName}`).selectOption(color);
  const response = await responsePromise;
  expect(response.status(), `atribuir ${color} ao ${teamName}`).toBe(200);
  await expect(page.getByText(`Cor ${color} aplicada ao ${teamName}.`, { exact: true })).toBeVisible();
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
        await joinViaApi(player.client, match.id);
        if (isGoalkeeper) {
          const me = await meOf(player.client);
          await setGoalkeeperRating(admin, group.id, me.playerProfileId, goalkeeperRatings[index]);
        }
      }

      const upcoming = await getJson<MatchDetail>(admin, `/api/matches/upcoming?groupId=${group.id}`);
      expect(upcoming.match.id).toBe(match.id);
      expect(upcoming.match.confirmedCount).toBe(9);

      await page.context().clearCookies();
      await login(page, adminPhone);
      await page.goto('/admin/sorteio');
      await expect(page.getByRole('button', { name: 'Sortear times' })).toBeVisible();
      await expect(page.getByText('9 confirmados', { exact: false })).toBeVisible();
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
      await manualEditor.getByLabel(`Time de ${movedMember!.displayName}`, { exact: true }).selectOption({
        label: destinationTeam.name,
      });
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

      // Depois da confirmação, a recarga mantém a mesma escalação, as cores e o status confirmado.
      await page.reload();
      await expect(page.getByRole('button', { name: 'Iniciar partida' })).toBeVisible();
      await expect(page.getByText('Confirmado', { exact: true })).toBeVisible();
      await expectBoard(page, draftWithColors);
      const confirmedAfterReload = await getJson<Draw>(admin, `/api/matches/${match.id}/draw`);
      expect(confirmedAfterReload.id).toBe(draft.id);
      expect(confirmedAfterReload.seed).toBe(drawSeed);
      expect(confirmedAfterReload.status).toBe('Confirmed');
      expect(teamSignature(confirmedAfterReload)).toEqual(teamSignature(draftWithColors));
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
