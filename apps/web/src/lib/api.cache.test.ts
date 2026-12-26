import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminFine, Group, HomeBootstrap, MatchDetail, MyNotifications, MyPayments, PlayerHistory, SeasonStats, User } from "./api";
import { groupPeriod } from "./season";

/**
 * Contrato de rede/cache da decisão 2 e 3 do design do change ux-fluidez-pos-deploy.
 * O worker de 2.2 deve implementar em `lib/api.ts` sem alterar estes testes:
 *
 * - GETs passam por um cache em memória por aba, chaveado pelo caminho + query string.
 *   Um GET com dado em cache resolve na hora com o dado anterior e revalida em segundo
 *   plano (stale-while-revalidate); a próxima chamada já vê o dado revalidado.
 * - GETs iguais em voo são deduplicados: uma única requisição de rede para todos.
 * - Escrita bem-sucedida invalida as chaves do prefixo do recurso. Uma escrita em
 *   `/api/matches/{id}/...` invalida `/api/matches` (inclusive `/api/matches/upcoming`).
 *   `leaveMatch` também invalida `myPayments` e `matchFines` do grupo da partida, porque
 *   `LeaveAsync` lança a multa; `AdminRemoveAsync` não lança multa e não é coberto aqui.
 * - `logout` limpa o cache inteiro.
 * - Requisição em voo que termina DEPOIS de um `logout` ou de uma escrita que invalidou
 *   sua chave não pode repovoar o cache com o dado antigo.
 * - Toda chamada tem timeout de 15 s via AbortController.
 * - GET repete 1 vez (após 600 ms) em erro de rede ou 502/503/504; escrita nunca repete.
 *
 * O cache vive no módulo, então cada teste recarrega `./api` com `vi.resetModules()`
 * para começar vazio — por isso o import dinâmico no `beforeEach`.
 */

type ApiModule = typeof import("./api");

let mod: ApiModule;
let api: ApiModule["api"];
let fetchMock: ReturnType<typeof vi.fn>;

const group: Group = {
  id: "g1",
  name: "Pelada de quinta",
  slug: "pelada-de-quinta",
  timeZoneId: "America/Sao_Paulo",
  role: "Player",
};

const match: MatchDetail = {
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

const payments: MyPayments = {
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

const paymentsAfterLeave: MyPayments = {
  ...payments,
  fines: [
    {
      fineId: "fine-1",
      matchId: "m1",
      matchTitle: "Pelada de quinta",
      matchStartsAt: "2026-12-10T23:00:00Z",
      amount: 15,
      status: "Pending",
      dueAt: "2026-12-11T03:00:00Z",
      paidAt: null,
      latestPix: null,
    },
  ],
};

const adminFineAfterLeave: AdminFine = {
  fineId: "fine-1",
  matchId: "m1",
  playerProfileId: "p1",
  playerName: "Lucas 7",
  amount: 15,
  status: "Pending",
  dueAt: "2026-12-11T03:00:00Z",
  paidAt: null,
  waiverReason: null,
  latestPix: null,
};

const bootstrapUser: User = {
  id: "u1",
  phone: "11999990000",
  registeredName: "Lucas 7",
  nickname: null,
  displayName: "Lucas 7",
  playerProfileId: "p1",
  memberships: [{ groupId: "g1", groupName: "Pelada de quinta", groupSlug: "pelada-de-quinta", role: "Player", status: "Active" }],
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

const bootstrap: HomeBootstrap = {
  user: bootstrapUser,
  group,
  upcoming: match,
  myPayments: payments,
  season: bootstrapSeason,
  playerHistory: bootstrapHistory,
  notifications: bootstrapNotifications,
};

function stubBootstrapWindow(promise: Promise<Response>): { __faHomeBootstrap?: unknown } {
  const win: { __faHomeBootstrap?: unknown } = { __faHomeBootstrap: promise };
  vi.stubGlobal("window", win);
  return win;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Caminho e método de cada chamada de rede, na ordem em que saíram. */
function networkCalls() {
  return fetchMock.mock.calls.map(([url, init]) => ({
    path: new URL(String(url), "http://localhost").pathname,
    method: String((init as RequestInit | undefined)?.method ?? "GET"),
  }));
}

beforeEach(async () => {
  vi.resetModules();
  mod = await import("./api");
  api = mod.api;
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("cache de sessão com revalidação", () => {
  it("GET revisitado resolve com o dado anterior e revalida em segundo plano", async () => {
    const revalidated: Group = { ...group, name: "Pelada revalidada" };
    fetchMock
      .mockResolvedValueOnce(jsonResponse(group))
      .mockResolvedValueOnce(jsonResponse(revalidated));

    // Primeira leitura: sem cache, vai à rede.
    expect(await api.currentGroup()).toEqual(group);

    // Segunda leitura: devolve o dado antigo na hora e dispara a revalidação em segundo plano.
    expect(await api.currentGroup()).toEqual(group);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // A revalidação atualiza o cache; a próxima leitura já vê o dado novo.
    await flush();
    fetchMock.mockResolvedValueOnce(jsonResponse(revalidated));
    expect(await api.currentGroup()).toEqual(revalidated);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("GETs idênticos em voo são deduplicados", async () => {
    const pending = deferred<Response>();
    fetchMock.mockReturnValue(pending.promise);

    const first = api.currentGroup();
    const second = api.currentGroup();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    pending.resolve(jsonResponse(group));
    expect(await first).toEqual(group);
    expect(await second).toEqual(group);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("escrita bem-sucedida invalida o prefixo do recurso (partida e home)", async () => {
    const revalidatedMatch: MatchDetail = { ...match, version: 2 };
    const writtenMatch: MatchDetail = { ...match, version: 3, myStatus: "Confirmed" };
    const otherGroup: Group = { ...group, id: "g2", name: "Outro grupo" };

    fetchMock
      .mockResolvedValueOnce(jsonResponse(match)) // 1ª leitura de upcomingMatch (home)
      .mockResolvedValueOnce(jsonResponse(group)) // 1ª leitura de currentGroup
      .mockResolvedValueOnce(jsonResponse(match)) // 1ª leitura de getMatch (partida atual)
      .mockResolvedValueOnce(jsonResponse(revalidatedMatch)) // revalidação em voo do upcoming
      .mockResolvedValueOnce(jsonResponse(revalidatedMatch)) // revalidação em voo do getMatch
      .mockResolvedValueOnce(jsonResponse(writtenMatch)) // resposta do POST /join
      .mockResolvedValueOnce(jsonResponse(writtenMatch)) // upcoming após a escrita
      .mockResolvedValueOnce(jsonResponse(writtenMatch)) // getMatch após a escrita
      .mockResolvedValueOnce(jsonResponse(otherGroup)); // revalidação do grupo (não afetado)

    await api.upcomingMatch("g1");
    await api.currentGroup();
    await api.getMatch("m1");

    // Confirma que home e partida tinham cache: a segunda leitura devolve o dado anterior na hora.
    expect(await api.upcomingMatch("g1")).toEqual(match);
    expect(await api.getMatch("m1")).toEqual(match);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    await flush();

    await api.joinMatch("m1");
    expect(networkCalls().at(-1)).toEqual({ path: "/api/matches/m1/join", method: "POST" });

    // A escrita em /api/matches/m1/join invalida as chaves de /api/matches: a próxima
    // leitura da home e da partida vai à rede e recebe o estado atualizado.
    expect(await api.upcomingMatch("g1")).toEqual(writtenMatch);
    expect(await api.getMatch("m1")).toEqual(writtenMatch);

    // Escrita de partida não limpa o cache de grupo: o dado anterior continua valendo.
    expect(await api.currentGroup()).toEqual(group);

    expect(networkCalls()).toEqual([
      { path: "/api/matches/upcoming", method: "GET" },
      { path: "/api/groups/current", method: "GET" },
      { path: "/api/matches/m1", method: "GET" },
      { path: "/api/matches/upcoming", method: "GET" },
      { path: "/api/matches/m1", method: "GET" },
      { path: "/api/matches/m1/join", method: "POST" },
      { path: "/api/matches/upcoming", method: "GET" },
      { path: "/api/matches/m1", method: "GET" },
      { path: "/api/groups/current", method: "GET" },
    ]);
  });

  it("escrita recusada por conflito (409) descarta o snapshot: a próxima leitura busca o estado atual", async () => {
    const changed: MatchDetail = { ...match, version: 2 };
    stubBootstrapWindow(Promise.resolve(jsonResponse(bootstrap)));
    await mod.consumeHomeBootstrap();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ detail: "A fila mudou." }, 409))
      .mockResolvedValueOnce(jsonResponse(changed));

    await expect(api.joinMatch("m1")).rejects.toMatchObject({ status: 409 });

    expect(await api.upcomingMatch("g1", { awaitRevalidation: true })).toEqual(changed);
    expect(networkCalls()).toEqual([
      { path: "/api/matches/m1/join", method: "POST" },
      { path: "/api/matches/upcoming", method: "GET" },
    ]);
  });

  it("escrita recusada por outro motivo (400) mantém o snapshot", async () => {
    stubBootstrapWindow(Promise.resolve(jsonResponse(bootstrap)));
    await mod.consumeHomeBootstrap();
    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: "Pedido inválido." }, 400));

    await expect(api.joinMatch("m1")).rejects.toMatchObject({ status: 400 });

    expect(await api.upcomingMatch("g1")).toEqual(match);
    expect(networkCalls()).toEqual([{ path: "/api/matches/m1/join", method: "POST" }]);
  });

  it("getMatch com awaitRevalidation entrega o estado atual mesmo com cache de menos de 60 s", async () => {
    const waitlisted: MatchDetail = { ...match, myStatus: "Waitlisted", myWaitlistPosition: 1 };
    const promoted: MatchDetail = { ...match, version: 2 };
    fetchMock.mockResolvedValueOnce(jsonResponse(waitlisted)).mockResolvedValueOnce(jsonResponse(promoted));

    expect(await api.getMatch("m1", { awaitRevalidation: true })).toEqual(waitlisted);
    expect(await api.getMatch("m1", { awaitRevalidation: true })).toEqual(promoted);
  });

  it("chave do cache separa a mesma rota por parâmetros", async () => {
    const otherMatch: MatchDetail = {
      ...match,
      match: { ...match.match, id: "m2", groupId: "g2", title: "Pelada do sábado" },
    };
    fetchMock
      .mockResolvedValueOnce(jsonResponse(match))
      .mockResolvedValueOnce(jsonResponse(otherMatch));

    expect(await api.upcomingMatch("g1")).toEqual(match);
    expect(await api.upcomingMatch("g2")).toEqual(otherMatch);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("logout limpa o cache inteiro", async () => {
    const matchAfterLogout: MatchDetail = { ...match, version: 9, myStatus: null };
    const groupAfterLogout: Group = { ...group, name: "Grupo da próxima conta" };

    fetchMock
      .mockResolvedValueOnce(jsonResponse(match))
      .mockResolvedValueOnce(jsonResponse(group))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse(matchAfterLogout))
      .mockResolvedValueOnce(jsonResponse(groupAfterLogout));

    await api.upcomingMatch("g1");
    await api.currentGroup();
    await api.logout("u1");

    // Nenhuma leitura seguinte pode usar dado da conta anterior.
    expect(await api.upcomingMatch("g1")).toEqual(matchAfterLogout);
    expect(await api.currentGroup()).toEqual(groupAfterLogout);
    expect(networkCalls()[2]).toEqual({ path: "/api/auth/logout", method: "POST" });
  });

  it("GET em voo antes do logout não repovoa o cache limpo ao resolver", async () => {
    const late = deferred<Response>();
    const groupFromNextSession: Group = { ...group, name: "Grupo da próxima conta" };
    let groupReads = 0;

    fetchMock.mockImplementation((url: string) => {
      const path = new URL(String(url), "http://localhost").pathname;
      if (path === "/api/groups/current") {
        groupReads += 1;
        return groupReads === 1 ? late.promise : Promise.resolve(jsonResponse(groupFromNextSession));
      }
      if (path === "/api/auth/logout") return Promise.resolve(new Response(null, { status: 204 }));
      throw new Error(`fetch inesperado: ${path}`);
    });

    // A leitura começa antes do logout e só responde depois da limpeza do cache.
    const inFlight = api.currentGroup();
    await api.logout("u1");
    late.resolve(jsonResponse(group));
    expect(await inFlight).toEqual(group);
    await flush();

    // O dado antigo não pode voltar ao cache: a próxima leitura vai à rede.
    expect(await api.currentGroup()).toEqual(groupFromNextSession);
    expect(groupReads).toBe(2);
  });

  it("GET em voo invalidado por escrita não repovoa o cache ao resolver", async () => {
    const late = deferred<Response>();
    const writtenMatch: MatchDetail = { ...match, version: 2, myStatus: "Confirmed" };
    let upcomingReads = 0;

    fetchMock.mockImplementation((url: string) => {
      const path = new URL(String(url), "http://localhost").pathname;
      if (path === "/api/matches/upcoming") {
        upcomingReads += 1;
        return upcomingReads === 1 ? late.promise : Promise.resolve(jsonResponse(writtenMatch));
      }
      if (path === "/api/matches/m1/join") return Promise.resolve(jsonResponse(writtenMatch));
      throw new Error(`fetch inesperado: ${path}`);
    });

    // A leitura da Home começa antes da escrita e só responde depois da invalidação.
    const inFlight = api.upcomingMatch("g1");
    await api.joinMatch("m1");
    late.resolve(jsonResponse(match));
    expect(await inFlight).toEqual(match);
    await flush();

    // O estado anterior à escrita não pode voltar ao cache: a próxima leitura vai à rede.
    expect(await api.upcomingMatch("g1")).toEqual(writtenMatch);
    expect(upcomingReads).toBe(2);
  });

  it("getDraw com awaitRevalidation propaga o erro de rede quando o cache tem null (404)", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(api.getDraw("m1", { awaitRevalidation: true })).resolves.toBeNull();

    vi.useFakeTimers();
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const result = api.getDraw("m1", { awaitRevalidation: true }).then(
      () => null,
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(600);

    const error = await result;
    expect(error).toBeInstanceOf(TypeError);
    expect((error as Error).message).toBe("Failed to fetch");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("upcomingMatch com awaitRevalidation propaga o erro de rede na revalidação do cache", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(match));
    await expect(api.upcomingMatch("g1", { awaitRevalidation: true })).resolves.toEqual(match);

    vi.useFakeTimers();
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const result = api.upcomingMatch("g1", { awaitRevalidation: true }).then(
      () => null,
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(600);

    const error = await result;
    expect(error).toBeInstanceOf(TypeError);
    expect((error as Error).message).toBe("Failed to fetch");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("saída da lista invalida as multas do grupo", () => {
  /**
   * `RegistrationService.LeaveAsync` lança a multa na mesma transação, então a próxima
   * leitura de myPayments/matchFines precisa vir da API. `AdminRemoveAsync` NÃO lança
   * multa (ver apps/api/.../RegistrationService.cs): remoção pelo admin não entra aqui.
   */
  it("leaveMatch bem-sucedido invalida myPayments e matchFines do grupo da partida", async () => {
    const left: MatchDetail = { ...match, myStatus: "Withdrawn", leaveFineAmount: 15 };
    fetchMock
      .mockResolvedValueOnce(jsonResponse(payments)) // myPayments em cache
      .mockResolvedValueOnce(jsonResponse([])) // matchFines em cache
      .mockResolvedValueOnce(jsonResponse(left)) // POST /leave
      .mockResolvedValueOnce(jsonResponse(paymentsAfterLeave)) // myPayments após a escrita
      .mockResolvedValueOnce(jsonResponse([adminFineAfterLeave])); // matchFines após a escrita

    await api.myPayments("g1");
    await api.matchFines("g1", "m1");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await api.leaveMatch("m1");

    // Os dois dados cacheados do grupo da partida precisam buscar a resposta nova.
    expect(await api.myPayments("g1")).toEqual(paymentsAfterLeave);
    expect(await api.matchFines("g1", "m1")).toEqual([adminFineAfterLeave]);
    expect(networkCalls().slice(-3)).toEqual([
      { path: "/api/matches/m1/leave", method: "POST" },
      { path: "/api/groups/g1/my-payments", method: "GET" },
      { path: "/api/groups/g1/matches/m1/fines", method: "GET" },
    ]);
  });

  it("falha no leaveMatch não invalida myPayments nem matchFines", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(payments))
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse({ title: "Não foi possível sair da lista." }, 400))
      .mockResolvedValueOnce(jsonResponse(paymentsAfterLeave)) // só seria usado se invalidasse
      .mockResolvedValueOnce(jsonResponse([adminFineAfterLeave]));

    await api.myPayments("g1");
    await api.matchFines("g1", "m1");

    await expect(api.leaveMatch("m1")).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // As leituras continuam vindo do cache anterior: a escrita que falhou não invalida.
    expect(await api.myPayments("g1")).toEqual(payments);
    expect(await api.matchFines("g1", "m1")).toEqual([]);
    expect(networkCalls().filter((call) => call.method === "POST")).toEqual([
      { path: "/api/matches/m1/leave", method: "POST" },
    ]);
  });
});

describe("timeout, nova tentativa e aquecimento da API", () => {
  it("aborta a chamada após 15 s", async () => {
    vi.useFakeTimers();
    const request: { signal: AbortSignal | null } = { signal: null };
    fetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      request.signal = init?.signal ?? null;
      return new Promise<Response>((_resolve, reject) => {
        request.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
    });

    const call = api.joinMatch("m1").then(
      () => null,
      (error: unknown) => error,
    );

    await vi.advanceTimersByTimeAsync(14_999);
    expect(request.signal).not.toBeNull();
    expect(request.signal?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(request.signal?.aborted).toBe(true);
    expect(await call).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("GET repete 1 vez após erro de rede", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(jsonResponse(group));

    const call = api.currentGroup().then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    );
    await vi.advanceTimersByTimeAsync(1_000);

    expect(await call).toEqual({ ok: true, value: group });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([502, 503, 504])("GET repete 1 vez após %i", async (status) => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ title: "API acordando", status }, status))
      .mockResolvedValueOnce(jsonResponse(group));

    const call = api.currentGroup().then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    );
    await vi.advanceTimersByTimeAsync(1_000);

    expect(await call).toEqual({ ok: true, value: group });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("GET não repete mais de uma vez", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(jsonResponse({ title: "API indisponível", status: 503 }, 503));

    const call = api.currentGroup().then(
      () => null,
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(5_000);

    expect(await call).toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("GET com 500 não repete", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(jsonResponse({ title: "Erro interno", status: 500 }, 500));

    const call = api.currentGroup().then(
      () => null,
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(1_000);

    expect(await call).toMatchObject({ status: 500 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("escrita (POST) com 503 não repete", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(jsonResponse({ title: "API indisponível", status: 503 }, 503));

    const call = api.joinMatch("m1").then(
      () => null,
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(5_000);

    expect(await call).toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(networkCalls()).toEqual([{ path: "/api/matches/m1/join", method: "POST" }]);
  });
});

describe("bootstrap da Home: hidratação e SWR do cache por aba", () => {
  it("200 hidrata todos os painéis e a 1ª leitura de cada um não faz 2ª rodada de rede", async () => {
    const win = stubBootstrapWindow(Promise.resolve(jsonResponse(bootstrap)));
    expect(await mod.consumeHomeBootstrap()).toEqual({ kind: "ok", data: bootstrap });
    expect(win.__faHomeBootstrap).toBeUndefined();

    await expect(api.currentGroup()).resolves.toEqual(group);
    await expect(api.upcomingMatch("g1", { awaitRevalidation: true })).resolves.toEqual(match);
    await expect(api.myPayments("g1", { awaitRevalidation: true })).resolves.toEqual(payments);
    await expect(api.season("g1", bootstrapSeason.year, bootstrapSeason.month, false, { awaitRevalidation: true })).resolves.toEqual(bootstrapSeason);
    await expect(api.playerHistory("p1")).resolves.toEqual(bootstrapHistory);
    await expect(api.myNotifications("g1", { limit: 1 })).resolves.toEqual(bootstrapNotifications);

    expect(mod.peekCachedRead<Group | null>("/api/groups/current")).toEqual(group);
    expect(mod.peekCachedRead<MatchDetail | null>(mod.apiReadKeys.upcomingMatch("g1"))).toEqual(match);
    expect(mod.peekCachedRead<MyPayments | null>(mod.apiReadKeys.myPayments("g1"))).toEqual(payments);
    expect(mod.peekCachedRead<SeasonStats | null>(mod.apiReadKeys.season("g1", bootstrapSeason.year, bootstrapSeason.month, false))).toEqual(bootstrapSeason);
    expect(mod.peekCachedRead<PlayerHistory | null>(mod.apiReadKeys.playerHistory("p1"))).toEqual(bootstrapHistory);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("season do bootstrap fica só na chave year/month devolvida pelo servidor", async () => {
    const today = groupPeriod(new Date(), group.timeZoneId);
    const serverSeason: SeasonStats = { ...bootstrapSeason, year: today.year - 1, month: today.month };
    stubBootstrapWindow(Promise.resolve(jsonResponse({ ...bootstrap, season: serverSeason })));
    await mod.consumeHomeBootstrap();

    const serverKey = mod.apiReadKeys.season("g1", serverSeason.year, serverSeason.month, false);
    const homeKey = mod.apiReadKeys.season("g1", today.year, today.month, false);
    expect(mod.peekCachedRead<SeasonStats>(serverKey)).toEqual(serverSeason);
    expect(mod.peekCachedRead<SeasonStats>(homeKey)).toBeUndefined();

    const currentSeason: SeasonStats = { ...bootstrapSeason, year: today.year, month: today.month };
    fetchMock.mockResolvedValueOnce(jsonResponse(currentSeason));
    await expect(api.season("g1", today.year, today.month, false)).resolves.toEqual(currentSeason);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("após 60 s peek mantém o snapshot e cachedGet aguarda a revalidação entregando o dado fresco", async () => {
    vi.useFakeTimers();
    stubBootstrapWindow(Promise.resolve(jsonResponse(bootstrap)));
    await mod.consumeHomeBootstrap();

    const key = mod.apiReadKeys.upcomingMatch("g1");
    vi.advanceTimersByTime(60_001);
    expect(mod.peekCachedRead<MatchDetail>(key)).toEqual(match);

    const revalidation = deferred<Response>();
    fetchMock.mockReturnValueOnce(revalidation.promise);
    let settled = false;
    const pending = api.upcomingMatch("g1").then((value) => {
      settled = true;
      return value;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mod.peekCachedRead<MatchDetail>(key)).toEqual(match);

    const fresh: MatchDetail = { ...match, version: 2 };
    revalidation.resolve(jsonResponse(fresh));
    expect(await pending).toEqual(fresh);
    expect(mod.peekCachedRead<MatchDetail>(key)).toEqual(fresh);
  });

  it("após 60 s currentGroup aguarda a revalidação e entrega o grupo renomeado", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(jsonResponse(group));
    expect(await api.currentGroup()).toEqual(group);

    vi.advanceTimersByTime(60_001);
    expect(mod.peekCachedRead<Group>("/api/groups/current")).toEqual(group);
    const renamed: Group = { ...group, name: "Pelada renomeada" };
    const revalidation = deferred<Response>();
    fetchMock.mockReturnValueOnce(revalidation.promise);
    let settled = false;
    const pending = api.currentGroup().then((value) => {
      settled = true;
      return value;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mod.peekCachedRead<Group>("/api/groups/current")).toEqual(group);

    revalidation.resolve(jsonResponse(renamed));
    expect(await pending).toEqual(renamed);
    expect(mod.peekCachedRead<Group>("/api/groups/current")).toEqual(renamed);
  });

  it("após 60 s currentGroup aguarda a revalidação e reflete 404", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(jsonResponse(group));
    expect(await api.currentGroup()).toEqual(group);

    vi.advanceTimersByTime(60_001);
    fetchMock.mockResolvedValueOnce(jsonResponse({ title: "Sem grupo" }, 404));
    await expect(api.currentGroup()).resolves.toBeNull();
    expect(mod.peekCachedRead<Group | null>("/api/groups/current")).toBeNull();
  });

  it("bootstrap cai em unavailable quando o corpo de response.json trava além do prazo", async () => {
    vi.useFakeTimers();
    const stalledBody = {
      status: 200,
      ok: true,
      json: () => new Promise<HomeBootstrap>(() => undefined),
    } as unknown as Response;
    stubBootstrapWindow(Promise.resolve(stalledBody));
    let settled = false;
    const pending = mod.consumeHomeBootstrap().then((result) => {
      settled = true;
      return result;
    });

    await vi.advanceTimersByTimeAsync(14_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ kind: "unavailable" });
    expect(mod.peekCachedRead("/api/groups/current")).toBeUndefined();
  });

  it("handle do bootstrap que resolve após o timeout não hidrata o cache", async () => {
    vi.useFakeTimers();
    const lateHandle = deferred<Response>();
    stubBootstrapWindow(lateHandle.promise);
    const pending = mod.consumeHomeBootstrap();

    await vi.advanceTimersByTimeAsync(15_000);
    expect(await pending).toEqual({ kind: "unavailable" });

    lateHandle.resolve(jsonResponse({ ...bootstrap, group: { ...group, name: "Grupo atrasado" } }));
    await vi.advanceTimersByTimeAsync(0);
    expect(mod.peekCachedRead("/api/groups/current")).toBeUndefined();
    expect(mod.peekCachedRead(mod.apiReadKeys.upcomingMatch("g1"))).toBeUndefined();
    expect(mod.peekCachedRead(mod.apiReadKeys.season("g1", bootstrapSeason.year, bootstrapSeason.month, false))).toBeUndefined();
  });

  it("response.json que resolve após o timeout não sobrescreve o cache existente", async () => {
    vi.useFakeTimers();
    const existingGroup: Group = { ...group, name: "Grupo atual" };
    const existingMatch: MatchDetail = { ...match, version: 1 };
    fetchMock.mockResolvedValueOnce(jsonResponse(existingGroup));
    expect(await api.currentGroup()).toEqual(existingGroup);
    fetchMock.mockResolvedValueOnce(jsonResponse(existingMatch));
    expect(await api.upcomingMatch("g1")).toEqual(existingMatch);

    const body = deferred<HomeBootstrap>();
    const lateResponse = {
      status: 200,
      ok: true,
      json: () => body.promise,
    } as unknown as Response;
    stubBootstrapWindow(Promise.resolve(lateResponse));
    const pending = mod.consumeHomeBootstrap();

    await vi.advanceTimersByTimeAsync(15_000);
    expect(await pending).toEqual({ kind: "unavailable" });

    body.resolve({ ...bootstrap, group: { ...group, name: "Grupo atrasado" }, upcoming: { ...match, version: 99 } });
    await vi.advanceTimersByTimeAsync(0);
    expect(mod.peekCachedRead<Group>("/api/groups/current")).toEqual(existingGroup);
    expect(mod.peekCachedRead<MatchDetail>(mod.apiReadKeys.upcomingMatch("g1"))).toEqual(existingMatch);
    expect(mod.peekCachedRead<SeasonStats>(mod.apiReadKeys.season("g1", bootstrapSeason.year, bootstrapSeason.month, false))).toBeUndefined();
  });

  it("reaproveita a promessa do bootstrap em chamadas seguintes até discard", async () => {
    const response = deferred<Response>();
    stubBootstrapWindow(response.promise);
    const first = mod.consumeHomeBootstrap();
    expect(mod.hasHomeBootstrap()).toBe(true);
    const second = mod.consumeHomeBootstrap();
    expect(second).toBe(first);

    response.resolve(jsonResponse(bootstrap));
    expect(await second).toEqual({ kind: "ok", data: bootstrap });
    expect(mod.hasHomeBootstrap()).toBe(true);
    expect(mod.consumeHomeBootstrap()).toBe(first);

    mod.discardHomeBootstrap();
    expect(mod.hasHomeBootstrap()).toBe(false);
  });

  it("401 no bootstrap não hidrata nada no cache", async () => {
    stubBootstrapWindow(Promise.resolve(jsonResponse({ title: "Não autenticado" }, 401)));
    expect(await mod.consumeHomeBootstrap()).toEqual({ kind: "unauthorized" });
    expect(mod.peekCachedRead("/api/groups/current")).toBeUndefined();
    expect(mod.peekCachedRead(mod.apiReadKeys.upcomingMatch("g1"))).toBeUndefined();
    expect(mod.peekCachedRead(mod.apiReadKeys.notifications("g1", { limit: 1 }))).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("404 ou erro no bootstrap vira unavailable para o fallback", async () => {
    stubBootstrapWindow(Promise.resolve(jsonResponse({ title: "Não encontrado" }, 404)));
    expect(await mod.consumeHomeBootstrap()).toEqual({ kind: "unavailable" });
    expect(mod.peekCachedRead("/api/groups/current")).toBeUndefined();

    vi.resetModules();
    mod = await import("./api");
    api = mod.api;
    vi.stubGlobal("fetch", fetchMock);
    stubBootstrapWindow(Promise.reject(new TypeError("Failed to fetch")));
    expect(await mod.consumeHomeBootstrap()).toEqual({ kind: "unavailable" });
    expect(mod.peekCachedRead("/api/groups/current")).toBeUndefined();
  });

  it("logout limpa o cache e descarta o bootstrap em voo sem repovoar dados antigos", async () => {
    const win = { __faHomeBootstrap: undefined as unknown };
    vi.stubGlobal("window", win);
    const late = deferred<Response>();
    win.__faHomeBootstrap = late.promise;
    const pending = mod.consumeHomeBootstrap();

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await api.logout("u1");
    expect(win.__faHomeBootstrap).toBeUndefined();

    late.resolve(jsonResponse(bootstrap));
    expect(await pending).toEqual({ kind: "unavailable" });
    expect(mod.peekCachedRead("/api/groups/current")).toBeUndefined();
    expect(mod.peekCachedRead(mod.apiReadKeys.upcomingMatch("g1"))).toBeUndefined();
    expect(mod.peekCachedRead(mod.apiReadKeys.season("g1", bootstrapSeason.year, bootstrapSeason.month, false))).toBeUndefined();
    expect(mod.peekCachedRead(mod.apiReadKeys.notifications("g1", { limit: 1 }))).toBeUndefined();
  });
});

describe("pre-hidratação e fontes no layout", () => {
  const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");

  it("dispara o bootstrap da Home antes da hidratação guardando o handle global", () => {
    expect(layout).toContain("/api/home/bootstrap");
    expect(layout).toContain("NEXT_PUBLIC_API_URL");
    expect(layout).toContain("window.__faHomeBootstrap");
    expect(layout).toContain('credentials: "include"');
    expect(layout).toContain('cache: "no-store"');
    for (const path of ["/login", "/cadastro", "/configuracao-inicial"]) expect(layout).toContain(path);
  });

  it("marker e mono usam preload: false", () => {
    expect(layout).toMatch(/const marker = localFont\(\{[^}]*preload: false[^}]*\}\);/);
    expect(layout).toMatch(/const mono = localFont\(\{[^}]*preload: false[^}]*\}\);/);
  });
});
