import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { adminClient, adminPhone, playerClient, testPassword } from './fixtures';

/**
 * Rankings e histórico (task 3.3 / rankings-ui): a rodada é executada de verdade pelo modo ao vivo
 * da API real (sorteio, gols normais e um gol contra, finalização e fechamento) e depois conferida
 * na web contra a API e o SQLite isolados. Nenhum resultado é gravado por seed: as fixtures preparam
 * apenas jogadores, notas, partida, sorteio confirmado e os eventos do jogo.
 *
 * O período de 2025-03 é usado porque o baseline compartilhado da suíte não tem rodadas nele; os
 * totais do Histórico são medidos como baseline + delta, e o estado vazio usa 2020-02.
 */

type Me = {
  playerProfileId: string;
  memberships: Array<{ groupId: string; role: string }>;
};

type Group = { id: string; timeZoneId: string };

type PlayerHandle = Awaited<ReturnType<typeof playerClient>>;

type MatchCreated = { id: string; groupId: string; title: string };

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

type TeamColors = {
  availableColors: string[];
  activeColors: string[];
};

type Draw = {
  id: string;
  matchId: string;
  status: string;
  teams: DrawTeam[];
};

type LiveGoal = {
  id: string;
  playerProfileId: string;
  displayName: string;
  ownGoal: boolean;
};

type LiveGame = {
  id: string;
  order: number;
  status: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number;
  awayScore: number;
  goals: LiveGoal[];
};

type LiveDay = {
  matchStatus: string;
  version: number;
  games: LiveGame[];
};

type Scorer = {
  playerProfileId: string;
  displayName: string;
  goals: number;
  position: number;
  isLeader: boolean;
};

type SeasonStats = {
  year: number;
  month: number | null;
  timeZoneId: string;
  monthScorers: Scorer[];
  yearScorers: Scorer[];
  colors: Array<{
    color: string;
    roundsWon: number;
    wins: number;
    draws: number;
    losses: number;
  }>;
  players: Array<{
    playerProfileId: string;
    displayName: string;
    roundsPlayed: number;
    roundsWon: number;
    gamesWon: number;
    goals: number;
    ownGoals: number;
    bestPlayer: number;
    bestGoalkeeper: number;
  }>;
  rounds: Array<{
    matchId: string;
    title: string | null;
    localDate: string;
    isLegacy: boolean;
    winnerColors: string[];
  }>;
};

type RoundResult = {
  matchId: string;
  isLegacy: boolean;
  revision: number | null;
  isCurrentRevision: boolean;
  teams: Array<{ teamId: string; name: string; color: string | null }>;
  games: LiveGame[];
  participants: Array<{
    playerProfileId: string;
    displayName: string;
    present: boolean;
    playedGoalkeeper: boolean;
    goals: number;
    ownGoals: number;
  }>;
  bestPlayerProfileId: string | null;
  bestPlayerName: string | null;
  bestPlayerProfileIds: string[] | null;
  bestPlayerNames: string[] | null;
  bestGoalkeeperProfileId: string | null;
  bestGoalkeeperName: string | null;
  bestGoalkeeperProfileIds: string[] | null;
  bestGoalkeeperNames: string[] | null;
};

type PlayerHistory = {
  playerProfileId: string;
  history: Array<{
    matchId: string;
    title: string | null;
    startsAt: string;
    status: string;
  }>;
};

const roundStartsAt = '2025-03-12T20:00:00.000Z';
const roundLocalDate = '2025-03-12';
const roundYear = 2025;
const roundMonth = 3;
const roundMonthQuery = '2025-03';
const roundTitle = 'Pelada de março do teste de rankings';
const emptyMonthQuery = '2020-02';
const emptyMonthLabel = 'FEVEREIRO';

async function requireOk(response: { ok(): boolean; status(): number; text(): Promise<string> }, action: string) {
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

async function seasonOf(
  client: APIRequestContext,
  groupId: string,
  year?: number,
  month?: number,
  all = false,
): Promise<SeasonStats> {
  const params = new URLSearchParams();
  if (all) params.set('all', 'true');
  else {
    if (year !== undefined) params.set('year', String(year));
    if (month !== undefined) params.set('month', String(month));
  }
  return getJson<SeasonStats>(client, `/api/groups/${groupId}/season?${params.toString()}`);
}

async function playerHistoryOf(client: APIRequestContext, playerProfileId: string): Promise<PlayerHistory> {
  return getJson<PlayerHistory>(client, `/api/players/${playerProfileId}/history`);
}

async function createRankingsMatch(admin: APIRequestContext, groupId: string): Promise<MatchCreated> {
  const response = await admin.post('/api/matches', {
    data: {
      groupId,
      title: roundTitle,
      startsAt: roundStartsAt,
      location: 'Arena Integrada dos Rankings',
      playerLimit: 12,
      openRegistrations: true,
    },
  });
  await requireOk(response, 'Criar a partida da rodada de rankings');
  return response.json() as Promise<MatchCreated>;
}

async function joinViaApi(client: APIRequestContext, matchId: string, slot: 'Line' | 'Goalkeeper' = 'Line') {
  const response = await client.post(`/api/matches/${matchId}/join`, { data: { slot } });
  await requireOk(response, 'Entrar na lista da rodada de rankings');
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
  await requireOk(response, 'Definir nota de goleiro da rodada');
}

/** Sorteio confirmado pela API com as cores atribuídas antes da confirmação. */
async function createConfirmedDraw(
  admin: APIRequestContext,
  matchId: string,
  seed: string,
  colors: [string, string, string],
): Promise<Draw> {
  const draftResponse = await admin.post(`/api/matches/${matchId}/draw`, { data: { seed } });
  await requireOk(draftResponse, 'Gerar sorteio da rodada de rankings');
  const draft = (await draftResponse.json()) as Draw;
  const ordered = [...draft.teams].sort((a, b) => a.sortOrder - b.sortOrder);
  const colorsResponse = await admin.put(`/api/matches/${matchId}/draws/${draft.id}/colors`, {
    data: { teams: ordered.map((team, index) => ({ teamId: team.id, color: colors[index] })) },
  });
  await requireOk(colorsResponse, 'Atribuir cores ao sorteio da rodada de rankings');
  const confirmResponse = await admin.post(`/api/matches/${matchId}/draw/${draft.id}/confirm`);
  await requireOk(confirmResponse, 'Confirmar escalação da rodada de rankings');
  return (await confirmResponse.json()) as Draw;
}

async function startLiveGame(
  admin: APIRequestContext,
  matchId: string,
  homeTeamId: string,
  awayTeamId: string,
  expectedVersion: number,
): Promise<LiveDay> {
  const response = await admin.post(`/api/matches/${matchId}/live/games`, {
    data: { homeTeamId, awayTeamId, expectedVersion },
  });
  await requireOk(response, 'Iniciar a partida da rodada de rankings');
  return (await response.json()) as LiveDay;
}

async function addLiveGoal(
  admin: APIRequestContext,
  matchId: string,
  gameId: string,
  playerProfileId: string,
  ownGoal: boolean,
  expectedVersion: number,
): Promise<LiveDay> {
  const response = await admin.post(`/api/matches/${matchId}/live/games/${gameId}/goals`, {
    data: { goalId: randomUUID(), playerProfileId, ownGoal, expectedVersion },
  });
  await requireOk(response, 'Lançar gol da rodada de rankings');
  return (await response.json()) as LiveDay;
}

async function finishLiveGame(
  admin: APIRequestContext,
  matchId: string,
  gameId: string,
  expectedVersion: number,
): Promise<LiveDay> {
  const response = await admin.post(`/api/matches/${matchId}/live/games/${gameId}/finish`, {
    data: { expectedVersion },
  });
  await requireOk(response, 'Finalizar a partida da rodada de rankings');
  return (await response.json()) as LiveDay;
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

const colorLabel = (team: DrawTeam) => team.color ?? team.name;

const rankRow = (page: Page, name: string) => page.locator('ol > li').filter({ hasText: name }).first();

async function expectRankRow(page: Page, name: string, position: string, value: string) {
  const row = rankRow(page, name);
  await expect(row, `linha de ${name}`).toBeVisible();
  await expect(row.getByText(position, { exact: true }), `posição de ${name}`).toBeVisible();
  await expect(row.locator('span').last(), `valor de ${name}`).toHaveText(value);
}

/** StatCard: rótulo em cima e número no último span da célula. */
async function expectStat(page: Page, label: string, value: number) {
  const labelNode = page.getByText(label, { exact: true }).first();
  await expect(labelNode, `rótulo ${label}`).toBeVisible();
  await expect(labelNode.locator('..').locator('span').last(), `valor de ${label}`).toHaveText(String(value));
}

/** StatCard do Perfil: rótulo em cima e valor no último span do card. */
async function expectStatCard(page: Page, label: string, value: string) {
  const labelNode = page.getByText(label, { exact: true }).first();
  await expect(labelNode, `rótulo ${label}`).toBeVisible();
  await expect(labelNode.locator('..').locator('span').last(), `valor de ${label}`).toHaveText(value);
}

async function expectHistoryRow(page: Page, name: string, games: number, wins: number, goals: number) {
  const table = page.getByRole('region', { name: 'GERAL · HISTÓRICO' });
  const row = table.getByRole('row').filter({ hasText: name });
  await expect(row, `linha do histórico de ${name}`).toHaveCount(1);
  await expect(row.getByRole('cell').nth(0), `jogos de ${name}`).toHaveText(String(games));
  await expect(row.getByRole('cell').nth(1), `vitórias de ${name}`).toHaveText(String(wins));
  await expect(row.getByRole('cell').nth(2), `gols de ${name}`).toHaveText(String(goals));
}

test.describe('Rankings: período sem rodadas', () => {
  test('INT-RANKINGS-03 link direto abre o filtro e mostra os estados vazios do período', async ({ page }) => {
    test.setTimeout(60_000);
    const client = await adminClient();
    try {
      const group = await groupOf(client);
      await login(page, adminPhone);
      await page.goto(`/rankings?aba=premios&mes=${emptyMonthQuery}`);

      await expect(page.getByRole('tab', { name: 'Prêmios' })).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('heading', { name: new RegExp(`CRAQUES DE\\s+${emptyMonthLabel}`) })).toBeVisible();
      await expect(page.getByText('Sem prêmios no período.', { exact: true }).first()).toBeVisible();
      await expect(
        page.getByText(`Fuso ${group.timeZoneId} · Gol contra não conta · Empate divide a liderança.`, { exact: true }),
      ).toBeVisible();

      await page.getByRole('tab', { name: 'Cores' }).click();
      await expect(page).toHaveURL(new RegExp(`aba=cores.*mes=${emptyMonthQuery}`));
      await expect(page.getByRole('heading', { name: new RegExp(`CORES EM\\s+${emptyMonthLabel}`) })).toBeVisible();
      await expect(page.getByText('Sem rodadas no período', { exact: true })).toBeVisible();
      await expect(page.getByText('Nenhuma rodada fechada neste filtro.', { exact: true })).toBeVisible();

      await page.getByRole('tab', { name: 'Artilharia' }).click();
      await expect(page).toHaveURL(new RegExp(`aba=artilharia.*mes=${emptyMonthQuery}`));
      await expect(page.getByText('Sem gols no período.', { exact: true }).first()).toBeVisible();
    } finally {
      await client.dispose();
    }
  });
});

test.describe('Rankings e histórico: partida concluída', () => {
  test('INT-RANKINGS-01/02 rodada executada alimenta rankings e histórico do jogador', async ({ page }) => {
    test.setTimeout(180_000);
    const admin = await adminClient();
    const players: PlayerHandle[] = [];
    let groupId = '';
    let activeBefore: string[] = [];
    let snapshotTaken = false;
    try {
      const group = await groupOf(admin);
      groupId = group.id;
      activeBefore = await activeMatchIds(admin, group.id);
      snapshotTaken = true;

      const teamColors = await getJson<TeamColors>(admin, `/api/groups/${group.id}/team-colors`);
      expect(teamColors.availableColors, 'catálogo com as 4 cores parametrizadas').toEqual([
        'Vermelho',
        'Verde',
        'Laranja',
        'Preto',
      ]);
      expect(teamColors.activeColors).toHaveLength(3);

      const baselineAll = await seasonOf(admin, group.id, undefined, undefined, true);
      const baselinePeriod = await seasonOf(admin, group.id, roundYear, roundMonth);
      expect(baselinePeriod.rounds, 'mês da rodada sem resíduo de outra spec').toHaveLength(0);

      const match = await createRankingsMatch(admin, group.id);
      const handles: Array<{ handle: PlayerHandle; me: Me }> = [];
      for (let index = 0; index < 9; index += 1) {
        const label = index < 3 ? `Ranking Goleiro ${index + 1}` : `Ranking Jogador ${index + 1}`;
        const handle = await playerClient(label);
        players.push(handle);
        const me = await meOf(handle.client);
        // A lista de goleiros só aceita quem o admin já marcou como apto para o gol.
        if (index < 3) await setGoalkeeperRating(admin, group.id, me.playerProfileId, 9 - index);
        await joinViaApi(handle.client, match.id, index < 3 ? 'Goalkeeper' : 'Line');
        handles.push({ handle, me });
      }

      const draw = await createConfirmedDraw(admin, match.id, 'integracao-rankings-historico', [
        'Vermelho',
        'Preto',
        'Verde',
      ]);
      const red = draw.teams.find((team) => colorLabel(team) === 'Vermelho');
      const black = draw.teams.find((team) => colorLabel(team) === 'Preto');
      const green = draw.teams.find((team) => colorLabel(team) === 'Verde');
      expect(red, 'time Vermelho no sorteio').toBeTruthy();
      expect(black, 'time Preto no sorteio').toBeTruthy();
      expect(green, 'Time 3 com cor Verde atribuída').toBeTruthy();
      expect(red!.name).toBe('Time 1');
      expect(black!.name).toBe('Time 2');
      expect(green!.name).toBe('Time 3');
      expect(red!.color).toBe('Vermelho');
      expect(black!.color).toBe('Preto');
      expect(green!.color).toBe('Verde');
      const redLine = red!.members.filter((member) => member.role === 'Line');
      const blackLine = black!.members.filter((member) => member.role === 'Line');
      expect(redLine.length, 'dois jogadores de linha no Vermelho').toBeGreaterThanOrEqual(2);
      expect(blackLine.length, 'dois jogadores de linha no Preto').toBeGreaterThanOrEqual(2);
      const scorerA = redLine[0];
      const scorerB = redLine[1];
      const scorerC = blackLine[0];
      const ownGoalScorer = blackLine[1];
      const redKeeper = red!.members.find((member) => member.role === 'Goalkeeper');
      const blackKeeper = black!.members.find((member) => member.role === 'Goalkeeper');
      expect(redKeeper, 'goleiro do Vermelho').toBeTruthy();
      expect(blackKeeper, 'goleiro do Preto').toBeTruthy();

      // Vermelho 5 x 1 Preto: A e B marcam 2 cada, C marca 1 e o segundo do Preto faz um gol contra.
      let live = await startLiveGame(admin, match.id, red!.id, black!.id, 0);
      expect(live.games, 'um confronto ao vivo').toHaveLength(1);
      const gameId = live.games[0].id;
      const addGoal = async (playerProfileId: string, ownGoal: boolean) => {
        live = await addLiveGoal(admin, match.id, gameId, playerProfileId, ownGoal, live.version);
      };
      await addGoal(scorerA.playerProfileId, false);
      await addGoal(scorerA.playerProfileId, false);
      await addGoal(scorerB.playerProfileId, false);
      await addGoal(scorerB.playerProfileId, false);
      await addGoal(scorerC.playerProfileId, false);
      await addGoal(ownGoalScorer.playerProfileId, true);
      live = await finishLiveGame(admin, match.id, gameId, live.version);
      expect(live.games[0].status).toBe('Finished');
      expect(live.games[0].homeScore).toBe(5);
      expect(live.games[0].awayScore).toBe(1);
      expect(live.games[0].goals).toHaveLength(6);

      const closeResponse = await admin.post(`/api/matches/${match.id}/result/round`, {
        data: {
          expectedLiveVersion: live.version,
          bestPlayerProfileIds: [scorerA.playerProfileId, scorerB.playerProfileId],
          bestGoalkeeperProfileIds: [redKeeper!.playerProfileId, blackKeeper!.playerProfileId],
          notes: 'Rodada executada pela suíte de rankings',
        },
      });
      await requireOk(closeResponse, 'Fechar a rodada de rankings');
      const round = (await closeResponse.json()) as RoundResult;

      const season = await seasonOf(admin, group.id, roundYear, roundMonth);
      const allSeason = await seasonOf(admin, group.id, undefined, undefined, true);
      const scorerAHandle = handles.find((entry) => entry.me.playerProfileId === scorerA.playerProfileId);
      expect(scorerAHandle, 'handle do autor A').toBeTruthy();
      const scorerAHistory = await playerHistoryOf(scorerAHandle!.handle.client, scorerA.playerProfileId);

      // Oráculo da API real: a rodada fechada deriva dos eventos lançados no modo ao vivo.
      expect(round.isLegacy).toBe(false);
      expect(round.revision).toBe(1);
      expect(round.isCurrentRevision).toBe(true);
      expect(round.games).toHaveLength(1);
      expect(round.games[0].homeScore).toBe(5);
      expect(round.games[0].awayScore).toBe(1);
      expect(round.participants.filter((participant) => participant.present)).toHaveLength(9);
      expect(round.participants.find((participant) => participant.playerProfileId === ownGoalScorer.playerProfileId)?.ownGoals).toBe(1);
      expect(round.participants.find((participant) => participant.playerProfileId === ownGoalScorer.playerProfileId)?.goals).toBe(0);
      expect(round.teams.find((team) => team.teamId === red!.id)).toMatchObject({ name: 'Time 1', color: 'Vermelho' });
      expect(round.teams.find((team) => team.teamId === black!.id)).toMatchObject({ name: 'Time 2', color: 'Preto' });
      expect(round.teams.find((team) => team.teamId === green!.id)).toMatchObject({ name: 'Time 3', color: 'Verde' });
      expect(round.bestPlayerProfileId).toBe(scorerA.playerProfileId);
      expect(round.bestPlayerName).toBe(scorerA.displayName);
      expect(round.bestPlayerProfileIds).toEqual([scorerA.playerProfileId, scorerB.playerProfileId]);
      expect(round.bestPlayerNames).toEqual([scorerA.displayName, scorerB.displayName]);
      expect(round.bestGoalkeeperProfileId).toBe(redKeeper!.playerProfileId);
      expect(round.bestGoalkeeperName).toBe(redKeeper!.displayName);
      expect(round.bestGoalkeeperProfileIds).toEqual([redKeeper!.playerProfileId, blackKeeper!.playerProfileId]);
      expect(round.bestGoalkeeperNames).toEqual([redKeeper!.displayName, blackKeeper!.displayName]);

      const roundOfSeason = season.rounds.find((item) => item.matchId === match.id);
      expect(roundOfSeason, 'rodada no período de 2025-03').toBeTruthy();
      expect(roundOfSeason!.localDate).toBe(roundLocalDate);
      expect(roundOfSeason!.title).toBe(roundTitle);
      expect(roundOfSeason!.winnerColors).toEqual(['Vermelho']);
      expect(season.colors.map((row) => row.color)).toEqual(['Vermelho', 'Verde', 'Laranja', 'Preto']);
      expect(season.monthScorers).toHaveLength(3);
      const scorers = new Map(season.monthScorers.map((scorer) => [scorer.playerProfileId, scorer]));
      expect(scorers.get(scorerA.playerProfileId)).toMatchObject({ goals: 2, position: 1, isLeader: true });
      expect(scorers.get(scorerB.playerProfileId)).toMatchObject({ goals: 2, position: 1, isLeader: true });
      expect(scorers.get(scorerC.playerProfileId)).toMatchObject({ goals: 1, position: 3, isLeader: false });
      expect(scorers.has(ownGoalScorer.playerProfileId), 'gol contra fora da artilharia').toBe(false);
      const redRow = season.colors.find((color) => color.color === 'Vermelho');
      expect(redRow).toMatchObject({ roundsWon: 1, wins: 1, draws: 0, losses: 0 });
      const orangeRow = season.colors.find((color) => color.color === 'Laranja');
      expect(orangeRow, 'Laranja não foi atribuída nesta rodada').toMatchObject({
        roundsWon: 0,
        wins: 0,
        draws: 0,
        losses: 0,
      });
      const ownGoalRow = season.players.find((player) => player.playerProfileId === ownGoalScorer.playerProfileId);
      expect(ownGoalRow).toMatchObject({ goals: 0, ownGoals: 1 });
      const bestPlayerRow = season.players.find((player) => player.playerProfileId === scorerA.playerProfileId);
      expect(bestPlayerRow).toMatchObject({ roundsPlayed: 1, roundsWon: 1, gamesWon: 1, goals: 2, bestPlayer: 1 });
      const secondBestPlayerRow = season.players.find((player) => player.playerProfileId === scorerB.playerProfileId);
      expect(secondBestPlayerRow).toMatchObject({ roundsPlayed: 1, roundsWon: 1, gamesWon: 1, goals: 2, bestPlayer: 1 });
      const bestKeeperRow = season.players.find((player) => player.playerProfileId === redKeeper!.playerProfileId);
      expect(bestKeeperRow).toMatchObject({ roundsPlayed: 1, bestGoalkeeper: 1 });
      const secondKeeperRow = season.players.find((player) => player.playerProfileId === blackKeeper!.playerProfileId);
      expect(secondKeeperRow).toMatchObject({ roundsPlayed: 1, bestGoalkeeper: 1 });

      const baselineGoals = baselineAll.players.reduce((sum, player) => sum + player.goals, 0);
      const baselineAthletes = baselineAll.players.filter((player) => player.roundsPlayed > 0).length;
      expect(allSeason.rounds.length - baselineAll.rounds.length).toBe(1);
      expect(allSeason.players.reduce((sum, player) => sum + player.goals, 0) - baselineGoals).toBe(5);
      expect(allSeason.players.filter((player) => player.roundsPlayed > 0).length - baselineAthletes).toBe(9);

      // A rodada também aparece no histórico individual do autor A.
      expect(scorerAHistory.history).toHaveLength(1);
      expect(scorerAHistory.history[0]).toMatchObject({
        matchId: match.id,
        title: roundTitle,
        status: 'Participated',
      });

      await login(page, scorerAHandle!.handle.phone);
      await page.goto(`/rankings?aba=artilharia&mes=${roundMonthQuery}`);

      const leaders = season.monthScorers.filter((scorer) => scorer.isLeader).map((scorer) => scorer.displayName);
      expect(leaders).toHaveLength(2);
      const leaderPhrase = `${leaders.join(' e ')} dividem a liderança · 2 gols`;
      await expect(page.getByRole('heading', { name: /ARTILHEIRO DE\s+MARÇO/ })).toBeVisible();
      await expect(page.getByText(leaderPhrase, { exact: true }).first()).toBeVisible();
      await expectRankRow(page, scorerA.displayName, '1º', '2');
      await expectRankRow(page, scorerB.displayName, '1º', '2');
      await expectRankRow(page, scorerC.displayName, '3º', '1');
      await expect(rankRow(page, scorerA.displayName).getByText('Você', { exact: true })).toBeVisible();
      await expect(rankRow(page, scorerB.displayName).getByText('Você', { exact: true })).toHaveCount(0);
      await expect(
        page.locator('ol > li').filter({ hasText: ownGoalScorer.displayName }),
        'gol contra não entra na artilharia',
      ).toHaveCount(0);
      await expect(
        page.getByText(`Fuso ${group.timeZoneId} · Gol contra não conta · Empate divide a liderança.`, { exact: true }),
      ).toBeVisible();

      // Recarga: o resultado continua o mesmo, sem depender do estado do cliente.
      await page.reload();
      await expect(page.getByText(leaderPhrase, { exact: true }).first()).toBeVisible();
      await expectRankRow(page, scorerA.displayName, '1º', '2');
      await expectRankRow(page, scorerC.displayName, '3º', '1');

      // Cores e rodadas: as 4 cores aparecem e o Vermelho venceu o único jogo como campeão do dia.
      await page.getByRole('tab', { name: 'Cores' }).click();
      await expect(page).toHaveURL(new RegExp(`aba=cores.*mes=${roundMonthQuery}`));
      await expect(page.getByRole('heading', { name: /CORES EM\s+MARÇO/ })).toBeVisible();
      await expect(page.locator('[data-color-row]')).toHaveCount(4);
      const redShare = page.locator('[data-color-row="Vermelho"]');
      await expect(redShare).toContainText('1 vitória');
      await expect(redShare).toContainText('100%');
      const orangeShare = page.locator('[data-color-row="Laranja"]');
      await expect(orangeShare).toContainText('0 vitórias');
      await expect(orangeShare).toContainText('0%');
      await expect(page.locator('[data-color-row="Verde"]')).toBeVisible();
      await expect(page.locator('[data-color-row="Preto"]')).toBeVisible();
      await expect(page.getByText(`12/03/2025 · ${roundTitle}`, { exact: true })).toBeVisible();
      await expect(page.getByText('Campeão do dia: Vermelho', { exact: true })).toBeVisible();
      await expect(page.getByText('Fechada', { exact: true })).toBeVisible();

      // Prêmios: os dois melhores jogadores e os dois melhores goleiros do mês saem da rodada executada.
      await page.getByRole('tab', { name: 'Prêmios' }).click();
      await expect(page.getByRole('heading', { name: /CRAQUES DE\s+MARÇO/ })).toBeVisible();
      await expectRankRow(page, scorerA.displayName, '1º', '1');
      await expectRankRow(page, scorerB.displayName, '1º', '1');
      await expectRankRow(page, redKeeper!.displayName, '1º', '1');
      await expectRankRow(page, blackKeeper!.displayName, '1º', '1');

      // Histórico: totais medidos como baseline + delta e a linha do jogador logado.
      await page.getByRole('tab', { name: 'Histórico' }).click();
      await expect(page.getByRole('heading', { name: /GERAL · HISTÓRICO/ })).toBeVisible();
      await expectStat(page, 'RODADAS', baselineAll.rounds.length + 1);
      await expectStat(page, 'GOLS', baselineGoals + 5);
      await expectStat(page, 'ATLETAS', baselineAthletes + 9);
      await expectHistoryRow(page, scorerA.displayName, 1, 1, 2);
      await expectHistoryRow(page, scorerB.displayName, 1, 1, 2);
      await expectHistoryRow(page, ownGoalScorer.displayName, 1, 0, 0);
      await expect(
        page.getByRole('region', { name: 'GERAL · HISTÓRICO' }).getByRole('row').filter({ hasText: scorerA.displayName }),
      ).toContainText('Você');

      await page.reload();
      await expect(page.getByRole('heading', { name: /GERAL · HISTÓRICO/ })).toBeVisible();
      await expectHistoryRow(page, scorerA.displayName, 1, 1, 2);

      // Histórico individual: a partida concluída aparece no perfil do jogador logado.
      await page.goto('/perfil');
      await expect(page.getByRole('heading', { name: 'Histórico' })).toBeVisible();
      const historyItem = page.getByRole('listitem').filter({ hasText: roundTitle });
      await expect(historyItem).toHaveCount(1);
      await expect(historyItem).toContainText('Participou');
      await expectStatCard(page, 'PARTIDAS', '1');
    } finally {
      try {
        if (snapshotTaken) await removeMatchesCreatedAfter(admin, groupId, activeBefore);
      } finally {
        for (const player of [...players].reverse()) await player.client.dispose();
        await admin.dispose();
      }
    }
  });
});
