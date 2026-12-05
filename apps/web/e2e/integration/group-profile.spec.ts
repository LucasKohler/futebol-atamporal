import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { adminClient, adminPhone, playerClient, testPassword } from './fixtures';

type Me = {
  id: string;
  phone: string;
  registeredName: string;
  nickname: string | null;
  playerProfileId: string;
  memberships: Array<{ groupId: string; role: string }>;
};

type Group = {
  id: string;
  name: string;
  slug: string;
  timeZoneId: string;
  role: string;
};

type GroupPlayer = {
  playerProfileId: string;
  registeredName: string;
  nickname: string | null;
  lineRating: number;
  canPlayGoalkeeper: boolean;
  goalkeeperRating: number | null;
};

async function currentMe(client: APIRequestContext): Promise<Me> {
  const response = await client.get('/api/auth/me');
  expect(response.ok()).toBe(true);
  return response.json() as Promise<Me>;
}

async function currentGroup(client: APIRequestContext): Promise<Group> {
  const response = await client.get('/api/groups/current');
  expect(response.ok()).toBe(true);
  return response.json() as Promise<Group>;
}

async function listGroupPlayers(client: APIRequestContext, groupId: string): Promise<GroupPlayer[]> {
  const response = await client.get(`/api/groups/${groupId}/players`);
  expect(response.ok()).toBe(true);
  return response.json() as Promise<GroupPlayer[]>;
}

/**
 * Espera a hidratação antes de enviar o formulário e só segue depois que a sessão
 * foi aplicada pela web. Sem isso, um clique cedo demais vira submit nativo e perde os campos.
 */
async function login(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Mostrar senha' }).click();
  await expect(page.getByRole('button', { name: 'Ocultar senha' })).toBeVisible();
  await page.locator('#phone').fill(phone);
  await page.locator('#password').fill(testPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

test.describe('Grupo e perfil', () => {
  test('PLAYER-PROFILE-UI-01 perfil instalado oculta o convite de instalação', async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        if (query.includes('display-mode: standalone')) {
          return {
            matches: true,
            media: query,
            onchange: null,
            addListener: () => undefined,
            removeListener: () => undefined,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            dispatchEvent: () => false,
          } as unknown as MediaQueryList;
        }
        return original(query);
      };
    });

    const player = await playerClient('Perfil Grupo Instalado');
    try {
      await login(page, player.phone);
      await expect(page).not.toHaveURL(/\/login$/);
      await page.goto('/perfil');

      await expect(page.getByRole('heading', { name: 'Perfil Grupo Instalado' })).toBeVisible();
      await expect(page.getByText('Avisos no celular')).toBeVisible();
      await expect(page.getByText('App no celular')).toHaveCount(0);

      await page.reload();
      await expect(page.getByText('Avisos no celular')).toBeVisible();
      await expect(page.getByText('App no celular')).toHaveCount(0);
    } finally {
      await player.client.dispose();
    }
  });

  test('PLAYER-PROFILE-UI-03 perfil com avisos negados continua desativado', async ({ page }) => {
    await page.addInitScript(() => {
      try {
        Object.defineProperty(Notification, 'permission', {
          configurable: true,
          get: () => 'denied' as NotificationPermission,
        });
      } catch {
        Object.defineProperty(window, 'Notification', {
          configurable: true,
          value: { permission: 'denied', requestPermission: async () => 'denied' },
        });
      }
    });

    const player = await playerClient('Perfil Grupo Negado');
    try {
      await login(page, player.phone);
      await page.goto('/perfil');

      const card = page.getByRole('region', { name: 'Avisos no celular' });
      await expect(card).toBeVisible();
      await expect(card.getByText('Desativado', { exact: true })).toBeVisible();
      await expect(card.getByText(/configurações do app ou do navegador/)).toBeVisible();
      await expect(card.getByRole('button', { name: 'Ativar notificações' })).toHaveCount(0);
    } finally {
      await player.client.dispose();
    }
  });

  test('PLAYER-PROFILE-UI-04 perfil sem nota mostra travessão e persiste após recarga', async ({ page }) => {
    const player = await playerClient('Perfil Grupo Sem Nota');
    try {
      await login(page, player.phone);
      await page.goto('/perfil');

      await expect(page.getByRole('heading', { name: 'Perfil Grupo Sem Nota' })).toBeVisible();
      await expect(page.getByText('Sem histórico')).toBeVisible();
      await expect(page.getByText('PARTIDAS', { exact: true }).locator('..')).toContainText('0');
      await expect(page.getByText('ÚLTIMA NOTA', { exact: true }).locator('..')).toContainText('—');

      await page.reload();
      await expect(page.getByRole('heading', { name: 'Perfil Grupo Sem Nota' })).toBeVisible();
      await expect(page.getByText('Sem histórico')).toBeVisible();
      await expect(page.getByText('ÚLTIMA NOTA', { exact: true }).locator('..')).toContainText('—');
    } finally {
      await player.client.dispose();
    }
  });

  test('PLAYER-PROFILE-UI-05 perfil sai da conta e encerra a sessão no servidor', async ({ page }) => {
    const player = await playerClient('Perfil Grupo Saida');
    try {
      await login(page, player.phone);
      await page.goto('/perfil');

      await page.getByRole('button', { name: 'Sair da conta' }).click();
      await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
      await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();

      const me = await page.request.get('/api/auth/me');
      expect(me.status()).toBe(401);

      await page.goto('/perfil');
      await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
    } finally {
      await player.client.dispose();
    }
  });

  test('DOM-05 contexto de grupo: admin edita apelido e notas e o perfil persiste', async ({ page }) => {
    const admin = await adminClient();
    const player = await playerClient('Perfil Grupo Admin');
    const nickname = 'Perfil Grupo Apelido';

    try {
      const me = await currentMe(player.client);
      const group = await currentGroup(admin);
      expect(group.timeZoneId).toBeTruthy();
      expect(me.memberships[0]?.groupId).toBe(group.id);
      expect(me.memberships[0]?.role).toBe('Player');

      await login(page, adminPhone);
      await page.goto('/admin/elenco');
      await expect(page.locator('#busca-elenco')).toBeVisible();
      await page.locator('#busca-elenco').fill(player.name);

      const card = page.getByRole('listitem').filter({
        has: page.getByRole('heading', { name: player.name, exact: true }),
      });
      await expect(card).toHaveCount(1);
      await card.getByRole('button', { name: 'Editar' }).click();

      const form = page.getByRole('form', { name: `Editar ${player.name}` });
      await form.getByLabel('Apelido fixo (opcional)').fill(nickname);
      await form.getByLabel('Linha', { exact: true }).fill('7.5');
      await form.getByLabel('Apto para o gol').check();
      await form.getByLabel('Goleiro', { exact: true }).fill('6.5');
      await form.getByRole('button', { name: 'Salvar alterações' }).click();

      await expect(page.getByText(`Salvo: linha 7,5, goleiro 6,5, apelido "${nickname}".`)).toBeVisible();

      await page.reload();
      await expect(page.locator('#busca-elenco')).toBeVisible();
      await page.locator('#busca-elenco').fill(nickname);
      const updatedCard = page.getByRole('listitem').filter({
        has: page.getByRole('heading', { name: nickname, exact: true }),
      });
      await expect(updatedCard).toHaveCount(1);
      await expect(updatedCard.getByText('Linha 7,5', { exact: true })).toBeVisible();
      await expect(updatedCard.getByText('Gol 6,5', { exact: true })).toBeVisible();

      const saved = (await listGroupPlayers(admin, group.id)).find((p) => p.playerProfileId === me.playerProfileId);
      expect(saved?.nickname).toBe(nickname);
      expect(saved?.lineRating).toBe(7.5);
      expect(saved?.goalkeeperRating).toBe(6.5);

      await page.context().clearCookies();
      await login(page, player.phone);
      await page.goto('/perfil');

      await expect(page.getByRole('heading', { name: nickname, exact: true })).toBeVisible();
      await expect(page.getByText(`fuso ${group.timeZoneId}`)).toBeVisible();
      await expect(page.getByText(/Nota de linha/)).toHaveCount(0);

      await page.reload();
      await expect(page.getByRole('heading', { name: nickname, exact: true })).toBeVisible();
      await expect(page.getByText(`fuso ${group.timeZoneId}`)).toBeVisible();
      await expect(page.getByText(/Nota de linha/)).toHaveCount(0);
    } finally {
      await player.client.dispose();
      await admin.dispose();
    }
  });

  test('DOM-06 isolamento entre usuários: outro jogador não vê nem altera o perfil alheio', async ({ page }) => {
    const admin = await adminClient();
    const first = await playerClient('Perfil Grupo Isolado A');
    const second = await playerClient('Perfil Grupo Isolado B');
    const nickname = 'Perfil Grupo Reservado';

    try {
      const firstMe = await currentMe(first.client);
      const secondMe = await currentMe(second.client);
      const group = await currentGroup(admin);
      expect(firstMe.memberships[0]?.groupId).toBe(group.id);
      expect(secondMe.memberships[0]?.groupId).toBe(group.id);

      const saveNickname = await admin.put(`/api/groups/${group.id}/players/${firstMe.playerProfileId}/nickname`, {
        data: { nickname },
      });
      expect(saveNickname.ok()).toBe(true);
      const saveRatings = await admin.put(`/api/groups/${group.id}/players/${firstMe.playerProfileId}/ratings`, {
        data: { lineRating: 9, canPlayGoalkeeper: false, goalkeeperRating: null },
      });
      expect(saveRatings.ok()).toBe(true);

      await login(page, second.phone);
      await page.goto('/perfil');
      await expect(page.getByRole('heading', { name: second.name, exact: true })).toBeVisible();
      await expect(page.getByText(nickname)).toHaveCount(0);
      await expect(page.getByText(first.name, { exact: true })).toHaveCount(0);
      await expect(page.getByText(/Nota de linha/)).toHaveCount(0);

      const forbiddenNickname = await second.client.put(`/api/groups/${group.id}/players/${firstMe.playerProfileId}/nickname`, {
        data: { nickname: 'Tentativa' },
      });
      expect(forbiddenNickname.status()).toBe(403);
      const forbiddenRatings = await second.client.put(`/api/groups/${group.id}/players/${firstMe.playerProfileId}/ratings`, {
        data: { lineRating: 10, canPlayGoalkeeper: false, goalkeeperRating: null },
      });
      expect(forbiddenRatings.status()).toBe(403);
      const forbiddenRoster = await second.client.get(`/api/groups/${group.id}/players`);
      expect(forbiddenRoster.status()).toBe(403);
      const forbiddenOwnNickname = await second.client.put('/api/auth/me', { data: { nickname: 'Tentativa' } });
      expect(forbiddenOwnNickname.status()).toBe(403);
      const forbiddenOwnName = await second.client.put('/api/auth/me', { data: { displayName: 'Tentativa' } });
      expect(forbiddenOwnName.status()).toBe(403);

      const saved = (await listGroupPlayers(admin, group.id)).find((p) => p.playerProfileId === firstMe.playerProfileId);
      expect(saved?.nickname).toBe(nickname);
      expect(saved?.lineRating).toBe(9);

      await page.reload();
      await expect(page.getByRole('heading', { name: second.name, exact: true })).toBeVisible();
      await expect(page.getByText(nickname)).toHaveCount(0);
    } finally {
      await first.client.dispose();
      await second.client.dispose();
      await admin.dispose();
    }
  });
});
