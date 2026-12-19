// @vitest-environment jsdom
import { StrictMode, createElement } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Group, HomeBootstrap, MatchDetail, MyNotifications, MyPayments, PlayerHistory, SeasonStats, User } from "./api";
import { apiReadKeys, peekCachedRead } from "./api";

/**
 * Contrato de `useSession` (decisões 3 e 4 do design do change ux-fluidez-pos-deploy).
 * O worker de 2.3 deve implementar sem alterar estes testes:
 *
 * - Na montagem do `SessionProvider`, `api.me()` e `api.currentGroup()` são disparados
 *   juntos (Promise.all), antes de qualquer um responder. O grupo só é aplicado se o
 *   usuário estiver autenticado; `me` nulo descarta o grupo.
 * - O aquecimento `fetch("/api/health")` pertence à fronteira compartilhada que envolve
 *   Login e a URL autenticada (`SessionProvider` no layout raiz), não mais ao `AppShell`:
 *   sai uma vez na abertura, sem `await`, e a falha é absorvida.
 * - `currentGroup` que respondeu 401 numa sessão anônima não pode envenenar a próxima
 *   sessão: `applyUser` (login) e `refresh` (login em outra aba) voltam a ler o grupo real.
 *   Uma sessão autenticada sem grupo válido continua representável (grupo nulo, sem erro).
 *
 * Regressões 6.1 (achados da revisão 5.5B):
 * - `applyUser` com a leitura inicial ainda em voo e falha do grupo conclui `loading`,
 *   preserva a identidade confirmada, expõe erro recuperável, descarta o grupo anterior
 *   e recupera no `refresh`.
 * - Um grupo lido enquanto `/me` falhava sem identidade confirmada não pode ser
 *   publicado para a conta que a tentativa seguinte confirmar; a sessão aguarda o
 *   grupo dessa conta e só então o publica.
 */

const mocks = vi.hoisted(() => ({
  me: vi.fn(),
  currentGroup: vi.fn(),
  pathname: "/",
  replace: vi.fn(),
  back: vi.fn(),
}));

/**
 * O mock de `api` delega para o módulo real nos cenários de cache: a resposta 401 que
 * ficou guardada e o descarte de resposta atrasada só existem na implementação real.
 */
const realApi = vi.hoisted(() => ({
  currentGroup: (() => Promise.resolve(null)) as () => Promise<Group | null>,
  clearApiCache: (() => undefined) as () => void,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ replace: mocks.replace, back: mocks.back }),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  realApi.currentGroup = actual.api.currentGroup;
  realApi.clearApiCache = actual.clearApiCache;
  return { ...actual, api: { ...actual.api, me: mocks.me, currentGroup: mocks.currentGroup } };
});

vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/components/pwa/InstallAppBanner", () => ({ InstallAppBanner: () => null }));

import { AppShell } from "@/components/AppShell";
import { SessionProvider, useSession } from "./useSession";

const user: User = {
  id: "u1",
  phone: "11999990000",
  registeredName: "Lucas 7",
  nickname: null,
  displayName: "Lucas 7",
  playerProfileId: "p1",
  memberships: [{ groupId: "g1", groupName: "Pelada", groupSlug: "pelada", role: "Player", status: "Active" }],
};

const group: Group = {
  id: "g1",
  name: "Pelada de quinta",
  slug: "pelada-de-quinta",
  timeZoneId: "America/Sao_Paulo",
  role: "Player",
};

const bootstrapUpcoming: MatchDetail = {
  match: {
    id: "m1",
    groupId: "g1",
    title: "Pelada de quinta",
    startsAt: "2026-12-10T23:00:00Z",
    location: "Arena Pombal",
    playerLimit: 18,
    status: "RegistrationOpen",
    confirmedCount: 12,
    waitlistCount: 0,
    spotsRemaining: 6,
  },
  myStatus: "Confirmed",
  myWaitlistPosition: null,
  confirmed: [],
  waitlist: [],
  version: 1,
  groupTimeZoneId: "America/Sao_Paulo",
  leaveFineAmount: null,
};

const bootstrapPayments: MyPayments = {
  gateway: {
    mode: "Simulator",
    isConfigured: true,
    isSimulated: true,
    webhookSecretConfigured: false,
    defaultMonthlyFee: 100,
    defaultMatchDayFee: 25,
    pixExpirationMinutes: 30,
    webhookPath: "/api/payments/webhook",
  },
  isMonthlyMember: false,
  currentPeriod: { year: 2026, month: 12, label: "Dezembro de 2026" },
  memberships: [],
  matchDays: [],
  fines: [],
};

const bootstrapSeason: SeasonStats = {
  year: 2020,
  month: 1,
  timeZoneId: "America/Sao_Paulo",
  monthScorers: [],
  yearScorers: [],
  colors: [],
  players: [],
  rounds: [],
};

const bootstrapHistory: PlayerHistory = {
  playerProfileId: "p1",
  displayName: "Lucas 7",
  skillRating: null,
  history: [],
};

const bootstrapNotifications: MyNotifications = {
  items: [],
  unreadCount: 3,
  nextCursor: null,
  push: { mode: "Simulator", keyId: "k1" },
  devices: [],
};

const homeBootstrap: HomeBootstrap = {
  user,
  group,
  upcoming: bootstrapUpcoming,
  myPayments: bootstrapPayments,
  season: bootstrapSeason,
  playerHistory: bootstrapHistory,
  notifications: bootstrapNotifications,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let sessionActions: { refresh: () => Promise<void>; applyUser: (me: User) => Promise<void> } | null = null;

/** Expõe o contexto de sessão no DOM para as asserções e guarda as ações para o teste. */
function Probe() {
  const session = useSession(false);
  sessionActions = { refresh: session.refresh, applyUser: session.applyUser };
  return createElement(
    "div",
    null,
    createElement("span", { "data-testid": "loading" }, String(session.loading)),
    createElement("span", { "data-testid": "user" }, session.user?.displayName ?? "sem usuário"),
    createElement("span", { "data-testid": "group" }, session.group?.name ?? "sem grupo"),
    createElement("span", { "data-testid": "error" }, session.error ?? ""),
  );
}

function renderSession() {
  return render(createElement(SessionProvider, null, createElement(Probe)));
}

/** Página protegida típica: `useSession()` com `requireAuth` ligado (encaminha em 401 real). */
function AuthProbe() {
  const session = useSession();
  return createElement(
    "div",
    null,
    createElement("span", { "data-testid": "auth-user" }, session.user?.displayName ?? "sem usuário"),
    createElement("span", { "data-testid": "auth-error" }, session.error ?? ""),
  );
}

/** Esvazia a fila de microtasks para cadeias curtas de promessas já resolvidas. */
async function flushMicrotasks() {
  await act(async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Usa o `currentGroup` real (cache por aba) em vez do mock, para provar o 401 descartado. */
function useRealCurrentGroup() {
  mocks.currentGroup.mockImplementation(() => realApi.currentGroup());
}

/** `/api/health` fica pendente: nenhum conteúdo pode esperar por ele. */
function pendingHealth() {
  const fetchMock = vi.fn<(url: string) => Promise<Response>>();
  fetchMock.mockImplementation(() => new Promise<Response>(() => undefined));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  mocks.me.mockReset();
  mocks.currentGroup.mockReset();
  mocks.pathname = "/";
  mocks.replace.mockReset();
  mocks.back.mockReset();
  sessionActions = null;
  // A fronteira compartilhada dispara o health em toda abertura; os testes que não
  // estão medindo o aquecimento deixam essa chamada pendente.
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
});

afterEach(() => {
  cleanup();
  delete (window as Window & { __faHomeBootstrap?: unknown }).__faHomeBootstrap;
  realApi.clearApiCache();
  vi.unstubAllGlobals();
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
});

describe("sessão e grupo em paralelo", () => {
  it("dispara me e grupo antes de qualquer resposta", async () => {
    const me = deferred<User | null>();
    const currentGroup = deferred<Group | null>();
    mocks.me.mockReturnValue(me.promise);
    mocks.currentGroup.mockReturnValue(currentGroup.promise);

    renderSession();
    await act(async () => {
      await Promise.resolve();
    });

    // As duas requisições saem juntas; nenhuma espera a resposta da outra.
    expect(mocks.me).toHaveBeenCalledTimes(1);
    expect(mocks.currentGroup).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("loading").textContent).toBe("true");

    await act(async () => {
      me.resolve(user);
      currentGroup.resolve(group);
    });
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
    expect(screen.getByTestId("user").textContent).toBe("Lucas 7");
    expect(screen.getByTestId("group").textContent).toBe("Pelada de quinta");
  });

  it("descarta o grupo quando me não está autenticado", async () => {
    const me = deferred<User | null>();
    const currentGroup = deferred<Group | null>();
    mocks.me.mockReturnValue(me.promise);
    mocks.currentGroup.mockReturnValue(currentGroup.promise);

    renderSession();
    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.currentGroup).toHaveBeenCalledTimes(1);

    // O grupo responde antes do me, mas a sessão não existe: o resultado é descartado.
    await act(async () => {
      currentGroup.resolve(group);
    });
    await act(async () => {
      me.resolve(null);
    });
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));

    expect(screen.getByTestId("user").textContent).toBe("sem usuário");
    expect(screen.getByTestId("group").textContent).toBe("sem grupo");
  });

  it("applyUser vindo de sessão anônima não reaproveita o 401 de currentGroup", async () => {
    realApi.clearApiCache();
    let groupReads = 0;
    const fetchMock = vi.fn((url: string) => {
      const path = new URL(String(url), "http://localhost").pathname;
      if (path === "/api/groups/current") {
        groupReads += 1;
        return Promise.resolve(groupReads === 1 ? jsonResponse({ title: "Não autenticado" }, 401) : jsonResponse(group));
      }
      if (path === "/api/health") return new Promise<Response>(() => undefined);
      throw new Error(`fetch inesperado: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    mocks.me.mockResolvedValue(null);
    useRealCurrentGroup();

    renderSession();
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
    expect(screen.getByTestId("group").textContent).toBe("sem grupo");
    expect(groupReads).toBe(1);

    // A sessão nasceu anônima (401 guardado) e o login da mesma aba aplica o usuário:
    // o grupo real precisa ser lido, não o null do cache.
    await act(async () => {
      await sessionActions!.applyUser(user);
    });

    expect(screen.getByTestId("user").textContent).toBe("Lucas 7");
    expect(screen.getByTestId("group").textContent).toBe("Pelada de quinta");
    expect(groupReads).toBe(2);
  });

  it("refresh após login em outra aba volta com o grupo real, sem o 401 da sessão anônima", async () => {
    realApi.clearApiCache();
    let groupReads = 0;
    const fetchMock = vi.fn((url: string) => {
      const path = new URL(String(url), "http://localhost").pathname;
      if (path === "/api/groups/current") {
        groupReads += 1;
        return Promise.resolve(groupReads === 1 ? jsonResponse({ title: "Não autenticado" }, 401) : jsonResponse(group));
      }
      if (path === "/api/health") return new Promise<Response>(() => undefined);
      throw new Error(`fetch inesperado: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    mocks.me.mockResolvedValue(null);
    useRealCurrentGroup();

    renderSession();
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
    expect(groupReads).toBe(1);

    // Outra aba autenticou: o refresh desta aba precisa ver o usuário novo (sem cache)
    // e buscar o grupo de novo em vez de servir o null do 401 anterior.
    mocks.me.mockResolvedValue(user);
    await act(async () => {
      await sessionActions!.refresh();
    });

    expect(mocks.me).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("user").textContent).toBe("Lucas 7");
    expect(screen.getByTestId("group").textContent).toBe("Pelada de quinta");
    expect(groupReads).toBe(2);
  });

  it("sessão autenticada sem grupo válido continua representável", async () => {
    realApi.clearApiCache();
    const fetchMock = vi.fn((url: string) => {
      const path = new URL(String(url), "http://localhost").pathname;
      if (path === "/api/groups/current") return Promise.resolve(jsonResponse({ title: "Sem grupo" }, 404));
      if (path === "/api/health") return new Promise<Response>(() => undefined);
      throw new Error(`fetch inesperado: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    mocks.me.mockResolvedValue(user);
    useRealCurrentGroup();

    renderSession();
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));

    // 404 = usuário válido ainda sem grupo; não é erro de sessão nem trava o provider.
    expect(screen.getByTestId("user").textContent).toBe("Lucas 7");
    expect(screen.getByTestId("group").textContent).toBe("sem grupo");
    expect(screen.getByTestId("error").textContent).toBe("");
  });

  it("descarta a resposta de grupo que chega depois da troca de sessão", async () => {
    realApi.clearApiCache();
    const slowGroup = deferred<Group>();
    const otherUser: User = { ...user, id: "u2", displayName: "Outro jogador" };
    const otherGroup: Group = { ...group, id: "g2", name: "Outro grupo" };
    let groupReads = 0;
    const fetchMock = vi.fn((url: string) => {
      const path = new URL(String(url), "http://localhost").pathname;
      if (path === "/api/groups/current") {
        groupReads += 1;
        return groupReads === 1
          ? slowGroup.promise.then((value) => jsonResponse(value))
          : Promise.resolve(jsonResponse(otherGroup));
      }
      if (path === "/api/health") return new Promise<Response>(() => undefined);
      throw new Error(`fetch inesperado: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    mocks.me.mockResolvedValue(user);
    // Montagem inicial já com a sessão aplicada; a rede fica para as leituras seguintes.
    mocks.currentGroup.mockResolvedValueOnce(group);
    useRealCurrentGroup();

    renderSession();
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
    expect(screen.getByTestId("group").textContent).toBe("Pelada de quinta");

    // `refresh` da sessão antiga começa uma leitura que ainda não respondeu.
    let refreshing!: Promise<void>;
    act(() => {
      refreshing = sessionActions!.refresh();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(groupReads).toBe(1);

    // Troca de identidade enquanto a leitura antiga está em voo.
    await act(async () => {
      await sessionActions!.applyUser(otherUser);
    });
    expect(groupReads).toBe(2);
    expect(screen.getByTestId("user").textContent).toBe("Outro jogador");
    expect(screen.getByTestId("group").textContent).toBe("Outro grupo");

    // A leitura antiga responde atrasada: não pode sobrescrever a sessão nova.
    await act(async () => {
      slowGroup.resolve(group);
      await refreshing;
    });

    expect(screen.getByTestId("user").textContent).toBe("Outro jogador");
    expect(screen.getByTestId("group").textContent).toBe("Outro grupo");
  });

  it("applyUser com a sessão inicial em voo conclui loading, preserva a identidade, expõe erro recuperável, descarta o grupo anterior e recupera no refresh", async () => {
    const initialMe = deferred<User | null>();
    const initialGroup = deferred<Group | null>();
    mocks.me.mockReturnValue(initialMe.promise);
    mocks.currentGroup.mockReturnValueOnce(initialGroup.promise);
    mocks.currentGroup.mockRejectedValueOnce(new Error("GET /api/groups/current falhou"));

    renderSession();
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId("loading").textContent).toBe("true");
    expect(mocks.me).toHaveBeenCalledTimes(1);
    expect(mocks.currentGroup).toHaveBeenCalledTimes(1);

    // Login durante a leitura inicial (cold start): `applyUser` avança a versão e a leitura
    // do grupo dele falha. O desfecho da promessa de `applyUser` não importa — quem precisa
    // se recuperar é o estado público da sessão.
    const applying = sessionActions!.applyUser(user).then(
      () => undefined,
      () => undefined,
    );
    await act(async () => {
      await applying;
    });
    expect(mocks.currentGroup).toHaveBeenCalledTimes(2);

    // A operação ativa encerra o loading, mantém o usuário confirmado e expõe o erro
    // para a ação de recuperação; nenhum grupo anterior aparece.
    expect(screen.getByTestId("loading").textContent).toBe("false");
    expect(screen.getByTestId("user").textContent).toBe("Lucas 7");
    expect(screen.getByTestId("group").textContent).toBe("sem grupo");
    expect(screen.getByTestId("error").textContent).toContain("GET /api/groups/current falhou");

    // A leitura paralela inicial, atrasada, não pode ressuscitar usuário ou grupo anteriores.
    await act(async () => {
      initialGroup.resolve({ ...group, id: "g0", name: "Grupo anterior" });
      initialMe.resolve({ ...user, id: "u0", displayName: "Usuário anterior" });
    });
    await flushMicrotasks();
    expect(screen.getByTestId("loading").textContent).toBe("false");
    expect(screen.getByTestId("user").textContent).toBe("Lucas 7");
    expect(screen.getByTestId("group").textContent).toBe("sem grupo");

    // Recuperação no refresh: a mesma identidade lê o grupo e limpa o erro.
    mocks.me.mockResolvedValue(user);
    mocks.currentGroup.mockResolvedValue(group);
    await act(async () => {
      await sessionActions!.refresh();
    });
    expect(screen.getByTestId("loading").textContent).toBe("false");
    expect(screen.getByTestId("user").textContent).toBe("Lucas 7");
    expect(screen.getByTestId("group").textContent).toBe("Pelada de quinta");
    expect(screen.getByTestId("error").textContent).toBe("");
  });

  it("applyUser de outra conta com falha de grupo descarta o grupo anterior, expõe erro e recupera no refresh", async () => {
    mocks.me.mockResolvedValue(user);
    mocks.currentGroup.mockResolvedValue(group);
    renderSession();
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
    expect(screen.getByTestId("group").textContent).toBe("Pelada de quinta");

    const otherUser: User = { ...user, id: "u2", displayName: "Outra pessoa" };
    const otherGroup: Group = { ...group, id: "g2", name: "Grupo da outra conta" };
    mocks.currentGroup.mockRejectedValueOnce(new Error("GET /api/groups/current falhou"));
    const applying = sessionActions!.applyUser(otherUser).then(
      () => undefined,
      () => undefined,
    );
    await act(async () => {
      await applying;
    });

    // Identidade nova confirmada fica, o grupo da conta anterior sai de tela e o erro
    // aparece em vez de um estado vazio silencioso.
    expect(screen.getByTestId("loading").textContent).toBe("false");
    expect(screen.getByTestId("user").textContent).toBe("Outra pessoa");
    expect(screen.getByTestId("group").textContent).toBe("sem grupo");
    expect(screen.getByTestId("error").textContent).toContain("GET /api/groups/current falhou");

    mocks.me.mockResolvedValue(otherUser);
    mocks.currentGroup.mockResolvedValue(otherGroup);
    await act(async () => {
      await sessionActions!.refresh();
    });
    expect(screen.getByTestId("loading").textContent).toBe("false");
    expect(screen.getByTestId("user").textContent).toBe("Outra pessoa");
    expect(screen.getByTestId("group").textContent).toBe("Grupo da outra conta");
    expect(screen.getByTestId("error").textContent).toBe("");
  });

  it("grupo lido enquanto /me falhava sem identidade confirmada não é publicado para a conta seguinte", async () => {
    realApi.clearApiCache();
    const userB: User = { ...user, id: "ub", displayName: "Conta B" };
    const groupA: Group = { ...group, id: "ga", name: "Grupo A" };
    const groupB: Group = { ...group, id: "gb", name: "Grupo B" };
    const meA = deferred<User | null>();
    const groupAFetch = deferred<Group>();
    const groupBFetch = deferred<Group>();
    let groupReads = 0;
    const fetchMock = vi.fn((url: string) => {
      const path = new URL(String(url), "http://localhost").pathname;
      if (path === "/api/groups/current") {
        groupReads += 1;
        // Cada leitura de rede recebe uma Response nova, mesmo resolvendo no mesmo valor:
        // revalidação em segundo plano e releitura pós-confirmação podem coexistir.
        return groupReads === 1
          ? groupAFetch.promise.then((value) => jsonResponse(value))
          : groupBFetch.promise.then((value) => jsonResponse(value));
      }
      if (path === "/api/health") return new Promise<Response>(() => undefined);
      throw new Error(`fetch inesperado: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    mocks.me.mockReturnValue(meA.promise);
    useRealCurrentGroup();

    renderSession();
    // Abertura continua paralela: `me` e o grupo saem juntos, antes de qualquer resposta.
    expect(mocks.me).toHaveBeenCalledTimes(1);
    expect(groupReads).toBe(1);
    expect(screen.getByTestId("loading").textContent).toBe("true");

    // O grupo A termina e entra no cache da aba; só então o `/me` falha, sem nenhuma
    // identidade confirmada (`previous` nulo).
    await act(async () => {
      groupAFetch.resolve(groupA);
    });
    await flushMicrotasks();
    await act(async () => {
      meA.reject(new Error("GET /api/auth/me falhou"));
    });
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
    expect(screen.getByTestId("user").textContent).toBe("sem usuário");
    expect(screen.getByTestId("group").textContent).toBe("sem grupo");
    expect(screen.getByTestId("error").textContent).toContain("GET /api/auth/me falhou");

    // A tentativa seguinte confirma a Conta B. Enquanto o grupo dela não chega, a sessão
    // não pode publicar o Grupo A que ficou no cache da tentativa sem identidade.
    mocks.me.mockResolvedValue(userB);
    let refreshing!: Promise<void>;
    act(() => {
      refreshing = sessionActions!.refresh().then(
        () => undefined,
        () => undefined,
      );
    });
    await flushMicrotasks();
    expect(screen.getByTestId("user").textContent).toBe("Conta B");
    expect(screen.getByTestId("group").textContent).toBe("sem grupo");

    await act(async () => {
      groupBFetch.resolve(groupB);
      await refreshing;
    });
    await flushMicrotasks();
    expect(screen.getByTestId("loading").textContent).toBe("false");
    expect(screen.getByTestId("user").textContent).toBe("Conta B");
    expect(screen.getByTestId("group").textContent).toBe("Grupo B");
    expect(screen.getByTestId("error").textContent).toBe("");
  });
});

describe("aquecimento da API na fronteira compartilhada", () => {
  it("dispara /api/health uma vez na abertura, sem bloquear o conteúdo", async () => {
    const health = pendingHealth();
    mocks.me.mockReturnValue(new Promise<User | null>(() => undefined));
    mocks.currentGroup.mockReturnValue(new Promise<Group | null>(() => undefined));

    const view = renderSession();

    // O conteúdo (aqui, o próprio indicador da sessão) já está na tela com o health pendente.
    expect(screen.getByTestId("loading").textContent).toBe("true");
    expect(health).toHaveBeenCalledTimes(1);
    expect(new URL(String(health.mock.calls[0][0]), "http://localhost").pathname).toBe("/api/health");

    // A mesma fronteira atende Login e a URL autenticada: trocar o conteúdo não repete o GET.
    view.rerender(createElement(SessionProvider, null, createElement("p", null, "conteúdo autenticado")));
    expect(screen.getByText("conteúdo autenticado")).toBeTruthy();
    expect(health).toHaveBeenCalledTimes(1);
  });

  it("absorve a falha de /api/health sem derrubar a sessão", async () => {
    const health = deferred<Response>();
    const fetchMock = vi.fn(() => health.promise);
    vi.stubGlobal("fetch", fetchMock);
    mocks.me.mockResolvedValue(null);
    mocks.currentGroup.mockResolvedValue(null);

    renderSession();
    expect(screen.getByText("sem usuário")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      health.reject(new TypeError("Failed to fetch"));
    });

    // A rejeição é descartada: a sessão conclui normalmente e o conteúdo continua ali.
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
    expect(screen.getByTestId("user").textContent).toBe("sem usuário");
    expect(screen.getByTestId("group").textContent).toBe("sem grupo");
  });

  it("a moldura sob a fronteira compartilhada não duplica o health", async () => {
    const health = pendingHealth();
    mocks.me.mockResolvedValue(user);
    mocks.currentGroup.mockResolvedValue(group);

    render(createElement(SessionProvider, null, createElement(AppShell, null, createElement("p", null, "conteúdo da tela"))));

    expect(screen.getByRole("navigation", { name: "Principal" })).toBeTruthy();
    expect(screen.getByText("conteúdo da tela")).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
    });
    expect(health).toHaveBeenCalledTimes(1);

    // A moldura segue reagindo ao estado do aparelho (banner offline).
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByText(/Sem conexão/)).toBeTruthy();

    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByText(/Sem conexão/)).toBeNull();
  });
});

describe("encaminhamento da rota protegida (preservado)", () => {
  function renderAuthProbe() {
    return render(createElement(SessionProvider, null, createElement(AuthProbe)));
  }

  it("401 real confirmado (/me nulo, sem erro) encaminha a rota protegida ao /login", async () => {
    mocks.me.mockResolvedValue(null);
    mocks.currentGroup.mockResolvedValue(null);

    renderAuthProbe();

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/login"));
    expect(screen.getByTestId("auth-user").textContent).toBe("sem usuário");
    expect(screen.getByTestId("auth-error").textContent).toBe("");
  });

  it("erro de leitura sem usuário mantém a rota protegida, sem encaminhar ao /login", async () => {
    mocks.me.mockRejectedValue(new Error("GET /api/auth/me falhou"));
    mocks.currentGroup.mockResolvedValue(null);

    renderAuthProbe();

    await waitFor(() => expect(screen.getByTestId("auth-error").textContent).toContain("GET /api/auth/me falhou"));
    await flushMicrotasks();
    expect(screen.getByTestId("auth-user").textContent).toBe("sem usuário");
    expect(mocks.replace).not.toHaveBeenCalledWith("/login");
  });
});

describe("bootstrap da Home no SessionProvider", () => {
  it("cold load autenticado consome o bootstrap pré-hidratado sem 2ª rodada, sem health e sem limpar o cache", async () => {
    const fetchMock = vi.fn((url: string) => {
      throw new Error(`fetch inesperado: ${new URL(String(url), "http://localhost").pathname}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    mocks.me.mockRejectedValue(new Error("/me não deveria ser chamado"));
    mocks.currentGroup.mockRejectedValue(new Error("currentGroup não deveria ser chamado"));
    window.__faHomeBootstrap = Promise.resolve(jsonResponse(homeBootstrap));

    renderSession();
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));

    expect(screen.getByTestId("user").textContent).toBe("Lucas 7");
    expect(screen.getByTestId("group").textContent).toBe("Pelada de quinta");
    expect(screen.getByTestId("error").textContent).toBe("");
    expect(mocks.me).not.toHaveBeenCalled();
    expect(mocks.currentGroup).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(window.__faHomeBootstrap).toBeUndefined();

    expect(peekCachedRead("/api/groups/current")).toEqual(group);
    expect(peekCachedRead(apiReadKeys.upcomingMatch("g1"))).toEqual(bootstrapUpcoming);
    expect(peekCachedRead(apiReadKeys.myPayments("g1"))).toEqual(bootstrapPayments);
    expect(peekCachedRead(apiReadKeys.season("g1", 2020, 1, false))).toEqual(bootstrapSeason);
    expect(peekCachedRead(apiReadKeys.playerHistory("p1"))).toEqual(bootstrapHistory);
    expect(peekCachedRead(apiReadKeys.notifications("g1", { limit: 1 }))).toEqual(bootstrapNotifications);
  });

  it("401 no bootstrap deixa usuário nulo, redireciona ao login e não hidrata cache", async () => {
    const fetchMock = vi.fn((url: string) => {
      throw new Error(`fetch inesperado: ${new URL(String(url), "http://localhost").pathname}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    mocks.me.mockResolvedValue(user);
    mocks.currentGroup.mockResolvedValue(group);
    window.__faHomeBootstrap = Promise.resolve(jsonResponse({ title: "Não autenticado" }, 401));

    render(createElement(SessionProvider, null, createElement(AuthProbe)));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/login"));

    expect(screen.getByTestId("auth-user").textContent).toBe("sem usuário");
    expect(screen.getByTestId("auth-error").textContent).toBe("");
    expect(mocks.me).not.toHaveBeenCalled();
    expect(mocks.currentGroup).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(peekCachedRead("/api/groups/current")).toBeUndefined();
    expect(peekCachedRead(apiReadKeys.upcomingMatch("g1"))).toBeUndefined();
  });

  it("404 no bootstrap cai de forma transparente para /me + /groups/current", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    mocks.me.mockResolvedValue(user);
    mocks.currentGroup.mockResolvedValue(group);
    window.__faHomeBootstrap = Promise.resolve(jsonResponse({ title: "Não encontrado" }, 404));

    renderSession();
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));

    expect(mocks.me).toHaveBeenCalledTimes(1);
    expect(mocks.currentGroup).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("user").textContent).toBe("Lucas 7");
    expect(screen.getByTestId("group").textContent).toBe("Pelada de quinta");
    expect(screen.getByTestId("error").textContent).toBe("");
  });

  it("erro de rede no bootstrap cai de forma transparente para /me + /groups/current", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    mocks.me.mockResolvedValue(user);
    mocks.currentGroup.mockResolvedValue(group);
    window.__faHomeBootstrap = Promise.reject(new TypeError("Failed to fetch"));

    renderSession();
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));

    expect(mocks.me).toHaveBeenCalledTimes(1);
    expect(mocks.currentGroup).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("user").textContent).toBe("Lucas 7");
    expect(screen.getByTestId("group").textContent).toBe("Pelada de quinta");
    expect(screen.getByTestId("error").textContent).toBe("");
  });

  it("logout limpa o cache inteiro e descarta bootstrap em voo", async () => {
    window.__faHomeBootstrap = Promise.resolve(jsonResponse(homeBootstrap));
    renderSession();
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
    expect(peekCachedRead(apiReadKeys.upcomingMatch("g1"))).toEqual(bootstrapUpcoming);

    const late = deferred<Response>();
    window.__faHomeBootstrap = late.promise;
    mocks.me.mockResolvedValue(null);
    mocks.currentGroup.mockResolvedValue(null);
    await act(async () => {
      await sessionActions!.refresh();
    });

    expect(screen.getByTestId("user").textContent).toBe("sem usuário");
    expect(peekCachedRead("/api/groups/current")).toBeUndefined();
    expect(peekCachedRead(apiReadKeys.upcomingMatch("g1"))).toBeUndefined();
    expect(peekCachedRead(apiReadKeys.notifications("g1", { limit: 1 }))).toBeUndefined();
    expect(window.__faHomeBootstrap).toBeUndefined();

    late.resolve(jsonResponse(homeBootstrap));
    await flushMicrotasks();
    expect(peekCachedRead(apiReadKeys.upcomingMatch("g1"))).toBeUndefined();
  });

  it("troca de conta limpa o cache e descarta bootstrap pendente sem vazar dados da conta anterior", async () => {
    window.__faHomeBootstrap = Promise.resolve(jsonResponse(homeBootstrap));
    renderSession();
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
    expect(peekCachedRead(apiReadKeys.upcomingMatch("g1"))).toEqual(bootstrapUpcoming);

    const late = deferred<Response>();
    window.__faHomeBootstrap = late.promise;
    const otherUser: User = { ...user, id: "u2", displayName: "Conta B", playerProfileId: "p2" };
    const otherGroup: Group = { ...group, id: "g2", name: "Grupo B" };
    mocks.currentGroup.mockResolvedValueOnce(otherGroup);

    await act(async () => {
      await sessionActions!.applyUser(otherUser);
    });
    expect(screen.getByTestId("user").textContent).toBe("Conta B");
    expect(screen.getByTestId("group").textContent).toBe("Grupo B");
    expect(window.__faHomeBootstrap).toBeUndefined();
    expect(peekCachedRead("/api/groups/current")).toBeUndefined();
    expect(peekCachedRead(apiReadKeys.upcomingMatch("g1"))).toBeUndefined();
    expect(peekCachedRead(apiReadKeys.season("g1", 2020, 1, false))).toBeUndefined();
    expect(peekCachedRead(apiReadKeys.notifications("g1", { limit: 1 }))).toBeUndefined();

    late.resolve(jsonResponse({ ...homeBootstrap, user: otherUser }));
    await flushMicrotasks();
    expect(screen.getByTestId("user").textContent).toBe("Conta B");
    expect(screen.getByTestId("group").textContent).toBe("Grupo B");
    expect(peekCachedRead(apiReadKeys.upcomingMatch("g1"))).toBeUndefined();
  });

  it("troca de conta enquanto o bootstrap inicial está em voo não aplica os dados antigos", async () => {
    const late = deferred<Response>();
    window.__faHomeBootstrap = late.promise;
    renderSession();
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId("loading").textContent).toBe("true");

    const otherUser: User = { ...user, id: "u2", displayName: "Conta B", playerProfileId: "p2" };
    const otherGroup: Group = { ...group, id: "g2", name: "Grupo B" };
    mocks.currentGroup.mockResolvedValueOnce(otherGroup);
    await act(async () => {
      await sessionActions!.applyUser(otherUser);
    });
    expect(screen.getByTestId("user").textContent).toBe("Conta B");
    expect(screen.getByTestId("group").textContent).toBe("Grupo B");
    expect(window.__faHomeBootstrap).toBeUndefined();

    late.resolve(jsonResponse(homeBootstrap));
    await flushMicrotasks();
    expect(screen.getByTestId("user").textContent).toBe("Conta B");
    expect(screen.getByTestId("group").textContent).toBe("Grupo B");
    expect(peekCachedRead("/api/groups/current")).toBeUndefined();
    expect(peekCachedRead(apiReadKeys.upcomingMatch("g1"))).toBeUndefined();
  });

  it("remontagem do efeito em React StrictMode reaproveita o bootstrap em voo sem chamar /api/auth/me", async () => {
    const fetchMock = vi.fn((url: string) => {
      throw new Error(`fetch inesperado: ${new URL(String(url), "http://localhost").pathname}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    mocks.me.mockRejectedValue(new Error("/me não deveria ser chamado"));
    mocks.currentGroup.mockRejectedValue(new Error("currentGroup não deveria ser chamado"));
    const response = deferred<Response>();
    window.__faHomeBootstrap = response.promise;

    render(createElement(StrictMode, null, createElement(SessionProvider, null, createElement(Probe))));
    await flushMicrotasks();
    expect(mocks.me).not.toHaveBeenCalled();
    expect(mocks.currentGroup).not.toHaveBeenCalled();

    await act(async () => {
      response.resolve(jsonResponse(homeBootstrap));
    });
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
    expect(screen.getByTestId("user").textContent).toBe("Lucas 7");
    expect(screen.getByTestId("group").textContent).toBe("Pelada de quinta");
    expect(mocks.me).not.toHaveBeenCalled();
    expect(mocks.currentGroup).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("cache de sessão após 60 s", () => {
  it("refresh após 60 s aguarda a revalidação e aplica o grupo renomeado", async () => {
    const realNow = Date.now.bind(Date);
    let offset = 0;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => realNow() + offset);
    try {
      const renamed: Group = { ...group, name: "Pelada renomeada" };
      let groupReads = 0;
      const fetchMock = vi.fn((url: string) => {
        const path = new URL(String(url), "http://localhost").pathname;
        if (path === "/api/groups/current") {
          groupReads += 1;
          return Promise.resolve(jsonResponse(groupReads === 1 ? group : renamed));
        }
        if (path === "/api/health") return new Promise<Response>(() => undefined);
        throw new Error(`fetch inesperado: ${path}`);
      });
      vi.stubGlobal("fetch", fetchMock);
      useRealCurrentGroup();
      mocks.me.mockResolvedValue(user);

      renderSession();
      await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
      expect(screen.getByTestId("group").textContent).toBe("Pelada de quinta");
      expect(groupReads).toBe(1);

      offset += 60_001;
      expect(peekCachedRead<Group>("/api/groups/current")).toEqual(group);
      await act(async () => {
        await sessionActions!.refresh();
      });
      expect(groupReads).toBe(2);
      expect(screen.getByTestId("group").textContent).toBe("Pelada renomeada");
      expect(peekCachedRead<Group>("/api/groups/current")).toEqual(renamed);
    } finally {
      nowSpy.mockRestore();
    }
  });
});
