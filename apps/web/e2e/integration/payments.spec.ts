import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { adminClient, adminPhone, chooseByValue, playerClient, selectedValue, testPassword } from './fixtures';

/**
 * Pagamentos e Pix (task 4.1 / payments-pix-ui / cancellation-fine): as jornadas de mensalidade,
 * diária e multa usam a web e a API reais sobre SQLite isolado. As fixtures preparam somente as
 * pré-condições (jogadores, vínculo, partida fechada, multa lançada); os estados de cobrança nascem
 * das ações da tela. O provedor é o simulador do runner (`MercadoPago__UseSandboxSimulator=true`):
 * aprovar/expirado não chamam o Mercado Pago real, e todo id `sim-`/QR do simulador é conferido.
 */

type Me = {
  playerProfileId: string;
  memberships: Array<{ groupId: string; role: string }>;
};

type Group = { id: string; name: string; timeZoneId: string };

type GatewayStatus = {
  mode: string;
  isConfigured: boolean;
  isSimulated: boolean;
  webhookSecretConfigured: boolean;
  defaultMonthlyFee: number;
  defaultMatchDayFee: number;
  pixExpirationMinutes: number;
};

type PixCharge = {
  id: string;
  kind: string;
  amount: number;
  description: string;
  mpPaymentId: string;
  qrCode: string | null;
  qrCodeBase64: string | null;
  expiresAt: string;
  status: string;
  obligationStatus: string;
  isSimulated: boolean;
  reused: boolean;
  membershipPaymentId: string | null;
  matchFeePaymentId: string | null;
  matchId: string | null;
  approvedAt: string | null;
};

type PixChargeSummary = {
  id: string;
  mpPaymentId: string;
  status: string;
  amount: number;
  expiresAt: string;
  approvedAt: string | null;
  isSimulated: boolean;
};

type MembershipPayment = {
  paymentId: string;
  monthlyMembershipId: string;
  billingPeriodId: string;
  periodLabel: string;
  year: number;
  month: number;
  amount: number;
  status: string;
  paymentSource: string;
  paidAt: string | null;
  activePix: PixCharge | null;
};

type MatchDayPayment = {
  matchFeeId: string | null;
  matchId: string;
  matchTitle: string;
  startsAt: string;
  location: string;
  amount: number;
  status: string;
  paymentSource: string;
  paidAt: string | null;
  activePix: PixCharge | null;
  dueAt: string | null;
};

type PlayerFine = {
  fineId: string;
  matchId: string;
  matchTitle: string | null;
  matchStartsAt: string;
  amount: number;
  status: string;
  dueAt: string;
  paidAt: string | null;
  latestPix: PixChargeSummary | null;
};

type MyPayments = {
  gateway: GatewayStatus;
  isMonthlyMember: boolean;
  currentPeriod: { year: number; month: number; label: string };
  memberships: MembershipPayment[];
  matchDays: MatchDayPayment[];
  fines: PlayerFine[];
};

type AdminMatchFee = {
  matchFeeId: string | null;
  matchId: string;
  playerProfileId: string;
  playerName: string;
  amount: number;
  status: string;
  paymentSource: string;
  paidAt: string | null;
  latestPix: PixChargeSummary | null;
  dueAt: string | null;
};

type AdminFine = {
  fineId: string;
  matchId: string;
  playerProfileId: string;
  playerName: string;
  amount: number;
  status: string;
  dueAt: string;
  paidAt: string | null;
  waiverReason: string | null;
  latestPix: PixChargeSummary | null;
};

type MatchCreated = { id: string; groupId: string; title: string; startsAt: string };

type ListedMatch = { id: string; status: string };

type AdminMembership = {
  id: string;
  playerProfileId: string;
  displayName: string;
  status: string;
  startedAt: string;
};

type MatchDetail = {
  mode?: string;
  match: { id: string; status: string; title: string | null };
  myStatus: string | null;
  version: number;
  leaveFineAmount: number | null;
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
  cancellationFineEnabled: boolean;
  cancellationFineDeadline: string;
  cancellationFineAmount: number;
};

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const monthName = (month: number) => MONTHS[month - 1] ?? String(month);
/** Dinheiro como o app formata; `\s*` cobre o espaço não separável entre R$ e o valor. */
const brl = (value: number) => `R\\$\\s*${value.toFixed(2).replace('.', ',')}`;
const scheduleRestoreLocation = 'Arena restaurada pelo teste de integração';

function localPeriod(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  return {
    year: Number(parts.find((part) => part.type === 'year')!.value),
    month: Number(parts.find((part) => part.type === 'month')!.value),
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

async function currentGroup(client: APIRequestContext): Promise<Group> {
  return getJson<Group>(client, '/api/groups/current');
}

async function currentMe(client: APIRequestContext): Promise<Me> {
  return getJson<Me>(client, '/api/auth/me');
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

async function gotoPayments(page: Page) {
  await page.goto('/pagamentos');
  await expect(page.getByRole('heading', { name: /MEUS\s+PAGAMENTOS/ })).toBeVisible();
  await expect(page.getByText('Ambiente de teste: os Pix gerados aqui são simulados.')).toBeVisible();
}

const checkout = (page: Page) => page.getByRole('dialog', { name: 'Pagar com Pix' });

function expectSimulatedCharge(charge: PixCharge) {
  expect(charge.isSimulated, 'cobrança gerada pelo simulador').toBe(true);
  expect(charge.mpPaymentId, 'id do provedor simulado').toMatch(/^sim-/);
  expect(charge.qrCode ?? '', 'código Pix do simulador').toMatch(/^000201/);
}

function expectSimulatorGateway(gateway: GatewayStatus) {
  expect(gateway.mode).toBe('Simulator');
  expect(gateway.isConfigured).toBe(true);
  expect(gateway.isSimulated).toBe(true);
}

function getMyPayments(client: APIRequestContext, groupId: string): Promise<MyPayments> {
  return getJson<MyPayments>(client, `/api/groups/${groupId}/my-payments`);
}

function getFees(client: APIRequestContext, groupId: string, matchId: string): Promise<AdminMatchFee[]> {
  return getJson<AdminMatchFee[]>(client, `/api/groups/${groupId}/matches/${matchId}/fees`);
}

function getFines(client: APIRequestContext, groupId: string, matchId: string): Promise<AdminFine[]> {
  return getJson<AdminFine[]>(client, `/api/groups/${groupId}/matches/${matchId}/fines`);
}

async function createOpenMatch(admin: APIRequestContext, groupId: string, title: string, startsAt: Date, playerLimit = 6): Promise<MatchCreated> {
  const response = await admin.post('/api/matches', {
    data: {
      groupId,
      title,
      startsAt: startsAt.toISOString(),
      location: 'Arena Integrada de Pagamentos',
      playerLimit,
      openRegistrations: true,
    },
  });
  await requireOk(response, 'Criar partida de pagamentos');
  return response.json() as Promise<MatchCreated>;
}

async function joinViaApi(client: APIRequestContext, matchId: string) {
  const response = await client.post(`/api/matches/${matchId}/join`);
  await requireOk(response, 'Entrar na lista da partida');
}

async function leaveViaApi(client: APIRequestContext, matchId: string) {
  const response = await client.post(`/api/matches/${matchId}/leave`);
  await requireOk(response, 'Sair da lista confirmada');
}

async function transition(admin: APIRequestContext, matchId: string, status: string) {
  const response = await admin.post(`/api/matches/${matchId}/transition`, { data: { status } });
  await requireOk(response, `Transicionar a partida para ${status}`);
}

/** Fechamento legado A/B usado só como pré-condição: lança a diária dos presentes na rodada. */
async function closeRoundLegacy(admin: APIRequestContext, matchId: string, playerProfileId: string) {
  const response = await admin.post(`/api/matches/${matchId}/result/close`, {
    data: {
      homeScore: 1,
      awayScore: 0,
      winnerTeamId: null,
      manOfTheMatchPlayerProfileId: null,
      notes: 'Fechamento de pré-condição da jornada de pagamentos.',
      presence: [{ playerProfileId, present: true }],
      ratings: [],
    },
  });
  await requireOk(response, 'Fechar a rodada da diária');
}

const isActiveMatch = (status: string) => status !== 'Completed' && status !== 'Cancelled';

/** Partidas que contam para a seleção de próxima partida (tudo menos encerrada/cancelada). */
async function activeMatchIds(admin: APIRequestContext, groupId: string): Promise<string[]> {
  const matches = await getJson<ListedMatch[]>(admin, `/api/matches?groupId=${groupId}`);
  return matches.filter((match) => isActiveMatch(match.status)).map((match) => match.id).sort();
}

/**
 * Limpeza: só toca na partida criada pelo cenário. Confere a resposta da transição e o estado
 * final; não engole erro, para uma limpeza quebrada deixar a suíte vermelha.
 */
async function cancelIfActive(admin: APIRequestContext, matchId: string): Promise<string> {
  const before = await getJson<MatchDetail>(admin, `/api/matches/${matchId}`);
  if (!isActiveMatch(before.match.status)) return before.match.status;
  const target = before.match.status === 'AwaitingClose' ? 'Completed' : 'Cancelled';
  const response = await admin.post(`/api/matches/${matchId}/transition`, { data: { status: target } });
  await requireOk(response, `Cancelar a partida ${matchId} na limpeza`);
  expect(response.status(), 'HTTP da transição de limpeza').toBe(200);
  const after = await getJson<MatchDetail>(admin, `/api/matches/${matchId}`);
  expect(after.match.status, 'estado da partida após a limpeza').toBe(target);
  return after.match.status;
}

/** Todos os clients são descartados mesmo se um dispose falhar; o primeiro erro é relançado. */
async function disposeAll(...clients: APIRequestContext[]) {
  let failure: unknown;
  for (const client of clients) {
    try {
      await client.dispose();
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure) throw failure;
}

async function getMemberships(admin: APIRequestContext, groupId: string): Promise<AdminMembership[]> {
  return getJson<AdminMembership[]>(admin, `/api/groups/${groupId}/memberships`);
}

async function getSchedule(client: APIRequestContext, groupId: string): Promise<Schedule> {
  return getJson<Schedule>(client, `/api/groups/${groupId}/registration-schedule`);
}

/** Campos aceitos no PUT; local vazio da semente vira um local inerte. */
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

/** Confere campo a campo a configuração persistida (ignora os next* calculados). */
function expectScheduleConfig(expected: ReturnType<typeof scheduleBody>, actual: Schedule) {
  expect(actual.enabled, 'agenda.enabled').toBe(expected.enabled);
  expect(actual.matchDay, 'agenda.matchDay').toBe(expected.matchDay);
  expect(actual.matchTime, 'agenda.matchTime').toBe(expected.matchTime);
  expect(actual.location, 'agenda.location').toBe(expected.location);
  expect(actual.title, 'agenda.title').toBe(expected.title);
  expect(actual.playerLimit, 'agenda.playerLimit').toBe(expected.playerLimit);
  expect(actual.monthlyOpenDay, 'agenda.monthlyOpenDay').toBe(expected.monthlyOpenDay);
  expect(actual.monthlyOpenTime, 'agenda.monthlyOpenTime').toBe(expected.monthlyOpenTime);
  expect(actual.casualOpenDay, 'agenda.casualOpenDay').toBe(expected.casualOpenDay);
  expect(actual.casualOpenTime, 'agenda.casualOpenTime').toBe(expected.casualOpenTime);
  expect(actual.autoPromoteWaitlist, 'agenda.autoPromoteWaitlist').toBe(expected.autoPromoteWaitlist);
  expect(actual.cancellationFineEnabled, 'agenda.cancellationFineEnabled').toBe(expected.cancellationFineEnabled);
  expect(actual.cancellationFineDeadline, 'agenda.cancellationFineDeadline').toBe(expected.cancellationFineDeadline);
  expect(actual.cancellationFineAmount, 'agenda.cancellationFineAmount').toBe(expected.cancellationFineAmount);
}

/**
 * Abre a aba Diárias e só troca de rodada depois que os GETs reais da rodada inicial
 * (fees/fines) já foram aplicados. Trocar antes de a primeira carga terminar deixa a resposta
 * antiga repor o estado, e a rodada escolhida some (corrida do painel).
 */
async function openRoundForMatch(page: Page, groupId: string, matchId: string) {
  const initialFeesResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' && /^\/api\/groups\/[^/]+\/matches\/[^/]+\/fees$/.test(new URL(response.url()).pathname),
  );
  const initialFinesResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' && /^\/api\/groups\/[^/]+\/matches\/[^/]+\/fines$/.test(new URL(response.url()).pathname),
  );
  await page.getByRole('tab', { name: 'Diárias' }).click();
  const roundSelect = page.locator('#rodada');
  await expect(roundSelect).toBeVisible();
  await expect(roundSelect).toHaveAttribute('data-state', 'filled');
  const [initialFees, initialFines] = await Promise.all([initialFeesResponse, initialFinesResponse]);
  const initialRound = await selectedValue(page, roundSelect);
  expect(initialFees.status()).toBe(200);
  expect(initialFines.status()).toBe(200);
  expect(new URL(initialFees.url()).pathname).toBe(`/api/groups/${groupId}/matches/${initialRound}/fees`);
  expect(new URL(initialFines.url()).pathname).toBe(`/api/groups/${groupId}/matches/${initialRound}/fines`);
  // O skeleton só some quando fees e fines da rodada inicial já estão aplicados no estado.
  const loading = page.getByRole('status', { name: 'Carregando diárias da rodada' });
  await expect(loading).toHaveCount(0);
  if (initialRound !== matchId) {
    const targetFeesResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === `/api/groups/${groupId}/matches/${matchId}/fees`,
    );
    const targetFinesResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === `/api/groups/${groupId}/matches/${matchId}/fines`,
    );
    await chooseByValue(page, roundSelect, matchId);
    const [targetFees, targetFines] = await Promise.all([targetFeesResponse, targetFinesResponse]);
    expect(targetFees.status()).toBe(200);
    expect(targetFines.status()).toBe(200);
    await expect(loading).toHaveCount(0);
  }
  expect(await selectedValue(page, roundSelect)).toBe(matchId);
}

test.describe('Pagamentos e Pix', () => {
  test('INT-PAYMENTS-01 / PAYMENTS-PIX-UI-02/03/04/05/06/07 mensalidade simulada expira, renova e quita no polling', async ({ page }) => {
    test.setTimeout(240_000);
    const admin = await adminClient();
    const player = await playerClient('Pagamentos Mensalidade');
    const other = await playerClient('Pagamentos Mensalidade Intruso');
    let group: Group | null = null;
    let membershipId: string | null = null;
    try {
      group = await currentGroup(admin);
      const me = await currentMe(player.client);
      const settings = await getJson<GatewayStatus>(admin, `/api/groups/${group.id}/payments/settings`);
      expectSimulatorGateway(settings);

      const membershipResponse = await admin.post(`/api/groups/${group.id}/memberships`, {
        data: { playerProfileId: me.playerProfileId },
      });
      await requireOk(membershipResponse, 'Tornar o jogador mensalista');
      // Guarda o vínculo antes de abrir a competência: se a abertura falhar, o finally ainda desativa.
      membershipId = ((await membershipResponse.json()) as { id: string }).id;
      const period = localPeriod(group.timeZoneId);
      await requireOk(await admin.post(`/api/groups/${group.id}/memberships/periods`, {
        data: { year: period.year, month: period.month },
      }), 'Abrir a competência atual');

      let payments = await getMyPayments(player.client, group.id);
      expect(payments.isMonthlyMember).toBe(true);
      expectSimulatorGateway(payments.gateway);
      const membership = payments.memberships.find((item) => item.year === period.year && item.month === period.month);
      if (!membership) throw new Error('Mensalidade do jogador não foi lançada na competência atual.');
      expect(membership.monthlyMembershipId, 'vínculo criado é o mesmo da competência').toBe(membershipId);
      const paymentId = membership.paymentId;
      const monthlyFee = settings.defaultMonthlyFee;
      expect(membership.amount).toBe(monthlyFee);
      expect(membership.status).toBe('Pending');
      expect(membership.activePix).toBeNull();

      // Autorização: outro jogador não gera Pix para a mensalidade alheia.
      expect((await other.client.post(`/api/payments/mensalidades/${paymentId}/pix`)).status()).toBe(403);

      await login(page, player.phone);
      await gotoPayments(page);

      const row = page.locator(`[data-pix-item="m:${paymentId}"]`);
      await expect(row).toBeVisible();
      await expect(row.getByText(new RegExp(`${monthName(period.month)} de ${period.year}`, 'i'))).toBeVisible();
      await expect(row.getByText('Pendente', { exact: true })).toBeVisible();
      await expect(row.getByText(new RegExp(`^${brl(monthlyFee)}$`))).toBeVisible();

      const payButton = row.getByRole('button', { name: new RegExp(`Pagar ${brl(monthlyFee)} com Pix`) });
      const firstChargeResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/payments/mensalidades/${paymentId}/pix`),
      );
      await payButton.click();
      const firstResponse = await firstChargeResponse;
      expect(firstResponse.status()).toBe(200);
      const firstCharge = (await firstResponse.json()) as PixCharge;
      expect(firstCharge.status).toBe('Pending');
      expect(firstCharge.obligationStatus).toBe('Pending');
      expect(firstCharge.amount).toBe(monthlyFee);
      expect(firstCharge.kind).toBe('Membership');
      expect(firstCharge.reused).toBe(false);
      expectSimulatedCharge(firstCharge);

      const dialog = checkout(page);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText('Modo de teste: este Pix é simulado e não cobra dinheiro.')).toBeVisible();
      const code = dialog.getByLabel('Código Pix Copia e Cola');
      await expect(code).toHaveValue(firstCharge.qrCode ?? '');
      await expect(dialog.getByRole('img', { name: 'QR Code Pix para escanear com o app do banco' })).toBeVisible();

      // Folha do Pix: Esc fecha e o foco volta ao gatilho; reabrir reusa a mesma cobrança.
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      const trigger = page.locator(`[data-pix-trigger="m:${paymentId}"]`);
      await expect(trigger).toBeFocused();
      await expect(trigger).toHaveText(/Continuar pagamento Pix/);
      await trigger.click();
      await expect(dialog).toBeVisible();
      await expect(code).toHaveValue(firstCharge.qrCode ?? '');

      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await dialog.getByRole('button', { name: 'Copiar código Pix' }).click();
      await expect(dialog.getByText(/Código Pix copiado!/)).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(firstCharge.qrCode);

      // Estado expirado: simulação da própria API, sem provedor real.
      const expireResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/payments/pix/${firstCharge.id}/simulate-expire`),
      );
      await dialog.getByRole('button', { name: 'Simular expiração' }).click();
      expect((await expireResponse).status()).toBe(200);
      await expect(dialog.getByText('Expirado', { exact: true })).toBeVisible();
      await expect(dialog.getByText(/Este código Pix expirou\./)).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Gerar novo Pix' })).toBeVisible();

      const expiredCharge = await getJson<PixCharge>(player.client, `/api/payments/pix/${firstCharge.id}`);
      expect(expiredCharge.status).toBe('Expired');
      expect(expiredCharge.obligationStatus).toBe('Pending');
      payments = await getMyPayments(player.client, group.id);
      const stillPending = payments.memberships.find((item) => item.paymentId === paymentId);
      expect(stillPending?.status).toBe('Pending');
      expect(stillPending?.activePix).toBeNull();
      expect((await other.client.get(`/api/payments/pix/${firstCharge.id}`)).status()).toBe(403);
      expect((await other.client.post(`/api/payments/pix/${firstCharge.id}/simulate-expire`)).status()).toBe(403);
      expect((await other.client.post(`/api/payments/pix/${firstCharge.id}/simulate-approve`)).status()).toBe(403);

      // Recarga com a folha fechada: a obrigação continua pendente e sem Pix ativo.
      await dialog.getByRole('button', { name: 'Fechar' }).click();
      await expect(dialog).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole('heading', { name: /MEUS\s+PAGAMENTOS/ })).toBeVisible();
      await expect(row.getByText('Pendente', { exact: true })).toBeVisible();
      await expect(row.getByRole('button', { name: new RegExp(`Pagar ${brl(monthlyFee)} com Pix`) })).toBeVisible();

      // "Gerar novo Pix": cobrança nova; a expirada permanece Expired e não é reaproveitada.
      const newChargeResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/payments/mensalidades/${paymentId}/pix`),
      );
      await row.getByRole('button', { name: new RegExp(`Pagar ${brl(monthlyFee)} com Pix`) }).click();
      const renewal = await newChargeResponse;
      expect(renewal.status()).toBe(200);
      const newCharge = (await renewal.json()) as PixCharge;
      expect(newCharge.id).not.toBe(firstCharge.id);
      expect(newCharge.reused).toBe(false);
      expect(newCharge.status).toBe('Pending');
      expectSimulatedCharge(newCharge);
      await expect(dialog).toBeVisible();
      await expect(code).toHaveValue(newCharge.qrCode ?? '');

      // Aprovação simulada pelo admin na API real; a folha aberta confirma pelo polling local.
      const approval = await admin.post(`/api/payments/pix/${newCharge.id}/simulate-approve`);
      expect(approval.ok()).toBe(true);
      const approvalBody = (await approval.json()) as { obligationStatus: string; message: string };
      expect(approvalBody.obligationStatus).toBe('Paid');
      await expect(dialog.getByText('Pagamento quitado!')).toBeVisible({ timeout: 15_000 });
      await expect(dialog.getByText('Pagamento confirmado')).toBeVisible();

      await dialog.getByRole('button', { name: 'Voltar para Meus Pagamentos' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(row.getByText('Mensalidade paga')).toBeVisible();
      await expect(row.getByText(/Pago via Pix em \d{2}\/\d{2}\/\d{4}/)).toBeVisible();
      await expect(row.getByRole('button', { name: /Pagar/ })).toHaveCount(0);

      const paidCharge = await getJson<PixCharge>(player.client, `/api/payments/pix/${newCharge.id}`);
      expect(paidCharge.status).toBe('Approved');
      expect(paidCharge.obligationStatus).toBe('Paid');
      payments = await getMyPayments(player.client, group.id);
      const paidMembership = payments.memberships.find((item) => item.paymentId === paymentId);
      expect(paidMembership?.status).toBe('Paid');
      expect(paidMembership?.paymentSource).toBe('Pix');
      expect(paidMembership?.paidAt).toBeTruthy();
      expect(paidMembership?.activePix).toBeNull();

      // Obrigação paga não aceita novo Pix e a recarga mantém o selo e a origem.
      expect((await player.client.post(`/api/payments/mensalidades/${paymentId}/pix`)).status()).toBe(409);
      await page.reload();
      await expect(row.getByText('Mensalidade paga')).toBeVisible();
      await expect(row.getByText(/Pago via Pix em \d{2}\/\d{2}\/\d{4}/)).toBeVisible();
      await expect(row.getByRole('button', { name: /Pagar/ })).toHaveCount(0);
    } finally {
      try {
        if (group && membershipId) {
          const deactivate = await admin.post(`/api/groups/${group.id}/memberships/${membershipId}/status`, {
            data: { status: 'Inactive' },
          });
          await requireOk(deactivate, 'Desativar o mensalista do cenário');
          expect(deactivate.status(), 'HTTP da desativação do mensalista').toBe(200);
          const memberships = await getMemberships(admin, group.id);
          expect(memberships.find((item) => item.id === membershipId)?.status, 'mensalista do cenário desativado').toBe(
            'Inactive',
          );
        }
      } finally {
        await disposeAll(player.client, other.client, admin);
      }
    }
  });

  test('INT-PAYMENTS-02 / PAYMENTS-PIX-UI-01 diária simulada expira, o admin aprova e a obrigação persiste', async ({ page }) => {
    test.setTimeout(240_000);
    const admin = await adminClient();
    const player = await playerClient('Pagamentos Diária');
    const other = await playerClient('Pagamentos Diária Intruso');
    let group: Group | null = null;
    let activeBefore: string[] | null = null;
    let matchId: string | null = null;
    try {
      group = await currentGroup(admin);
      activeBefore = await activeMatchIds(admin, group.id);
      const me = await currentMe(player.client);
      const settings = await getJson<GatewayStatus>(admin, `/api/groups/${group.id}/payments/settings`);
      expectSimulatorGateway(settings);

      const match = await createOpenMatch(admin, group.id, `Diária Pix ${Date.now()}`, new Date(Date.now() + 5 * 60_000));
      matchId = match.id;
      expect(await activeMatchIds(admin, group.id), 'partida da diária no conjunto ativo').toContain(match.id);
      await joinViaApi(player.client, match.id);
      await transition(admin, match.id, 'RegistrationClosed');
      await closeRoundLegacy(admin, match.id, me.playerProfileId);
      expect(await activeMatchIds(admin, group.id), 'partida da diária saiu do conjunto ativo').toEqual(activeBefore);

      const fee = (await getFees(admin, group.id, match.id)).find((item) => item.playerProfileId === me.playerProfileId);
      if (!fee?.matchFeeId) throw new Error('A diária do jogador não foi lançada no fechamento.');
      expect(fee.status).toBe('Pending');
      expect(fee.amount).toBe(settings.defaultMatchDayFee);
      expect(fee.dueAt).toBeTruthy();

      // Autorização: outro jogador não gera Pix da diária alheia nem altera o valor.
      expect((await other.client.post(`/api/payments/diarias/${match.id}/pix`, {
        data: { playerProfileId: me.playerProfileId },
      })).status()).toBe(403);
      expect((await player.client.post(`/api/payments/diarias/${match.id}/pix`, {
        data: { amount: 1 },
      })).status()).toBe(403);

      await login(page, player.phone);
      await gotoPayments(page);
      await expect(page.getByRole('heading', { name: 'Diárias', exact: true })).toBeVisible();
      const row = page.locator(`[data-pix-item="d:${match.id}"]`);
      await expect(row).toBeVisible();
      await expect(row.getByText(match.title)).toBeVisible();
      await expect(row.getByText('Pendente', { exact: true })).toBeVisible();
      await expect(row.getByText(new RegExp(`^${brl(settings.defaultMatchDayFee)}$`))).toBeVisible();
      await expect(row.getByText(/Vence .*23:59/)).toBeVisible();

      const payButton = row.getByRole('button', { name: new RegExp(`Pagar ${brl(settings.defaultMatchDayFee)} com Pix`) });
      const firstChargeResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/payments/diarias/${match.id}/pix`),
      );
      await payButton.click();
      const firstResponse = await firstChargeResponse;
      expect(firstResponse.status()).toBe(200);
      const firstCharge = (await firstResponse.json()) as PixCharge;
      expect(firstCharge.kind).toBe('MatchDay');
      expect(firstCharge.status).toBe('Pending');
      expect(firstCharge.amount).toBe(settings.defaultMatchDayFee);
      expectSimulatedCharge(firstCharge);

      const dialog = checkout(page);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByLabel('Código Pix Copia e Cola')).toHaveValue(firstCharge.qrCode ?? '');

      const expireResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/payments/pix/${firstCharge.id}/simulate-expire`),
      );
      await dialog.getByRole('button', { name: 'Simular expiração' }).click();
      expect((await expireResponse).status()).toBe(200);
      await expect(dialog.getByText('Expirado', { exact: true })).toBeVisible();
      await dialog.getByRole('button', { name: 'Fechar' }).click();

      // Recarga: o Pix expirado não fica ativo e a diária continua pendente.
      await page.reload();
      await expect(row.getByText('Pendente', { exact: true })).toBeVisible();
      const expiredCharge = await getJson<PixCharge>(player.client, `/api/payments/pix/${firstCharge.id}`);
      expect(expiredCharge.status).toBe('Expired');
      expect(expiredCharge.obligationStatus).toBe('Pending');
      expect((await getFees(admin, group.id, match.id)).find((item) => item.playerProfileId === me.playerProfileId)?.latestPix?.status).toBe('Expired');

      // Autorização na web: jogador não abre o financeiro do admin.
      await page.goto('/admin/mensalistas');
      await expect(page.getByRole('heading', { name: 'Área restrita' })).toBeVisible();

      // Gera a nova cobrança pela tela e o admin reaproveita o mesmo Pix na aba Diárias.
      await gotoPayments(page);
      const newChargeResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/payments/diarias/${match.id}/pix`),
      );
      await row.getByRole('button', { name: new RegExp(`Pagar ${brl(settings.defaultMatchDayFee)} com Pix`) }).click();
      const renewal = await newChargeResponse;
      expect(renewal.status()).toBe(200);
      const newCharge = (await renewal.json()) as PixCharge;
      expect(newCharge.id).not.toBe(firstCharge.id);
      expectSimulatedCharge(newCharge);
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Fechar' }).click();

      await page.context().clearCookies();
      await login(page, adminPhone);
      const groupId = group.id;
      await page.goto('/admin/mensalistas');
      await openRoundForMatch(page, groupId, match.id);
      const adminFeeRow = page.locator(`[data-pix-item="d:${me.playerProfileId}"]`);
      await expect(adminFeeRow).toBeVisible();
      await adminFeeRow.getByRole('button', { name: `Mais ações da diária de ${player.name}` }).click();
      const reuseResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/payments/diarias/${match.id}/pix`),
      );
      await page.getByRole('button', { name: 'Ver QR Code Pix' }).click();
      const reuse = await reuseResponse;
      expect(reuse.status()).toBe(200);
      const reusedCharge = (await reuse.json()) as PixCharge;
      expect(reusedCharge.id).toBe(newCharge.id);
      expect(reusedCharge.reused).toBe(true);

      await expect(page.getByText(`Pix da diária · ${player.name}`)).toBeVisible();
      const approveResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/payments/pix/${newCharge.id}/simulate-approve`),
      );
      await page.getByRole('button', { name: 'Simular aprovação (teste)' }).click();
      expect((await approveResponse).status()).toBe(200);
      await expect(page.getByText('Diária quitada!')).toBeVisible();
      await page.getByRole('button', { name: 'Fechar Pix' }).click();
      await expect(adminFeeRow.getByText('Pago', { exact: true })).toBeVisible();
      await expect(adminFeeRow.getByText(/Aprovado via Mercado Pago #sim-.* \(simulado\)/)).toBeVisible();

      const paidFee = (await getFees(admin, group.id, match.id)).find((item) => item.playerProfileId === me.playerProfileId);
      expect(paidFee?.status).toBe('Paid');
      expect(paidFee?.paymentSource).toBe('Pix');
      expect(paidFee?.paidAt).toBeTruthy();
      expect(paidFee?.latestPix?.status).toBe('Approved');
      const paidCharge = await getJson<PixCharge>(admin, `/api/payments/pix/${newCharge.id}`);
      expect(paidCharge.status).toBe('Approved');
      expect(paidCharge.obligationStatus).toBe('Paid');
      expect((await player.client.post(`/api/payments/diarias/${match.id}/pix`)).status()).toBe(409);

      await page.context().clearCookies();
      await login(page, player.phone);
      await gotoPayments(page);
      await expect(row.getByText('Diária paga')).toBeVisible();
      await expect(row.getByText(/Pago via Pix em \d{2}\/\d{2}\/\d{4}/)).toBeVisible();
      await expect(row.getByRole('button', { name: /Pagar/ })).toHaveCount(0);
      await page.reload();
      await expect(row.getByText('Diária paga')).toBeVisible();
      await expect(row.getByRole('button', { name: /Pagar/ })).toHaveCount(0);
    } finally {
      try {
        if (group && activeBefore) {
          if (matchId) await cancelIfActive(admin, matchId);
          expect(await activeMatchIds(admin, group.id), 'conjunto ativo restaurado').toEqual(activeBefore);
        }
      } finally {
        await disposeAll(player.client, other.client, admin);
      }
    }
  });

  test('INT-PAYMENTS-03 / CANCELLATION-FINE-01/02/07/08/09 multa simulada expira, quita no admin e é dispensada com motivo', async ({ page }) => {
    test.setTimeout(300_000);
    const admin = await adminClient();
    const playerFine = await playerClient('Pagamentos Multa Paga');
    const playerWaive = await playerClient('Pagamentos Multa Dispensada');
    const other = await playerClient('Pagamentos Multa Intrusa');
    let group: Group | null = null;
    let scheduleBefore: Schedule | null = null;
    let activeBefore: string[] | null = null;
    let matchId: string | null = null;
    try {
      group = await currentGroup(admin);
      scheduleBefore = await getSchedule(admin, group.id);
      activeBefore = await activeMatchIds(admin, group.id);
      const settings = await getJson<GatewayStatus>(admin, `/api/groups/${group.id}/payments/settings`);
      expectSimulatorGateway(settings);

      // CANCELLATION-FINE-01 pela web: valor negativo é recusado e não altera a configuração.
      await login(page, adminPhone);
      await page.goto('/admin/aberturas');
      const fineSwitch = page.getByRole('button', { name: 'Multa por cancelamento' });
      await expect(fineSwitch).toBeVisible();
      if ((await fineSwitch.getAttribute('aria-pressed')) !== 'true') await fineSwitch.click();
      await expect(fineSwitch).toHaveAttribute('aria-pressed', 'true');
      await page.getByLabel('Local').fill('Arena da Multa Integrada');
      await page.getByLabel('Limite sem multa').fill('00:00');
      const beforeInvalid = await getSchedule(admin, group.id);
      // Multa negativa é barrada na própria tela, sem PUT (a recusa da API, invalid_fine_amount,
      // fica coberta em CancellationFineApiTests e CancellationFinePolicyTests).
      const schedulePuts: string[] = [];
      const trackPut = (request: { method(): string; url(): string }) => {
        if (request.method() === 'PUT' && request.url().endsWith(`/api/groups/${group!.id}/registration-schedule`)) schedulePuts.push(request.url());
      };
      page.on('request', trackPut);
      const fineInput = page.getByLabel('Multa (R$)');
      await fineInput.fill('-5');
      await page.getByRole('button', { name: 'Salvar configuração' }).click();
      await expect(page.getByRole('alert').filter({ hasText: /Informe um valor de multa válido/ })).toBeVisible();
      await expect(fineInput).toHaveAttribute('aria-invalid', 'true');
      page.off('request', trackPut);
      expect(schedulePuts, 'multa negativa não pode chegar à API').toHaveLength(0);
      // A recusa não pode ter alterado a configuração anterior persistida (local vazio continua vazio).
      const afterInvalid = await getSchedule(admin, group.id);
      expectScheduleConfig({ ...scheduleBody(beforeInvalid), location: beforeInvalid.location }, afterInvalid);

      await page.getByLabel('Multa (R$)').fill('15');
      const saveResponse = page.waitForResponse(
        (response) => response.request().method() === 'PUT' && response.url().endsWith(`/api/groups/${group!.id}/registration-schedule`),
      );
      await page.getByRole('button', { name: 'Salvar configuração' }).click();
      expect((await saveResponse).status()).toBe(200);
      await expect(page.getByRole('alert').filter({ hasText: /maior ou igual a zero/ })).toHaveCount(0);
      const schedule = await getSchedule(admin, group.id);
      expect(schedule.cancellationFineEnabled).toBe(true);
      expect(schedule.cancellationFineDeadline).toBe('00:00');
      expect(schedule.cancellationFineAmount).toBe(15);

      // Duas saídas no dia do jogo lançam duas multas pendentes de R$ 15,00.
      // A partida começa agora para garantir que a data local da partida é a de hoje.
      const match = await createOpenMatch(admin, group.id, `Multa Pix ${Date.now()}`, new Date());
      matchId = match.id;
      expect(await activeMatchIds(admin, group.id), 'partida da multa no conjunto ativo').toContain(match.id);
      await joinViaApi(playerFine.client, match.id);
      await joinViaApi(playerWaive.client, match.id);
      const fineMe = await currentMe(playerFine.client);
      const waiveMe = await currentMe(playerWaive.client);

      // CANCELLATION-FINE-07: a prévia informa o valor antes de sair.
      const preview = await getJson<MatchDetail>(playerFine.client, `/api/matches/${match.id}`);
      expect(preview.leaveFineAmount).toBe(15);

      await leaveViaApi(playerFine.client, match.id);
      await leaveViaApi(playerWaive.client, match.id);
      const fines = await getFines(admin, group.id, match.id);
      const finePaid = fines.find((item) => item.playerProfileId === fineMe.playerProfileId);
      const fineWaived = fines.find((item) => item.playerProfileId === waiveMe.playerProfileId);
      if (!finePaid || !fineWaived) throw new Error('As multas das saídas não foram lançadas.');
      expect(finePaid.status).toBe('Pending');
      expect(finePaid.amount).toBe(15);
      expect(finePaid.dueAt).toBeTruthy();
      expect(fineWaived.status).toBe('Pending');

      const playerPayments = await getMyPayments(playerFine.client, group.id);
      expect(playerPayments.fines.find((item) => item.fineId === finePaid.fineId)?.status).toBe('Pending');
      expect(playerPayments.fines.find((item) => item.fineId === finePaid.fineId)?.amount).toBe(15);

      // Autorização: multa alheia não gera Pix, não é listada, não é dispensada e não reconcilia.
      expect((await other.client.post(`/api/payments/multas/${finePaid.fineId}/pix`)).status()).toBe(403);
      expect((await other.client.get(`/api/groups/${group.id}/matches/${match.id}/fines`)).status()).toBe(403);
      expect((await other.client.post(`/api/groups/${group.id}/fines/${finePaid.fineId}/waive`, {
        data: { reason: 'tentativa de terceiro' },
      })).status()).toBe(403);
      expect((await playerFine.client.post(`/api/groups/${group.id}/fines/${finePaid.fineId}/waive`, {
        data: { reason: 'tentativa do próprio jogador' },
      })).status()).toBe(403);
      expect((await playerFine.client.post(`/api/groups/${group.id}/payments/pix/reconcile`)).status()).toBe(403);

      // Multa paga: Pix pela web, expiração simulada, novo Pix e recarga coerente.
      await page.context().clearCookies();
      await login(page, playerFine.phone);
      await gotoPayments(page);
      await expect(page.getByRole('heading', { name: 'Multas', exact: true })).toBeVisible();
      const fineRow = page.locator(`[data-pix-item="f:${finePaid.fineId}"]`);
      await expect(fineRow).toBeVisible();
      await expect(fineRow.getByText('Pendente', { exact: true })).toBeVisible();
      await expect(fineRow.getByText(new RegExp(`^${brl(15)}$`))).toBeVisible();
      await expect(fineRow.getByText(/Vence .*23:59/)).toBeVisible();

      const payFineButton = fineRow.getByRole('button', { name: new RegExp(`Pagar multa de ${brl(15)} com Pix`) });
      const firstChargeResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/payments/multas/${finePaid.fineId}/pix`),
      );
      await payFineButton.click();
      const firstResponse = await firstChargeResponse;
      expect(firstResponse.status()).toBe(200);
      const firstCharge = (await firstResponse.json()) as PixCharge;
      expect(firstCharge.kind).toBe('CancellationFine');
      expect(firstCharge.status).toBe('Pending');
      expect(firstCharge.amount).toBe(15);
      expectSimulatedCharge(firstCharge);

      const dialog = checkout(page);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByLabel('Código Pix Copia e Cola')).toHaveValue(firstCharge.qrCode ?? '');

      const expireResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/payments/pix/${firstCharge.id}/simulate-expire`),
      );
      await dialog.getByRole('button', { name: 'Simular expiração' }).click();
      expect((await expireResponse).status()).toBe(200);
      await expect(dialog.getByText('Expirado', { exact: true })).toBeVisible();
      await dialog.getByRole('button', { name: 'Fechar' }).click();

      await page.reload();
      await expect(fineRow.getByText('Pendente', { exact: true })).toBeVisible();
      const expiredFineCharge = await getJson<PixCharge>(playerFine.client, `/api/payments/pix/${firstCharge.id}`);
      expect(expiredFineCharge.status).toBe('Expired');
      expect(expiredFineCharge.obligationStatus).toBe('Pending');

      const newChargeResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/payments/multas/${finePaid.fineId}/pix`),
      );
      await fineRow.getByRole('button', { name: new RegExp(`Pagar multa de ${brl(15)} com Pix`) }).click();
      const renewal = await newChargeResponse;
      expect(renewal.status()).toBe(200);
      const newCharge = (await renewal.json()) as PixCharge;
      expect(newCharge.id).not.toBe(firstCharge.id);
      expectSimulatedCharge(newCharge);
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Fechar' }).click();

      // Admin aprova na aba Transações Pix da API real; o provedor é o simulador.
      await page.context().clearCookies();
      await login(page, adminPhone);
      await page.goto('/admin/mensalistas');
      await page.getByRole('tab', { name: 'Pix' }).click();
      const chargeCard = page
        .getByRole('listitem')
        .filter({ hasText: `${playerFine.name} · Multa` })
        .filter({ has: page.getByRole('button', { name: `Mais ações da cobrança de ${playerFine.name}` }) });
      await expect(chargeCard).toBeVisible();
      await expect(chargeCard.getByText(/Provedor: sim-.* · simulado/)).toBeVisible();
      await chargeCard.getByRole('button', { name: `Mais ações da cobrança de ${playerFine.name}` }).click();
      const approveResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/payments/pix/${newCharge.id}/simulate-approve`),
      );
      await page.getByRole('button', { name: 'Simular aprovação' }).click();
      expect((await approveResponse).status()).toBe(200);
      await expect(page.getByText('Pagamento simulado e confirmado!', { exact: true })).toBeVisible();
      await expect(page.getByRole('listitem').filter({ hasText: `${playerFine.name} · Multa` }).filter({ hasText: 'Confirmado' })).toBeVisible();

      const paidFine = (await getFines(admin, group.id, match.id)).find((item) => item.fineId === finePaid.fineId);
      expect(paidFine?.status).toBe('Paid');
      expect(paidFine?.paidAt).toBeTruthy();
      expect(paidFine?.latestPix?.status).toBe('Approved');
      const paidFineCharge = await getJson<PixCharge>(admin, `/api/payments/pix/${newCharge.id}`);
      expect(paidFineCharge.status).toBe('Approved');
      expect(paidFineCharge.obligationStatus).toBe('Paid');
      expect((await playerFine.client.post(`/api/payments/multas/${finePaid.fineId}/pix`)).status()).toBe(409);

      await page.context().clearCookies();
      await login(page, playerFine.phone);
      await gotoPayments(page);
      await expect(fineRow.getByText('Multa paga')).toBeVisible();
      await expect(fineRow.getByRole('button', { name: /Pagar multa/ })).toHaveCount(0);
      await page.reload();
      await expect(fineRow.getByText('Multa paga')).toBeVisible();
      expect((await getMyPayments(playerFine.client, group.id)).fines.find((item) => item.fineId === finePaid.fineId)?.status).toBe('Paid');

      // CANCELLATION-FINE-09: o admin dispensa a segunda multa com motivo; a API não expõe leitura de AuditEntries,
      // então o observável suportado é o waiverReason persistido no recurso (a entrada de auditoria não é verificada).
      const waiveChargeResponse = await playerWaive.client.post(`/api/payments/multas/${fineWaived.fineId}/pix`);
      await requireOk(waiveChargeResponse, 'Gerar Pix da multa que será dispensada');
      const waiveCharge = (await waiveChargeResponse.json()) as PixCharge;
      expect(waiveCharge.status).toBe('Pending');
      expectSimulatedCharge(waiveCharge);

      await page.context().clearCookies();
      await login(page, adminPhone);
      await page.goto('/admin/mensalistas');
      await openRoundForMatch(page, group.id, match.id);
      const waiveRow = page
        .getByRole('listitem')
        .filter({ hasText: playerWaive.name })
        .filter({ hasText: 'Multa' });
      await expect(waiveRow).toBeVisible();
      await waiveRow.getByRole('button', { name: 'Dispensar' }).click();
      const waiveDialog = page.getByRole('alertdialog', { name: `Dispensar multa de ${playerWaive.name}?` });
      await expect(waiveDialog).toBeVisible();
      const reason = 'Falta justificada ao trabalho';
      await waiveDialog.getByLabel('Motivo da dispensa').fill(reason);
      const waiveResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith(`/api/groups/${group!.id}/fines/${fineWaived.fineId}/waive`),
      );
      await waiveDialog.getByRole('button', { name: 'Dispensar multa' }).click();
      expect((await waiveResponse).status()).toBe(200);
      await expect(page.getByText(`Multa de ${playerWaive.name} dispensada.`, { exact: true })).toBeVisible();
      await expect(waiveRow.getByText('Dispensada', { exact: true })).toBeVisible();
      await expect(waiveRow.getByText(`Dispensada: ${reason}`, { exact: true })).toBeVisible();

      const waivedFine = (await getFines(admin, group.id, match.id)).find((item) => item.fineId === fineWaived.fineId);
      expect(waivedFine?.status).toBe('Exempt');
      expect(waivedFine?.waiverReason).toBe(reason);
      expect(waivedFine?.latestPix?.status).toBe('Cancelled');
      const cancelledCharge = await getJson<PixCharge>(admin, `/api/payments/pix/${waiveCharge.id}`);
      expect(cancelledCharge.status).toBe('Cancelled');
      expect((await playerWaive.client.post(`/api/payments/multas/${fineWaived.fineId}/pix`)).status()).toBe(409);
      expect((await getMyPayments(playerWaive.client, group.id)).fines.find((item) => item.fineId === fineWaived.fineId)?.status).toBe('Exempt');

      await page.context().clearCookies();
      await login(page, playerWaive.phone);
      await gotoPayments(page);
      const waivedRow = page.locator(`[data-pix-item="f:${fineWaived.fineId}"]`);
      await expect(waivedRow.getByText('Dispensada', { exact: true })).toBeVisible();
      await expect(waivedRow.getByRole('button', { name: /Pagar multa/ })).toHaveCount(0);
      await page.reload();
      await expect(waivedRow.getByText('Dispensada', { exact: true })).toBeVisible();
    } finally {
      try {
        try {
          if (group && scheduleBefore) {
            const restore = await admin.put(`/api/groups/${group.id}/registration-schedule`, {
              data: scheduleBody(scheduleBefore),
            });
            await requireOk(restore, 'Restaurar a agenda do cenário de multa');
            expect(restore.status(), 'HTTP da restauração da agenda').toBe(200);
            const restored = await getSchedule(admin, group.id);
            expectScheduleConfig(scheduleBody(scheduleBefore), restored);
          }
        } finally {
          if (group && activeBefore) {
            if (matchId) await cancelIfActive(admin, matchId);
            expect(await activeMatchIds(admin, group.id), 'conjunto ativo restaurado').toEqual(activeBefore);
          }
        }
      } finally {
        await disposeAll(playerFine.client, playerWaive.client, other.client, admin);
      }
    }
  });
});
