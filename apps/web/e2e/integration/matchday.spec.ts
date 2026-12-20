import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { adminClient, adminPhone, playerClient, testPassword } from './fixtures';

/**
 * Dia de jogo (task 3.2 / MATCHDAY-ADMIN-UI): o admin inicia a partida, lança e desfaz gols,
 * decide o empate nos pênaltis, edita a checagem, corrige a presença e conclui o dia pela web,
 * contra a API real sobre SQLite isolado. As fixtures preparam somente jogadores, notas,
 * mensalidade e o sorteio confirmado — o resultado testado nasce das ações na web.
 */

type Me = {
  playerProfileId: string;
  memberships: Array<{ groupId: string; role: string }>;
};

type Group = { id: string; timeZoneId: string };

type PlayerHandle = Awaited<ReturnType<typeof playerClient>>;

type MatchCreated = { id: string; groupId: string; title: string };

type MatchDetail = {
  match: { id: string; status: string; confirmedCount: number };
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
  teams: DrawTeam[];
};

type LiveGoal = {
  id: string;
  playerProfileId: string;
  displayName: string;
  ownGoal: boolean;
  teamCreditedId: string;
};

type PenaltySave = { goalkeeperProfileId: string; displayName: string; count: number };

type LiveGame = {
  id: string;
  order: number;
  status: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number;
  awayScore: number;
  decidedByPenalties: boolean;
  goals: LiveGoal[];
  penaltyWinnerTeamId: string | null;
  winnerTeamId: string | null;
  penaltySaves: PenaltySave[];
};

type LivePlayer = {
  playerProfileId: string;
  displayName: string;
  teamId: string;
  present: boolean;
  playedGoalkeeper: boolean;
  goals: number;
  penaltySaves: number;
  photoUrl?: string | null;
};

type LiveDay = {
  matchId: string;
  matchStatus: string;
  version: number;
  teams: Array<{ id: string; name: string; color: string | null }>;
  games: LiveGame[];
  players: LivePlayer[];
  suggestedNext: { homeTeamId: string; awayTeamId: string } | null;
};

type RoundResult = {
  matchId: string;
  isLegacy: boolean;
  revision: number | null;
  isCurrentRevision: boolean;
  games: Array<{
    order: number;
    homeTeamId: string;
    awayTeamId: string;
    homeScore: number;
    awayScore: number;
    status: string;
    goals: Array<{ playerProfileId: string; displayName: string }>;
    penaltyWinnerTeamId: string | null;
    winnerTeamId: string | null;
  }>;
  participants: Array<{ playerProfileId: string; displayName: string; present: boolean; playedGoalkeeper: boolean }>;
  bestPlayerProfileId: string | null;
  bestPlayerName: string | null;
  bestPlayerProfileIds?: string[] | null;
  bestPlayerNames?: string[] | null;
  bestGoalkeeperProfileId: string | null;
  bestGoalkeeperName: string | null;
  bestGoalkeeperProfileIds?: string[] | null;
  bestGoalkeeperNames?: string[] | null;
  revisions: Array<{ revision: number; isCurrent: boolean; reason: string | null }>;
};

type AdminMatchFee = {
  matchFeeId: string | null;
  playerProfileId: string;
  status: string;
  amount: number;
  dueAt?: string | null;
};

type PaymentSettings = { defaultMatchDayFee: number };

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

async function createMatchdayMatch(admin: APIRequestContext, groupId: string, title: string): Promise<MatchCreated> {
  const response = await admin.post('/api/matches', {
    data: {
      groupId,
      title,
      // Vinte minutos à frente: a partida é a próxima ativa sem colidir com as fixtures persistentes.
      startsAt: new Date(Date.now() + 20 * 60_000).toISOString(),
      location: 'Arena Integrada do Dia de Jogo',
      playerLimit: 12,
      openRegistrations: true,
    },
  });
  await requireOk(response, 'Criar partida do dia de jogo');
  return response.json() as Promise<MatchCreated>;
}

async function joinViaApi(client: APIRequestContext, matchId: string) {
  const response = await client.post(`/api/matches/${matchId}/join`);
  await requireOk(response, 'Entrar na lista do dia de jogo');
}

async function setGoalkeeperRating(admin: APIRequestContext, groupId: string, playerProfileId: string, goalkeeperRating: number) {
  const response = await admin.put(`/api/groups/${groupId}/players/${playerProfileId}/ratings`, {
    data: { lineRating: 4, canPlayGoalkeeper: true, goalkeeperRating },
  });
  await requireOk(response, 'Definir nota de goleiro');
}

/** Sorteio confirmado pela API: pré-condição do dia (o sorteio em si é coberto pela task 3.1). */
async function createConfirmedDraw(admin: APIRequestContext, matchId: string, seed: string): Promise<Draw> {
  const draftResponse = await admin.post(`/api/matches/${matchId}/draw`, { data: { seed } });
  await requireOk(draftResponse, 'Gerar sorteio');
  const draft = (await draftResponse.json()) as Draw;
  const ordered = [...draft.teams].sort((a, b) => a.sortOrder - b.sortOrder);
  const colors = ['Laranja', 'Preto', 'Verde'];
  const colorsResponse = await admin.put(`/api/matches/${matchId}/draws/${draft.id}/colors`, {
    data: { teams: ordered.map((team, index) => ({ teamId: team.id, color: colors[index] })) },
  });
  await requireOk(colorsResponse, 'Atribuir cores ao sorteio');
  const confirmResponse = await admin.post(`/api/matches/${matchId}/draw/${draft.id}/confirm`);
  await requireOk(confirmResponse, 'Confirmar escalação');
  return (await confirmResponse.json()) as Draw;
}

async function startGameViaApi(admin: APIRequestContext, matchId: string, homeTeamId: string, awayTeamId: string, expectedVersion: number) {
  const response = await admin.post(`/api/matches/${matchId}/live/games`, {
    data: { homeTeamId, awayTeamId, expectedVersion },
  });
  await requireOk(response, 'Iniciar partida ao vivo');
  return (await response.json()) as LiveDay;
}

async function liveOf(admin: APIRequestContext, matchId: string): Promise<LiveDay> {
  return getJson<LiveDay>(admin, `/api/matches/${matchId}/live`);
}

async function roundOrNull(admin: APIRequestContext, matchId: string): Promise<RoundResult | null> {
  const response = await admin.get(`/api/matches/${matchId}/result/round`);
  if (response.status() === 404) return null;
  await requireOk(response, 'Consultar súmula da rodada');
  return (await response.json()) as RoundResult;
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
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Abre o PlayerSelect (single ou multi) e devolve o listbox em portal. */
async function openPlayerSelect(page: Page, trigger: Locator) {
  await trigger.click();
  const listbox = page.getByRole('listbox');
  await expect(listbox).toBeVisible();
  return listbox;
}

async function pickSinglePlayer(page: Page, trigger: Locator, name: string) {
  const listbox = await openPlayerSelect(page, trigger);
  await listbox.getByRole('option', { name: new RegExp(`^${escapeRegExp(name)}(?:\\s|$)`) }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

async function pickMultiplePlayers(page: Page, label: string, names: string[]) {
  const trigger = page.getByRole('button', { name: new RegExp(`^${escapeRegExp(label)}:`) });
  const listbox = await openPlayerSelect(page, trigger);
  for (const name of names) {
    await listbox.getByRole('option', { name: new RegExp(`^${escapeRegExp(name)}(?:\\s|$)`) }).click();
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  return trigger;
}

test.describe('Dia de jogo e súmula', () => {
  test('INT-MATCHDAY-01 / MATCHDAY-ADMIN-UI-04/05/07/08/09/10/11 jogo ao vivo, presença e fechamento persistem', async ({ page }) => {
    test.setTimeout(180_000);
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
      const settings = await getJson<PaymentSettings>(admin, `/api/groups/${groupId}/payments/settings`);

      match = await createMatchdayMatch(admin, group.id, `Dia de jogo integrado ${Date.now()}`);
      for (let index = 0; index < 6; index += 1) {
        const player = await playerClient(`Dia de jogo ${index + 1}`);
        players.push(player);
        await joinViaApi(player.client, match.id);
      }

      // Três goleiros com nota (um por cor) e a sexta jogadora mensalista: ela não paga diária.
      for (let index = 0; index < 3; index += 1) {
        const me = await meOf(players[index].client);
        await setGoalkeeperRating(admin, group.id, me.playerProfileId, 9 - index);
      }
      const monthlyMe = await meOf(players[5].client);
      const membership = await admin.post(`/api/groups/${group.id}/memberships`, {
        data: { playerProfileId: monthlyMe.playerProfileId },
      });
      await requireOk(membership, 'Tornar a sexta jogadora mensalista');

      const draw = await createConfirmedDraw(admin, match.id, 'integracao-dia-de-jogo');
      const orange = draw.teams.find((team) => colorLabel(team) === 'Laranja')!;
      const black = draw.teams.find((team) => colorLabel(team) === 'Preto')!;
      const green = draw.teams.find((team) => colorLabel(team) === 'Verde')!;
      const orangeLine = orange.members.find((member) => member.role === 'Line')!;
      const blackLine = black.members.find((member) => member.role === 'Line')!;
      // Ausente sem gols e sem mensalidade: a API recusa desmarcar quem tem gol lançado.
      const absentPlayer = [orange, black, green]
        .flatMap((team) => team.members)
        .find(
          (member) =>
            member.playerProfileId !== monthlyMe.playerProfileId &&
            member.playerProfileId !== orangeLine.playerProfileId &&
            member.playerProfileId !== blackLine.playerProfileId,
        )!;
      const scoredByBlack = blackLine;
      const allMembers = [orange, black, green].flatMap((team) => team.members);
      const bestPlayers = allMembers
        .filter((member) => member.role === 'Line' && member.playerProfileId !== absentPlayer.playerProfileId)
        .slice(0, 2);
      const bestKeepers = allMembers
        .filter((member) => member.role === 'Goalkeeper' && member.playerProfileId !== absentPlayer.playerProfileId)
        .slice(0, 2);
      expect(bestPlayers, 'dois melhores jogadores presentes').toHaveLength(2);
      expect(bestKeepers, 'dois melhores goleiros presentes').toHaveLength(2);
      const saveKeeper = [orange, black]
        .map((team) => team.members.find((member) => member.role === 'Goalkeeper'))
        .find((member): member is DrawMember => Boolean(member) && member!.playerProfileId !== absentPlayer.playerProfileId)!;

      await login(page, adminPhone);
      await page.goto('/admin/registro');
      const daySelect = page.getByLabel('Dia da pelada');
      await expect(daySelect).toBeVisible();
      await daySelect.selectOption(match.id);
      await expect(page.getByRole('button', { name: 'Iniciar Partida #1' })).toBeVisible();

      await page.getByLabel('Cor 1').selectOption({ label: 'Laranja' });
      await page.getByLabel('Cor 2').selectOption({ label: 'Preto' });
      const startResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' && response.url().endsWith(`/api/matches/${match!.id}/live/games`),
      );
      await page.getByRole('button', { name: 'Iniciar Partida #1' }).click();
      expect((await startResponsePromise).status()).toBe(201);
      await expect(page.getByRole('heading', { name: /Partida #1 · ao vivo/i })).toBeVisible();

      let live = await liveOf(admin, match.id);
      expect(live.matchStatus).toBe('InProgress');
      expect(live.games).toHaveLength(1);
      expect(live.games[0].status).toBe('InProgress');
      expect(live.games[0].homeTeamId).toBe(orange.id);
      expect(live.games[0].awayTeamId).toBe(black.id);
      expect(live.players.every((player) => player.photoUrl === null || typeof player.photoUrl === 'string')).toBe(true);

      // Um segundo confronto não pode começar enquanto o primeiro está em andamento.
      const secondGame = await admin.post(`/api/matches/${match.id}/live/games`, {
        data: { homeTeamId: green.id, awayTeamId: black.id, expectedVersion: live.version },
      });
      expect(secondGame.status()).toBe(409);
      expect((await secondGame.json() as { code?: string }).code).toBe('game_in_progress');
      expect((await liveOf(admin, match.id)).games).toHaveLength(1);

      // A web impede concluir o dia com a partida aberta e a API recusa o mesmo fechamento.
      await page.getByRole('tab', { name: 'Fim' }).click();
      const conclude = page.getByRole('button', { name: 'Concluir dia e lançar diárias' });
      await expect(conclude).toBeDisabled();
      await expect(page.getByText('Lance ao menos uma partida antes de concluir o dia.')).toBeVisible();
      const closeWhileLive = await admin.post(`/api/matches/${match.id}/result/round`, {
        data: { expectedLiveVersion: live.version },
      });
      expect(closeWhileLive.status()).toBe(409);
      expect((await closeWhileLive.json() as { code?: string }).code).toBe('game_in_progress');
      expect(await roundOrNull(admin, match.id)).toBeNull();
      await page.getByRole('tab', { name: /Ao vivo/ }).click();

      const expectScore = async (color: 'Laranja' | 'Preto', score: number) => {
        await expect(page.locator(`[aria-label="${color} ${score} gols"]`)).toBeVisible();
      };
      const addGoal = async (name: string, color: 'Laranja' | 'Preto', score: number) => {
        const responsePromise = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            response.url().endsWith(`/api/matches/${match!.id}/live/games/${live.games[0].id}/goals`),
        );
        await page.getByRole('button', { name: `Gol de ${name} (${color})` }).click();
        expect((await responsePromise).status()).toBe(200);
        await expectScore(color, score);
      };
      const undoGoal = async (color: 'Laranja' | 'Preto', score: number) => {
        const responsePromise = page.waitForResponse(
          (response) =>
            response.request().method() === 'DELETE' && response.url().includes(`/api/matches/${match!.id}/live/games/`),
        );
        await page.getByRole('button', { name: 'Desfazer o último gol de' }).click();
        expect((await responsePromise).status()).toBe(200);
        await expectScore(color, score);
        await expect(page.getByText('Gol desfeito', { exact: true })).toBeVisible();
      };

      await addGoal(orangeLine.displayName, 'Laranja', 1);
      await addGoal(orangeLine.displayName, 'Laranja', 2);
      await addGoal(blackLine.displayName, 'Preto', 1);
      // Desfazer global do Stitch 16b: remove o evento mais recente, de qualquer cor.
      await undoGoal('Preto', 0);
      await undoGoal('Laranja', 1);
      await addGoal(blackLine.displayName, 'Preto', 1);

      // Empate: a tela só libera a finalização depois de escolher quem venceu nos pênaltis.
      await expect(page.getByText('Empate · disputa de pênaltis')).toBeVisible();
      const finishGame = page.getByRole('button', { name: 'Finalizar Partida #1 e preparar #2' });
      await expect(finishGame).toBeDisabled();
      await expect(page.getByText('Empate: escolha quem ganhou nos pênaltis.')).toBeVisible();
      await page
        .getByRole('group', { name: 'Empate · disputa de pênaltis' })
        .getByText('Laranja', { exact: true })
        .click();
      await expect(finishGame).toBeEnabled();

      // Contrato real do SavesCounter no LiveTab: +1 grava a defesa de pênalti na súmula do jogo em andamento.
      const saveResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          response.url().endsWith(`/api/matches/${match!.id}/live/games/${live.games[0].id}`),
      );
      await page.getByRole('button', { name: `Mais uma defesa de pênalti de ${saveKeeper.displayName}` }).click();
      expect((await saveResponsePromise).status()).toBe(200);
      await expect(page.getByText(`Defesa de pênalti de ${saveKeeper.displayName} salva.`, { exact: true })).toBeVisible();
      await expect(page.getByLabel(`1 defesas de ${saveKeeper.displayName}`)).toBeVisible();
      live = await liveOf(admin, match.id);
      expect(live.games[0].penaltySaves).toEqual([
        { goalkeeperProfileId: saveKeeper.playerProfileId, displayName: saveKeeper.displayName, count: 1 },
      ]);
      // Em jogo, a defesa fica no confronto; o agregado por jogador só entra depois de finalizar.
      expect(live.players.find((player) => player.playerProfileId === saveKeeper.playerProfileId)?.penaltySaves).toBe(0);
      const finishResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith(`/api/matches/${match!.id}/live/games/${live.games[0].id}/finish`),
      );
      await finishGame.click();
      expect((await finishResponsePromise).status()).toBe(200);

      live = await liveOf(admin, match.id);
      expect(live.games[0].status).toBe('Finished');
      expect(live.games[0].homeScore).toBe(1);
      expect(live.games[0].awayScore).toBe(1);
      expect(live.games[0].decidedByPenalties).toBe(true);
      expect(live.games[0].penaltyWinnerTeamId).toBe(orange.id);
      expect(live.games[0].winnerTeamId).toBe(orange.id);
      expect(live.games[0].penaltySaves).toEqual([
        { goalkeeperProfileId: saveKeeper.playerProfileId, displayName: saveKeeper.displayName, count: 1 },
      ]);
      expect(live.players.find((player) => player.playerProfileId === saveKeeper.playerProfileId)?.penaltySaves).toBe(1);

      // Recarga no meio do dia: o placar e o vencedor continuam os mesmos.
      await page.reload();
      await expect(daySelect).toBeVisible();
      await daySelect.selectOption(match.id);
      await expect(page.getByRole('heading', { name: /Partida #2/ })).toBeVisible();
      await expect(page.getByText(/Quem ganha fica: Laranja venceu a anterior/)).toBeVisible();
      await page.getByRole('tab', { name: /Checagem/ }).click();
      await expect(page.getByText('Laranja 1 × 1 Preto · pênaltis: Laranja', { exact: true })).toBeVisible();
      await expect(page.getByText('Vencedor: Laranja', { exact: true })).toBeVisible();
      await expect(page.getByText('Dia em andamento', { exact: true })).toBeVisible();

      const standingsTable = page.getByRole('region', { name: 'Tabela do dia' });
      const orangeRowBefore = standingsTable.getByRole('row').filter({ hasText: 'Laranja' });
      await expect(orangeRowBefore.getByRole('cell').nth(1)).toHaveText('1');
      await expect(orangeRowBefore.getByRole('cell').nth(2)).toHaveText('1');

      // Checagem: editar a partida recalcula a tabela do dia e persiste na API.
      await page.getByRole('button', { name: /^Editar partida 1:/ }).click();
      const editor = page.getByRole('group', { name: 'Editar Partida #1' });
      await editor.getByRole('button', { name: 'Adicionar gol' }).click();
      const newGoalNumber = live.games[0].goals.length + 1;
      const authorTrigger = editor.getByRole('button', {
        name: new RegExp(`^Autor do gol ${newGoalNumber}:`),
      });
      await pickSinglePlayer(page, authorTrigger, scoredByBlack.displayName);
      await expect(editor.getByRole('button', { name: new RegExp(`^Autor do gol ${newGoalNumber}:`) })).toContainText(
        scoredByBlack.displayName,
      );
      const editResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          response.url().includes(`/api/matches/${match!.id}/live/games/`),
      );
      await editor.getByRole('button', { name: 'Salvar partida' }).click();
      expect((await editResponsePromise).status()).toBe(200);
      await expect(page.getByText('Laranja 1 × 2 Preto', { exact: true })).toBeVisible();
      await expect(page.getByText('Partida corrigida.', { exact: true })).toBeVisible();

      const orangeRowAfter = standingsTable.getByRole('row').filter({ hasText: 'Laranja' });
      const blackRowAfter = standingsTable.getByRole('row').filter({ hasText: 'Preto' });
      await expect(orangeRowAfter.getByRole('cell').nth(1)).toHaveText('0');
      await expect(orangeRowAfter.getByRole('cell').nth(2)).toHaveText('0');
      await expect(orangeRowAfter.getByRole('cell').nth(3)).toHaveText('1');
      await expect(blackRowAfter.getByRole('cell').nth(1)).toHaveText('1');
      await expect(blackRowAfter.getByRole('cell').nth(5)).toHaveText('2');

      live = await liveOf(admin, match.id);
      expect(live.games[0].status).toBe('Finished');
      expect(live.games[0].homeScore).toBe(1);
      expect(live.games[0].awayScore).toBe(2);
      expect(live.games[0].winnerTeamId).toBe(black.id);
      expect(live.games[0].penaltyWinnerTeamId).toBeNull();
      expect(live.games[0].goals).toHaveLength(3);

      // Presença: uma avulsa marcada como ausente não recebe diária; a mensalista continua presente.
      await page.getByRole('tab', { name: 'Fim' }).click();
      await expect(page.getByText(/5 avulsos presentes receberão diária de R\$\s*25,00/)).toBeVisible();
      await page.getByRole('button', { name: 'Ver todos os 6 jogadores' }).click();
      // O CloseDayTab lê a defesa de pênalti agregada do confronto finalizado no resumo de presença.
      await expect(page.getByText(/1 defesas pên\./).first()).toBeVisible();
      const presenceButton = page.getByRole('button', { name: `${absentPlayer.displayName} presente` });
      await expect(presenceButton).toHaveAttribute('aria-pressed', 'true');
      const presenceResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith(`/api/matches/${match!.id}/live/presence`),
      );
      await presenceButton.click();
      expect((await presenceResponsePromise).status()).toBe(200);
      await expect(page.getByText(`${absentPlayer.displayName}: ausente.`, { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: `${absentPlayer.displayName} presente` })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await expect(page.getByText(/4 avulsos presentes receberão diária de R\$\s*25,00/)).toBeVisible();

      live = await liveOf(admin, match.id);
      expect(live.players.find((player) => player.playerProfileId === absentPlayer.playerProfileId)?.present).toBe(false);
      expect(live.players.filter((player) => player.present)).toHaveLength(5);
      const presentAfterAbsence = live.players.filter((player) => player.present).length;
      const keepersAfterAbsence = live.players.filter((player) => player.present && player.playedGoalkeeper).length;

      // Recarga: a ausência continua marcada e o resumo de diárias usa o estado real.
      await page.reload();
      await expect(daySelect).toBeVisible();
      await daySelect.selectOption(match.id);
      await page.getByRole('tab', { name: 'Fim' }).click();
      await expect(page.getByText(`${presentAfterAbsence} presentes · ${keepersAfterAbsence} no gol`, { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Ver todos os 6 jogadores' }).click();
      await expect(page.getByRole('button', { name: `${absentPlayer.displayName} presente` })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await expect(page.getByText(/4 avulsos presentes receberão diária de R\$\s*25,00/)).toBeVisible();

      // Melhores do dia (PlayerSelect multi) e conclusão com lançamento das diárias.
      const bestTrigger = await pickMultiplePlayers(
        page,
        'Melhores da partida',
        bestPlayers.map((member) => member.displayName),
      );
      await expect(bestTrigger).toContainText(bestPlayers[0].displayName);
      await expect(bestTrigger).toContainText(bestPlayers[1].displayName);
      const keeperTrigger = await pickMultiplePlayers(
        page,
        'Melhores goleiros',
        bestKeepers.map((member) => member.displayName),
      );
      await expect(keeperTrigger).toContainText(bestKeepers[0].displayName);
      await expect(keeperTrigger).toContainText(bestKeepers[1].displayName);
      const concludeDay = page.getByRole('button', { name: 'Concluir dia e lançar diárias' });
      await expect(concludeDay).toBeEnabled();
      await concludeDay.click();
      const dialog = page.getByRole('alertdialog', { name: 'Concluir a pelada?' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText(/As diárias de 4 avulsos \(R\$\s*25,00\) serão lançadas agora/)).toBeVisible();
      await expect(dialog.getByText(/vencimento hoje às 23:59/)).toBeVisible();
      const closeResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' && response.url().endsWith(`/api/matches/${match!.id}/result/round`),
      );
      await dialog.getByRole('button', { name: 'Confirmar e lançar diárias' }).click();
      expect((await closeResponsePromise).status()).toBe(200);
      await expect(page.getByText(/Rodada concluída · 4 diárias lançadas/)).toBeVisible();
      await expect(page.getByText('Pelada do dia concluída. Rankings e perfis já contam este dia.')).toBeVisible();

      const round = await roundOrNull(admin, match.id);
      expect(round).not.toBeNull();
      expect(round!.isLegacy).toBe(false);
      expect(round!.revision).toBe(1);
      expect(round!.isCurrentRevision).toBe(true);
      expect(round!.games).toHaveLength(1);
      expect(round!.games[0].status).toBe('Finished');
      expect(round!.games[0].homeScore).toBe(1);
      expect(round!.games[0].awayScore).toBe(2);
      expect(round!.games[0].goals).toHaveLength(3);
      expect(round!.participants.filter((participant) => participant.present)).toHaveLength(5);
      expect(round!.participants.find((participant) => participant.playerProfileId === absentPlayer.playerProfileId)?.present).toBe(false);
      const expectedBestIds = bestPlayers.map((member) => member.playerProfileId);
      const expectedBestNames = bestPlayers.map((member) => member.displayName);
      const expectedKeeperIds = bestKeepers.map((member) => member.playerProfileId);
      const expectedKeeperNames = bestKeepers.map((member) => member.displayName);
      expect(round!.bestPlayerProfileId).toBe(expectedBestIds[0]);
      expect(round!.bestPlayerName).toBe(expectedBestNames[0]);
      expect(round!.bestPlayerProfileIds).toEqual(expectedBestIds);
      expect(round!.bestPlayerNames).toEqual(expectedBestNames);
      expect(round!.bestGoalkeeperProfileId).toBe(expectedKeeperIds[0]);
      expect(round!.bestGoalkeeperName).toBe(expectedKeeperNames[0]);
      expect(round!.bestGoalkeeperProfileIds).toEqual(expectedKeeperIds);
      expect(round!.bestGoalkeeperNames).toEqual(expectedKeeperNames);
      expect(round!.revisions).toHaveLength(1);

      const completed = await getJson<MatchDetail>(admin, `/api/matches/${match.id}`);
      expect(completed.match.status).toBe('Completed');
      live = await liveOf(admin, match.id);
      expect(live.matchStatus).toBe('Completed');
      expect(live.games).toHaveLength(1);
      expect(live.games[0].awayScore).toBe(2);

      // Diárias: só os quatro avulsos presentes; mensalista e ausente ficam sem cobrança.
      const fees = await getJson<AdminMatchFee[]>(admin, `/api/groups/${groupId}/matches/${match.id}/fees`);
      const launched = fees.filter((fee) => fee.matchFeeId !== null);
      const expectedLaunched = round!.participants
        .filter((participant) => participant.present && participant.playerProfileId !== monthlyMe.playerProfileId)
        .map((participant) => participant.playerProfileId)
        .sort();
      expect(launched.map((fee) => fee.playerProfileId).sort()).toEqual(expectedLaunched);
      expect(launched).toHaveLength(4);
      expect(launched.every((fee) => fee.status === 'Pending')).toBe(true);
      expect(launched.every((fee) => fee.amount === settings.defaultMatchDayFee)).toBe(true);
      expect(launched.every((fee) => Boolean(fee.dueAt))).toBe(true);
      expect(fees.some((fee) => fee.playerProfileId === monthlyMe.playerProfileId)).toBe(false);
      // O ausente sai da lista de diárias do admin (registro vira Absent no fechamento).
      expect(fees.some((fee) => fee.playerProfileId === absentPlayer.playerProfileId)).toBe(false);

      // Recarga depois do fechamento: a checagem e o resultado da rodada continuam iguais.
      await page.reload();
      await expect(daySelect).toBeVisible();
      await daySelect.selectOption(match.id);
      await expect(page.getByText('Dia concluído', { exact: true })).toBeVisible();
      await page.getByRole('tab', { name: 'Fim' }).click();
      await expect(page.getByText(/Rodada concluída/)).toBeVisible();
      await expect(
        page.getByText(`Melhor Jogador: ${expectedBestNames.join(', ')}`, { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(`Melhor Goleiro: ${expectedKeeperNames.join(', ')}`, { exact: true }),
      ).toBeVisible();
      const roundAfterReload = await roundOrNull(admin, match.id);
      expect(roundAfterReload!.revision).toBe(1);
      expect(roundAfterReload!.games[0].awayScore).toBe(2);

      // Transição inválida: um dia concluído não volta a InProgress nem muda o estado persistido.
      const invalidTransition = await admin.post(`/api/matches/${match.id}/transition`, {
        data: { status: 'InProgress' },
      });
      expect(invalidTransition.status()).toBe(400);
      expect((await invalidTransition.json() as { detail?: string }).detail).toBe(
        'Transição de Completed para InProgress não é permitida.',
      );
      expect((await getJson<MatchDetail>(admin, `/api/matches/${match.id}`)).match.status).toBe('Completed');
    } finally {
      try {
        if (snapshotTaken) await removeMatchesCreatedAfter(admin, groupId, activeBefore);
      } finally {
        for (const player of [...players].reverse()) await player.client.dispose();
        await admin.dispose();
      }
    }
  });

  test('INT-MATCHDAY-02 transições inválidas são recusadas sem alterar a súmula', async () => {
    test.setTimeout(90_000);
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

      const match = await createMatchdayMatch(admin, group.id, `Transições inválidas ${Date.now()}`);
      for (let index = 0; index < 3; index += 1) {
        const player = await playerClient(`Transição Jogador ${index + 1}`);
        players.push(player);
        await joinViaApi(player.client, match.id);
      }
      const draw = await createConfirmedDraw(admin, match.id, 'integracao-transicoes');
      const home = draw.teams[0];
      const away = draw.teams[1];

      const started = await startGameViaApi(admin, match.id, home.id, away.id, 0);
      expect(started.matchStatus).toBe('InProgress');
      expect(started.games).toHaveLength(1);
      expect(started.games[0].status).toBe('InProgress');

      // Fechar o dia com partida em andamento é recusado e não cria revisão.
      const closeWhileLive = await admin.post(`/api/matches/${match.id}/result/round`, {
        data: { expectedLiveVersion: started.version },
      });
      expect(closeWhileLive.status()).toBe(409);
      expect((await closeWhileLive.json() as { code?: string }).code).toBe('game_in_progress');
      expect(await roundOrNull(admin, match.id)).toBeNull();

      // Nenhuma transição de status fora da máquina de estados é aceita.
      for (const status of ['RegistrationOpen', 'RegistrationClosed', 'Drawn']) {
        const invalid = await admin.post(`/api/matches/${match.id}/transition`, { data: { status } });
        expect(invalid.status(), `transição InProgress -> ${status}`).toBe(400);
        expect((await invalid.json() as { detail?: string }).detail).toBe(
          `Transição de InProgress para ${status} não é permitida.`,
        );
      }

      const detail = await getJson<MatchDetail>(admin, `/api/matches/${match.id}`);
      expect(detail.match.status).toBe('InProgress');
      const live = await liveOf(admin, match.id);
      expect(live.version).toBe(started.version);
      expect(live.games).toHaveLength(1);
      expect(live.games[0].status).toBe('InProgress');
      expect(live.games[0].goals).toHaveLength(0);
    } finally {
      try {
        if (snapshotTaken) await removeMatchesCreatedAfter(admin, groupId, activeBefore);
      } finally {
        for (const player of [...players].reverse()) await player.client.dispose();
        await admin.dispose();
      }
    }
  });

  test('INT-MATCHDAY-03 usuário sem papel não inicia, altera presença, fecha nem transiciona o dia', async ({ page }) => {
    test.setTimeout(90_000);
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

      const match = await createMatchdayMatch(admin, group.id, `Papel restrito ${Date.now()}`);
      for (let index = 0; index < 3; index += 1) {
        const player = await playerClient(`Papel restrito ${index + 1}`);
        players.push(player);
        await joinViaApi(player.client, match.id);
      }
      const draw = await createConfirmedDraw(admin, match.id, 'integracao-papel-restrito');
      const members = draw.teams.flatMap((team) => team.members);
      const playerMe = await meOf(players[0].client);
      expect(playerMe.memberships[0]?.role).toBe('Player');

      await login(page, players[0].phone);
      await page.goto('/admin/registro');
      await expect(page.getByRole('heading', { name: 'Área restrita' })).toBeVisible();
      await expect(page.getByText('Só administradores do grupo acessam o painel de admin.')).toBeVisible();

      const transition = await page.request.post(`/api/matches/${match.id}/transition`, {
        data: { status: 'InProgress' },
      });
      expect(transition.status()).toBe(403);
      expect((await transition.json() as { code?: string }).code).toBe('forbidden');

      const start = await page.request.post(`/api/matches/${match.id}/live/games`, {
        data: { homeTeamId: draw.teams[0].id, awayTeamId: draw.teams[1].id, expectedVersion: 0 },
      });
      expect(start.status()).toBe(403);
      expect((await start.json() as { code?: string }).code).toBe('forbidden');

      const presence = await page.request.put(`/api/matches/${match.id}/live/presence`, {
        data: {
          expectedVersion: 0,
          presence: members.map((member) => ({ playerProfileId: member.playerProfileId, present: false, playedGoalkeeper: false })),
        },
      });
      expect(presence.status()).toBe(403);
      expect((await presence.json() as { code?: string }).code).toBe('forbidden');

      const close = await page.request.post(`/api/matches/${match.id}/result/round`, {
        data: { expectedLiveVersion: 0 },
      });
      expect(close.status()).toBe(403);
      expect((await close.json() as { code?: string }).code).toBe('forbidden');

      // Controle positivo: o jogador é membro e consegue ler a súmula, mas ela continua intacta.
      const read = await page.request.get(`/api/matches/${match.id}/live`);
      expect(read.ok()).toBe(true);
      const live = (await read.json()) as LiveDay;
      expect(live.matchStatus).toBe('Drawn');
      expect(live.games).toHaveLength(0);
      expect(live.version).toBe(0);

      const detail = await getJson<MatchDetail>(admin, `/api/matches/${match.id}`);
      expect(detail.match.status).toBe('Drawn');
      expect(await roundOrNull(admin, match.id)).toBeNull();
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
