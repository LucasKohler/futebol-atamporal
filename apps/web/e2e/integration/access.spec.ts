import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { adminClient, adminPhone, newApiClient, playerClient, testPassword } from './fixtures';
import { openPasswordStep } from '../login';

/**
 * Acesso e sessão (task 2.1): primeiro acesso, login, recuperação do admin, recarga, logout,
 * bloqueio por tentativas e autorização por papel/usuário. Tudo contra web + API reais;
 * os dados de entrada vêm das fixtures por APIs existentes e as ações são sempre na web.
 */

type Me = {
  id: string;
  phone: string;
  registeredName: string;
  playerProfileId: string;
  memberships: Array<{ groupId: string; role: string }>;
};

type Group = {
  id: string;
  name: string;
};

const recoveryCode = process.env.E2E_ADMIN_RECOVERY_CODE;

let nextPhone = 0;
let nextName = 0;

/** Faixa própria (1197...) para não colidir com os jogadores das fixtures (1198...). */
function uniquePhone() {
  const workerIndex = Number(process.env.TEST_WORKER_INDEX ?? 0);
  return String(11970000000 + workerIndex * 10_000 + ++nextPhone);
}

function uniqueName(prefix: string) {
  return `${prefix} ${++nextName}`;
}

async function meOf(client: APIRequestContext): Promise<Me> {
  const response = await client.get('/api/auth/me');
  expect(response.ok()).toBe(true);
  return response.json() as Promise<Me>;
}

async function groupOf(client: APIRequestContext): Promise<Group> {
  const response = await client.get('/api/groups/current');
  expect(response.ok()).toBe(true);
  return response.json() as Promise<Group>;
}

/** Conta criada pelo admin, sem senha: o jogador ainda não fez o primeiro acesso. */
async function addPlayer(admin: APIRequestContext, name: string, phone: string) {
  const group = await groupOf(admin);
  const response = await admin.post(`/api/groups/${group.id}/players`, { data: { displayName: name, phone } });
  expect(response.ok()).toBe(true);
}

async function login(page: Page, phone: string, password = testPassword) {
  await openPasswordStep(page, phone);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

test.describe('Acesso e sessão', () => {
  test('AUTH-EXPERIENCE-06 troca de aba da configuração preserva o celular', async ({ page }) => {
    await page.goto('/configuracao-inicial');

    const setupTab = page.getByRole('tab', { name: 'Primeiro acesso' });
    const recoveryTab = page.getByRole('tab', { name: 'Esqueci a senha' });
    await expect(setupTab).toHaveAttribute('aria-selected', 'true');

    await page.locator('#phone').fill(adminPhone);
    await recoveryTab.click();

    await expect(recoveryTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: 'Recuperar acesso do admin' })).toBeVisible();
    await expect(page.locator('#phone')).toHaveValue(adminPhone);

    await setupTab.click();
    await expect(page.locator('#phone')).toHaveValue(adminPhone);
  });

  test('INT-ACCESS-07 recuperação sem configuração do operador responde recovery_disabled', async ({ page }) => {
    test.skip(Boolean(recoveryCode), 'A fase isolada de recuperação cobre o caminho ativo.');

    await page.goto('/configuracao-inicial?aba=recuperar');
    await expect(page.getByRole('tab', { name: 'Esqueci a senha' })).toHaveAttribute('aria-selected', 'true');

    await page.locator('#codigo').fill('codigo-de-recuperacao-errado-2026');
    await page.locator('#phone').fill(adminPhone);
    await page.locator('#password').fill('SenhaNova1234');

    const responsePromise = page.waitForResponse(
      (response) => response.url().includes('/api/auth/admin-recovery') && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Trocar senha do admin' }).click();
    const response = await responsePromise;

    // Fase normal: a API sobe sem Seed__AdminRecoveryCode/ExpiresAt e recusa antes de validar o código.
    expect(response.status()).toBe(404);
    expect((await response.json() as { code?: string }).code).toBe('recovery_disabled');
    await expect(page.getByText('Não há recuperação ativa neste servidor. Peça a quem opera o servidor um código temporário.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir para o login' })).toBeVisible();
    // Sem recuperação configurada a tela substitui o formulário pelo estado final; não há troca de senha.
    await expect(page.locator('#codigo')).toHaveCount(0);
    await expect(page.locator('#password')).toHaveCount(0);
    await expect(page.locator('#phone')).toHaveCount(0);
  });

  test('AUTH-EXPERIENCE-07 / INT-ACCESS-08 @recovery-active código inválido com recuperação ativa marca o campo', async ({ page }) => {
    test.skip(!recoveryCode, 'Requer a fase isolada de recuperação do executor.');

    const admin = await adminClient();
    try {
      await page.goto('/configuracao-inicial?aba=recuperar');
      await expect(page.getByRole('tab', { name: 'Esqueci a senha' })).toHaveAttribute('aria-selected', 'true');

      await page.locator('#codigo').fill('codigo-de-recuperacao-errado-2026');
      await page.locator('#phone').fill(adminPhone);
      await page.locator('#password').fill('SenhaNova1234');

      const responsePromise = page.waitForResponse(
        (response) => response.url().includes('/api/auth/admin-recovery') && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Trocar senha do admin' }).click();
      const response = await responsePromise;

      expect(response.status()).toBe(401);
      expect((await response.json() as { code?: string }).code).toBe('invalid_recovery_code');
      await expect(page.locator('#codigo-erro')).toHaveText('Código de recuperação inválido. Confira com quem opera o servidor.');
      await expect(page.locator('#codigo')).toHaveAttribute('aria-invalid', 'true');
      // O código errado é limpo com foco no campo; os demais valores continuam para corrigir só ele.
      await expect(page.locator('#codigo')).toHaveValue('');
      await expect(page.locator('#phone')).toHaveValue(adminPhone);
      await expect(page.locator('#password')).toHaveValue('SenhaNova1234');
      await expect(page.locator('#codigo')).toBeFocused();
    } finally {
      await admin.dispose();
    }
  });

  test('INT-ACCESS-09 @recovery-active recuperação positiva troca a senha e revoga a sessão antiga', async ({ page }) => {
    test.skip(!recoveryCode, 'Requer a fase isolada de recuperação do executor.');

    const admin = await adminClient();
    try {
      const before = await meOf(admin);
      expect(before.phone).toBe(adminPhone);
      expect(before.memberships.some((membership) => membership.role === 'Admin')).toBe(true);

      // Senha fictícia da fixture, gerada em runtime para a recuperação do SQLite descartável.
      const newPassword = ['Nova', 'Senha', Date.now().toString(36), 'A1'].join('');
      await page.goto('/configuracao-inicial?aba=recuperar');
      await page.locator('#codigo').fill(recoveryCode!);
      await page.locator('#phone').fill(adminPhone);
      await page.locator('#password').fill(newPassword);

      const responsePromise = page.waitForResponse(
        (response) => response.url().includes('/api/auth/admin-recovery') && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Trocar senha do admin' }).click();
      const response = await responsePromise;

      expect(response.status()).toBe(200);
      await expect(page).toHaveURL(/\/admin$/, { timeout: 15_000 });
      await expect(page.getByRole('heading', { name: 'CENTRAL DO ADMIN' })).toBeVisible();

      // A sessão da API criada antes da recuperação é revogada no servidor.
      const oldSession = await admin.get('/api/auth/me');
      expect(oldSession.status()).toBe(401);

      // A nova sessão do navegador é real e tem o papel de admin.
      const browserSession = await page.request.get('/api/auth/me');
      expect(browserSession.ok()).toBe(true);
      const current = (await browserSession.json()) as Me;
      expect(current.phone).toBe(adminPhone);
      expect(current.memberships.some((membership) => membership.role === 'Admin')).toBe(true);

      // Senha antiga recusada.
      const oldCredential = await newApiClient();
      try {
        const oldLogin = await oldCredential.post('/api/auth/login', {
          data: { phone: adminPhone, password: testPassword },
        });
        expect(oldLogin.status()).toBe(401);
        expect((await oldLogin.json() as { code?: string }).code).toBe('invalid_credentials');
      } finally {
        await oldCredential.dispose();
      }

      // Senha nova aceita.
      const newCredential = await newApiClient();
      try {
        const newLogin = await newCredential.post('/api/auth/login', {
          data: { phone: adminPhone, password: newPassword },
        });
        expect(newLogin.ok()).toBe(true);
        const afterLogin = await newCredential.get('/api/auth/me');
        expect(afterLogin.ok()).toBe(true);
        expect((await afterLogin.json() as Me).phone).toBe(adminPhone);
      } finally {
        await newCredential.dispose();
      }
    } finally {
      await admin.dispose();
    }
  });

  test('AUTH-EXPERIENCE-01 etapa vazia bloqueia sem chamar a API', async ({ page }) => {
    const player = await playerClient('Acesso Etapa Vazia');
    try {
      let loginRequests = 0;
      page.on('request', (request) => {
        if (/\/api\/auth\/(login|phone)/.test(request.url())) loginRequests += 1;
      });

      await page.goto('/login');
      await page.getByRole('button', { name: 'Continuar' }).click();
      await expect(page.locator('#login-erro')).toHaveText('Informe o celular.');
      await expect(page.locator('#phone')).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('#phone')).toHaveAttribute('aria-describedby', /login-erro/);
      await expect(page.locator('#phone')).toBeFocused();
      expect(loginRequests).toBe(0);

      await openPasswordStep(page, player.phone);
      loginRequests = 0;
      await page.getByRole('button', { name: 'Entrar' }).click();
      await expect(page.locator('#login-erro')).toHaveText('Informe a senha.');
      await expect(page.locator('#password')).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('#password')).toBeFocused();
      expect(loginRequests).toBe(0);
    } finally {
      await player.client.dispose();
    }
  });

  test('AUTH-EXPERIENCE-02 credenciais inválidas mostram erro e devolvem o foco à senha', async ({ page }) => {
    const player = await playerClient('Acesso Credencial Invalida');
    try {
      await openPasswordStep(page, player.phone);
      await page.locator('#password').fill('SenhaErrada1');

      const responsePromise = page.waitForResponse(
        (response) => response.url().includes('/api/auth/login') && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Entrar' }).click();
      const response = await responsePromise;

      expect(response.status()).toBe(401);
      expect((await response.json() as { code?: string }).code).toBe('invalid_credentials');
      await expect(page.locator('#login-erro')).toHaveText('Celular ou senha inválidos.');
      const errorBox = await page.locator('#login-erro').boundingBox();
      const submitBox = await page.getByRole('button', { name: 'Entrar' }).boundingBox();
      expect(errorBox).not.toBeNull();
      expect(submitBox).not.toBeNull();
      expect(errorBox!.y).toBeLessThan(submitBox!.y);
      await expect(page.locator('#password')).toBeFocused();
      await expect(page).toHaveURL(/\/login$/);

      const anonymous = await page.request.get('/api/auth/me');
      expect(anonymous.status()).toBe(401);
    } finally {
      await player.client.dispose();
    }
  });

  test('AUTH-EXPERIENCE-03 esqueceu a senha orienta o jogador e abre a recuperação do admin', async ({ page }) => {
    await openPasswordStep(page, adminPhone);
    await page.getByRole('button', { name: 'Esqueceu a senha?' }).click();

    await expect(page.getByText('Jogadores pedem a redefinição da senha ao admin do grupo.')).toBeVisible();
    await page.getByRole('link', { name: 'Recuperar acesso do admin' }).click();

    await expect(page).toHaveURL(/\/configuracao-inicial\?aba=recuperar$/);
    await expect(page.getByRole('tab', { name: 'Esqueci a senha' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: 'Recuperar acesso do admin' })).toBeVisible();
  });

  test('AUTH-EXPERIENCE-04 / AUTH-EXPERIENCE-05 primeiro acesso mostra as regras e recusa senha fraca', async ({ page }) => {
    const admin = await adminClient();
    try {
      const phone = uniquePhone();
      await addPlayer(admin, uniqueName('Acesso Regras'), phone);
      let requests = 0;
      page.on('request', (request) => {
        if (request.url().includes('/api/auth/first-access')) requests += 1;
      });

      await openPasswordStep(page, phone);
      const rules = page.getByRole('list', { name: 'Requisitos da senha' });
      await page.locator('#password').fill('abcdefgH');
      const rule = (label: string) => rules.getByRole('listitem').filter({ hasText: label });
      await expect(rule('8+ caracteres')).toContainText('(atendido)');
      await expect(rule('1 maiúscula')).toContainText('(atendido)');
      await expect(rule('1 minúscula')).toContainText('(atendido)');
      await expect(rule('1 número')).toContainText('(pendente)');

      await page.getByRole('button', { name: 'Criar senha e entrar' }).click();
      await expect(page.locator('#login-erro')).toHaveText('A senha precisa ter um número.');
      await expect(page.locator('#password')).toBeFocused();
      expect(requests).toBe(0);
    } finally {
      await admin.dispose();
    }
  });

  test('INT-ACCESS-01 admin adiciona o jogador e ele cria a senha pelo link, uma única vez', async ({ page, browser }) => {
    const phone = uniquePhone();
    const name = uniqueName('Acesso Primeiro');

    await login(page, adminPhone);
    await page.goto('/admin/elenco');
    await page.getByRole('button', { name: 'Adicionar jogador' }).click();
    const form = page.getByRole('form', { name: 'Adicionar jogador' });
    await form.getByLabel('Nome').fill(name);
    await form.getByLabel('Celular').fill(phone);
    await form.getByRole('button', { name: 'Adicionar jogador' }).click();

    const row = page.getByRole('listitem', { name, exact: true });
    await expect(row.getByText('Nunca entrou')).toBeVisible();
    const href = await row.getByRole('link', { name: 'Enviar no WhatsApp' }).getAttribute('href');
    const send = new URL(href!);
    expect(send.pathname).toBe(`/55${phone}`);
    const text = send.searchParams.get('text')!;
    const link = text.slice(text.indexOf('http'));

    const context = await browser.newContext();
    try {
      const player = await context.newPage();
      // O número do link não pode chegar ao servidor em nenhuma URL.
      const urls: string[] = [];
      player.on('request', (request) => urls.push(request.url().split('#')[0]));

      await player.goto(link);
      await expect(player.locator('#phone')).toHaveValue(/^\(11\) 9/);
      await expect(player).toHaveURL(/\/login$/);
      await player.getByRole('button', { name: 'Continuar' }).click();
      await player.getByLabel('Nova senha').fill(testPassword);
      await player.getByRole('button', { name: 'Criar senha e entrar' }).click();
      await expect(player.getByRole('heading', { name, exact: true })).toBeVisible();

      await player.reload();
      await expect(player.getByRole('heading', { name, exact: true })).toBeVisible();
      const me = (await (await player.request.get('/api/auth/me')).json()) as Me;
      expect(me.phone).toBe(phone);
      expect(me.registeredName).toBe(name);
      expect(urls.filter((url) => url.includes(phone))).toEqual([]);
    } finally {
      await context.close();
    }

    // Segunda abertura do link: a conta já tem senha, então não dá para criar outra.
    const second = await browser.newContext();
    try {
      const other = await second.newPage();
      await other.goto(link);
      await expect(other.locator('#phone')).toHaveValue(/^\(11\) 9/);
      await other.getByRole('button', { name: 'Continuar' }).click();
      await expect(other.getByLabel('Senha', { exact: true })).toBeVisible();
      await expect(other.getByRole('button', { name: 'Criar senha e entrar' })).toHaveCount(0);
      const retry = await other.request.post('/api/auth/first-access', { data: { phone, password: 'OutraSenha9' } });
      expect(retry.status()).toBe(409);
      expect((await retry.json() as { code?: string }).code).toBe('already_activated');
    } finally {
      await second.close();
    }
  });

  test('INT-ACCESS-02 celular fora do grupo não entra e o cadastro antigo cai no login', async ({ page }) => {
    await page.goto('/cadastro');
    await expect(page).toHaveURL(/\/login$/);
    await page.locator('#phone').fill(uniquePhone());
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(page.locator('#login-erro')).toContainText('Este celular não está no grupo.');
    await expect(page.locator('#password')).toHaveCount(0);
    const anonymous = await page.request.get('/api/auth/me');
    expect(anonymous.status()).toBe(401);
  });

  test('INT-ACCESS-03 login pela web abre a sessão real e sobrevive à recarga', async ({ page }) => {
    const player = await playerClient('Acesso Login Recarga');
    try {
      await login(page, player.phone);
      await expect(page.getByRole('heading', { name: player.name, exact: true })).toBeVisible();

      const signedIn = await page.request.get('/api/auth/me');
      expect(signedIn.ok()).toBe(true);
      expect((await signedIn.json() as Me).phone).toBe(player.phone);

      await page.reload();
      await expect(page).not.toHaveURL(/\/login$/);
      await expect(page.getByRole('heading', { name: player.name, exact: true })).toBeVisible();

      const afterReload = await page.request.get('/api/auth/me');
      expect(afterReload.ok()).toBe(true);
      expect((await afterReload.json() as Me).phone).toBe(player.phone);
    } finally {
      await player.client.dispose();
    }
  });

  test('INT-ACCESS-04 logout pela web encerra a sessão também na API', async ({ page }) => {
    const player = await playerClient('Acesso Logout');
    try {
      await login(page, player.phone);
      await page.goto('/perfil');
      await page.getByRole('button', { name: 'Sair da conta' }).click();

      await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
      await expect(page.getByRole('button', { name: 'Continuar' })).toBeVisible();

      const ended = await page.request.get('/api/auth/me');
      expect(ended.status()).toBe(401);

      await page.goto('/perfil');
      await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
    } finally {
      await player.client.dispose();
    }
  });

  test('INT-ACCESS-05 bloqueio após cinco senhas erradas aparece na web e na API', async ({ page }) => {
    const player = await playerClient('Acesso Bloqueio');
    try {
      await openPasswordStep(page, player.phone);

      for (let attempt = 1; attempt <= 5; attempt += 1) {
        await page.locator('#password').fill(`Errada${attempt}9`);
        const responsePromise = page.waitForResponse(
          (response) => response.url().includes('/api/auth/login') && response.request().method() === 'POST',
        );
        await page.getByRole('button', { name: 'Entrar' }).click();
        const response = await responsePromise;
        const body = (await response.json()) as { code?: string };

        expect(response.status()).toBe(401);
        if (attempt < 5) {
          expect(body.code).toBe('invalid_credentials');
          await expect(page.locator('#login-erro')).toHaveText('Celular ou senha inválidos.');
        } else {
          expect(body.code).toBe('locked_out');
          await expect(page.locator('#login-erro')).toHaveText(
            'Muitas tentativas erradas. A conta ficou bloqueada por alguns minutos. Tente mais tarde ou peça ao admin para redefinir a senha.',
          );
        }
      }

      await expect(page).toHaveURL(/\/login$/);

      // Mesmo com a senha correta, a API mantém o bloqueio iniciado pelas tentativas erradas.
      const fresh = await newApiClient();
      try {
        const locked = await fresh.post('/api/auth/login', {
          data: { phone: player.phone, password: testPassword },
        });
        expect(locked.status()).toBe(401);
        expect((await locked.json() as { code?: string }).code).toBe('locked_out');
      } finally {
        await fresh.dispose();
      }
    } finally {
      await player.client.dispose();
    }
  });

  test('INT-ACCESS-06 jogador não acessa a área admin na web nem pela API', async ({ page }) => {
    const admin = await adminClient();
    const first = await playerClient('Acesso Papel Jogador');
    const second = await playerClient('Acesso Papel Outro');
    try {
      const firstMe = await meOf(first.client);
      const secondMe = await meOf(second.client);
      const group = await groupOf(first.client);
      expect(firstMe.memberships[0]?.groupId).toBe(group.id);
      expect(secondMe.memberships[0]?.groupId).toBe(group.id);

      await login(page, first.phone);
      await page.goto('/admin');
      await expect(page.getByRole('heading', { name: 'Área restrita' })).toBeVisible();
      await expect(page.getByText('Só administradores do grupo acessam o painel de admin.')).toBeVisible();

      const roster = await page.request.get(`/api/groups/${group.id}/players`);
      expect(roster.status()).toBe(403);

      const createMatch = await page.request.post('/api/matches', {
        data: {
          groupId: group.id,
          title: 'Tentativa de jogador',
          startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          location: 'Arena Teste',
          playerLimit: 14,
          openRegistrations: true,
        },
      });
      expect(createMatch.status()).toBe(403);

      const otherNickname = await page.request.put(
        `/api/groups/${group.id}/players/${secondMe.playerProfileId}/nickname`,
        { data: { nickname: 'Tentativa' } },
      );
      expect(otherNickname.status()).toBe(403);

      // Controle positivo: o mesmo endpoint de elenco aceita o admin e enxerga o jogador.
      const adminRoster = await admin.get(`/api/groups/${group.id}/players`);
      expect(adminRoster.ok()).toBe(true);
      const adminPlayers = (await adminRoster.json()) as Array<{ playerProfileId: string }>;
      expect(adminPlayers.some((player) => player.playerProfileId === firstMe.playerProfileId)).toBe(true);

      // Isolamento por usuário: outro jogador também não altera o apelido do primeiro.
      const crossUserNickname = await second.client.put(
        `/api/groups/${group.id}/players/${firstMe.playerProfileId}/nickname`,
        { data: { nickname: 'Tentativa' } },
      );
      expect(crossUserNickname.status()).toBe(403);
    } finally {
      await first.client.dispose();
      await second.client.dispose();
      await admin.dispose();
    }
  });
});
