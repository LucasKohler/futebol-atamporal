// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/useSession", () => ({
  useSession: () => session.current,
  matchStatusLabel: (s: string) => s,
  registrationStatusLabel: (s: string) => s,
}));
vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/lib/install", () => ({
  hasInstallPrompt: () => true,
  onInstallPromptChange: () => () => undefined,
  promptInstall: async () => "accepted",
}));
vi.mock("@/lib/push", () => ({
  currentPlatform: () => ({ isIos: false, isAndroid: false, isIosSafari: false }),
  isStandaloneDisplay: () => false,
}));
/** Releitura que a Home registra para a abertura da janela e para a volta ao app. */
const windowRefresh = vi.hoisted(() => ({ current: null as null | ((matchId: string) => Promise<void>) }));
vi.mock("@/lib/useRegistrationWindowRefresh", () => ({
  useRegistrationWindowRefresh: (_detail: unknown, refresh: (matchId: string) => Promise<void>) => {
    windowRefresh.current = refresh;
  },
}));

const api = vi.hoisted(() => ({
  upcomingMatch: vi.fn(),
  myPayments: vi.fn(),
  season: vi.fn(),
  playerHistory: vi.fn(),
  getMatch: vi.fn(),
  joinMatch: vi.fn(),
  leaveMatch: vi.fn(),
  readNotification: vi.fn(),
}));

/** Cliente real (cache por aba) usado só no cenário de volta para a Home. */
const realApi = vi.hoisted(() => ({
  api: null as null | typeof import("@/lib/api").api,
  clearApiCache: null as null | (() => void),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  realApi.api = actual.api;
  realApi.clearApiCache = actual.clearApiCache;
  return { ...actual, api: { ...actual.api, ...api } };
});

import HomePage from "./page";

const detail = (o: Record<string, unknown> = {}) => ({
  match: { id: "m1", title: "Pelada de quinta", startsAt: "2026-12-10T23:00:00Z", location: "Arena Pombal", playerLimit: 18, status: "RegistrationOpen", confirmedCount: 18, waitlistCount: 2, spotsRemaining: 0 },
  myStatus: "Confirmed",
  myWaitlistPosition: null,
  confirmed: [],
  waitlist: [],
  version: 1,
  groupTimeZoneId: "America/Sao_Paulo",
  registrationWindows: { isConfigured: false, canJoinNow: true },
  leaveFineAmount: null,
  ...o,
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

function retryAction(): HTMLElement {
  return screen.getByRole("button", { name: "Tentar de novo" });
}

const memoryStorage = (): Storage => {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
};

beforeEach(() => {
  // Cada teste mede as chamadas do seu próprio render (inclusive contagens exatas),
  // sem herdar filas de respostas definidas por um teste anterior.
  vi.resetAllMocks();
  session.current = {
    user: { id: "u1", displayName: "Lucas 7", registeredName: "Lucas 7", nickname: null, playerProfileId: "me", memberships: [] },
    group: { id: "g1", name: "Pelada", timeZoneId: "America/Sao_Paulo" },
    loading: false,
    error: null,
    isAdmin: false,
    refresh: vi.fn(async () => undefined),
  };
  vi.stubGlobal("localStorage", memoryStorage());
  api.upcomingMatch.mockResolvedValue(detail());
  api.myPayments.mockResolvedValue({ matchDays: [] });
  api.season.mockResolvedValue({
    rounds: [{}, {}, {}, {}],
    monthScorers: [{ playerProfileId: "me", displayName: "Lucas 7", goals: 4, position: 8, isLeader: false }],
    players: [{ playerProfileId: "me", roundsPlayed: 3 }],
  });
  api.playerHistory.mockResolvedValue({ history: [] });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  realApi.clearApiCache?.();
});

describe("Home do jogador", () => {
  it("banner 'Instale o app' fica acima do hero com 16 px de respiro", async () => {
    render(<HomePage />);
    const banner = await screen.findByRole("region", { name: "Instale o app" });
    const hero = screen.getByLabelText("Seu resumo");
    // mb-4 = 16 px entre a borda inferior do banner e o card do jogador (protótipo B).
    expect(banner.className).toContain("mb-4");
    expect(banner.nextElementSibling?.contains(hero)).toBe(true);
  });

  it("Hero com nome, papel e estatísticas do mês", async () => {
    render(<HomePage />);
    expect(screen.getByRole("heading", { level: 1, name: "Lucas 7" })).toBeTruthy();
    expect(await screen.findByText("Jogador · Linha")).toBeTruthy();
    expect(await screen.findByText("#8")).toBeTruthy();
    expect(screen.getByText("3/4")).toBeTruthy();
  });

  it("partida de sábado sem título usa o nome padrão pelo dia", async () => {
    api.upcomingMatch.mockResolvedValue(
      detail({ match: { ...detail().match, title: null, startsAt: "2026-12-12T23:00:00Z" } }),
    );
    render(<HomePage />);
    expect(await screen.findByText("Pelada de sábado")).toBeTruthy();
  });

  it("inscrição aberta e confirmado: vagas e fila, papel, Ver lista e fila primário e Sair da lista", async () => {
    render(<HomePage />);
    expect(await screen.findByText("Inscrições abertas")).toBeTruthy();
    expect(screen.getByText("18/18 vagas")).toBeTruthy();
    expect(screen.getByText("2 na fila")).toBeTruthy();
    expect(screen.getByText("Você está Confirmado")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver lista e fila" }).className).toContain("bg-action");
    expect(screen.getByRole("button", { name: "Sair da lista" }).getAttribute("data-variant")).toBe("ghost");
    expect(screen.getByText("Diárias só são lançadas após o jogo.")).toBeTruthy();
  });

  it("Sair da lista abre confirmação sem multa dentro do prazo", async () => {
    render(<HomePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sair da lista" }));
    expect(screen.getByRole("alertdialog", { name: "Sair da lista?" })).toBeTruthy();
    expect(screen.getByText("Cancelamentos dentro do prazo não geram multa.")).toBeTruthy();
  });

  it("após o horário-limite o diálogo mostra a multa antes de confirmar", async () => {
    api.upcomingMatch.mockResolvedValue(detail({ leaveFineAmount: 15 }));
    api.leaveMatch.mockResolvedValue(detail({ myStatus: "Withdrawn" }));
    render(<HomePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sair da lista" }));
    expect(screen.getByText(/Sair agora gera multa de R\$\s15,00/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar saída" }));
    await waitFor(() => expect(api.leaveMatch).toHaveBeenCalledWith("m1"));
  });

  it("fora da lista com vaga: primário Confirmar presença", async () => {
    api.upcomingMatch.mockResolvedValue(detail({ myStatus: null, match: { ...detail().match, spotsRemaining: 3, confirmedCount: 15, waitlistCount: 0 } }));
    render(<HomePage />);
    expect((await screen.findByRole("button", { name: "Confirmar presença" })).getAttribute("data-variant")).toBe("primary");
  });

  it("dia de jogo: sem botão de pagar e aviso de que a diária abre após o fechamento", async () => {
    api.upcomingMatch.mockResolvedValue(detail({ match: { ...detail().match, status: "InProgress" } }));
    render(<HomePage />);
    expect(await screen.findByText("Dia de jogo · ao vivo")).toBeTruthy();
    expect(screen.getByText("18/18 vagas")).toBeTruthy();
    expect(screen.getByText("A diária desta rodada abre após o fechamento.")).toBeTruthy();
    expect(screen.queryByText(/Pagar R\$/)).toBeNull();
  });

  it("rodada fechada: diária pendente antes da próxima partida e atalho de histórico", async () => {
    api.upcomingMatch.mockResolvedValue(detail({ match: { ...detail().match, status: "Completed" }, myStatus: "Participated" }));
    api.myPayments.mockResolvedValue({
      matchDays: [
        { matchFeeId: "f2", matchId: "m1", matchTitle: "Pelada de quinta", startsAt: "2026-11-29T23:00:00Z", location: "Arena Pombal", amount: 25, status: "Pending", paymentSource: "None", paidAt: null, dueAt: "2026-12-05T03:00:00Z" },
      ],
    });
    render(<HomePage />);
    expect(await screen.findByText("Pelada encerrada")).toBeTruthy();
    expect(screen.getByText("Pendente")).toBeTruthy();
    expect(screen.getByText(/pague até 00:00 de 05\/12/)).toBeTruthy();
    expect(screen.getByText("Histórico de pagamentos")).toBeTruthy();
    expect(screen.getByText("Veja diárias pagas e comprovantes Pix.")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 })[0].textContent).toMatch(/Diária de/);
  });

  it("diária atrasada com nova lista: o pagamento é o único primário e a inscrição vira par secundário", async () => {
    api.upcomingMatch.mockResolvedValue(detail({ myStatus: null, match: { ...detail().match, spotsRemaining: 7, confirmedCount: 11, waitlistCount: 0 } }));
    api.myPayments.mockResolvedValue({
      matchDays: [
        { matchFeeId: "f1", matchId: "old", matchTitle: "Pelada de quinta", startsAt: "2026-11-29T23:00:00Z", location: "Arena Pombal", amount: 25, status: "Overdue", paymentSource: "None", paidAt: null, dueAt: "2026-11-30T03:00:00Z" },
      ],
    });
    render(<HomePage />);
    expect(await screen.findByText("Diária em atraso")).toBeTruthy();
    expect(screen.getByText("11/18 vagas")).toBeTruthy();
    expect(screen.getByText(/venceu às 00:00 de 30\/11/)).toBeTruthy();
    const pay = screen.getByRole("link", { name: /Pagar R\$\s25,00 com Pix/ });
    expect(pay.className).toContain("bg-action");
    expect(screen.getByRole("button", { name: "Confirmar vaga" }).getAttribute("data-variant")).toBe("secondary-compact");
    expect(screen.getByRole("link", { name: "Ver lista" })).toBeTruthy();
    expect(screen.queryByText("Pagamentos & Pix")).toBeNull();
  });

  it("sessão carregando: skeleton no formato da home, sem texto de carregamento", () => {
    session.current = { ...(session.current as object), loading: true };
    render(<HomePage />);

    expect(screen.getByRole("status", { name: "Carregando a home" }).getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText(/Carregando/)).toBeNull();
  });

  it("volta para a Home mostra os dados anteriores no primeiro render e recebe a revalidação atrasada", async () => {
    realApi.clearApiCache?.();
    const stale = detail({
      match: { ...detail().match, title: "Pelada de quinta", location: "Arena Pombal", confirmedCount: 18 },
    });
    const fresh = detail({
      match: { ...detail().match, title: "Pelada atualizada", location: "Arena Nova", confirmedCount: 12, spotsRemaining: 6 },
      myStatus: null,
    });
    const revalidation = deferred<Response>();
    let reads = 0;

    const fetchMock = vi.fn((url: string) => {
      const path = new URL(String(url), "http://localhost").pathname;
      if (path === "/api/matches/upcoming") {
        reads += 1;
        return reads === 1 ? Promise.resolve(jsonResponse(stale)) : revalidation.promise;
      }
      if (path === "/api/groups/g1/my-payments") return Promise.resolve(jsonResponse({ matchDays: [] }));
      if (path === "/api/groups/g1/season") return Promise.resolve(jsonResponse({ rounds: [], players: [], monthScorers: [] }));
      if (path === "/api/players/me/history") return Promise.resolve(jsonResponse({ history: [] }));
      throw new Error(`fetch inesperado: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    // Só este cenário usa o cliente real; os demais seguem com o cliente mockado.
    api.upcomingMatch.mockImplementation(realApi.api!.upcomingMatch);
    api.myPayments.mockImplementation(realApi.api!.myPayments);
    api.season.mockImplementation(realApi.api!.season);
    api.playerHistory.mockImplementation(realApi.api!.playerHistory);

    const firstVisit = render(<HomePage />);
    expect(await screen.findByText("Inscrições abertas")).toBeTruthy();
    expect(screen.getByText("Pelada de quinta")).toBeTruthy();
    firstVisit.unmount();

    // Home → Rankings → Home: o dado anterior pinta no primeiro frame, sem skeleton de ação.
    render(<HomePage />);
    expect(screen.getByText("Pelada de quinta")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Carregando a próxima ação" })).toBeNull();
    expect(screen.queryByText("Pelada atualizada")).toBeNull();
    await waitFor(() => expect(reads).toBe(2));

    // A revalidação em segundo plano atrasa: antes de resolver, a tela continua com o anterior.
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText("Pelada de quinta")).toBeTruthy();
    expect(screen.queryByText("Pelada atualizada")).toBeNull();

    await act(async () => {
      revalidation.resolve(jsonResponse(fresh));
    });

    // Quando a revalidação resolve, o payload novo aparece sem nova navegação.
    expect(await screen.findByText("Pelada atualizada")).toBeTruthy();
    expect(screen.getByText(/Arena Nova/)).toBeTruthy();
    expect(screen.queryByText("Pelada de quinta")).toBeNull();
  });

  it("timeout na próxima partida mostra Tentar de novo e repete só o GET, sem lista vazia", async () => {
    const timeout = new Error("A API demorou para responder. Tente de novo.");
    api.upcomingMatch.mockRejectedValueOnce(timeout).mockResolvedValueOnce(detail());

    const view = render(<HomePage />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("A API demorou para responder");
    // Timeout não é lista vazia: nada de "Nenhuma lista aberta ainda".
    expect(screen.queryByText(/Nenhuma lista aberta ainda/)).toBeNull();
    const hero = screen.getByLabelText("Seu resumo");
    const banner = screen.getByRole("region", { name: "Instale o app" });

    fireEvent.click(retryAction());

    expect(await screen.findByText("Inscrições abertas")).toBeTruthy();
    expect(api.upcomingMatch).toHaveBeenCalledTimes(2);
    // A tentativa é um novo GET sem recarregar/remontar a moldura nem repetir escrita.
    expect(screen.getByLabelText("Seu resumo")).toBe(hero);
    expect(screen.getByRole("region", { name: "Instale o app" })).toBe(banner);
    expect(api.joinMatch).not.toHaveBeenCalled();
    expect(api.leaveMatch).not.toHaveBeenCalled();
    expect(view.container).toBeTruthy();
  });

  it("erro na carga da sessão: Tentar de novo chama refresh e a UI se recupera", async () => {
    const recovered = {
      user: { id: "u1", displayName: "Lucas 7", registeredName: "Lucas 7", nickname: null, playerProfileId: "me", memberships: [] },
      group: { id: "g1", name: "Pelada", timeZoneId: "America/Sao_Paulo" },
      loading: false,
      error: null,
      isAdmin: false,
      refresh: vi.fn(async () => undefined),
    };
    const refresh = vi.fn(async () => {
      session.current = recovered;
    });
    session.current = { ...recovered, user: null, group: null, error: "Não foi possível carregar a sessão.", refresh };

    const view = render(<HomePage />);

    expect(screen.getByRole("alert").textContent).toContain("Não foi possível carregar a sessão");
    expect(screen.queryByText(/Nenhuma lista aberta ainda/)).toBeNull();
    fireEvent.click(retryAction());

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    view.rerender(<HomePage />);

    expect(await screen.findByText("Inscrições abertas")).toBeTruthy();
    expect(api.upcomingMatch).toHaveBeenCalled();
    expect(api.joinMatch).not.toHaveBeenCalled();
    expect(api.leaveMatch).not.toHaveBeenCalled();
  });

  it("função só pinta depois do histórico e nunca troca Linha por Goleiro", async () => {
    let resolveHistory!: (value: unknown) => void;
    api.playerHistory.mockReturnValue(new Promise((resolve) => { resolveHistory = resolve; }));
    render(<HomePage />);

    expect(await screen.findByText("Inscrições abertas")).toBeTruthy();
    expect(screen.queryByText("Jogador · Linha")).toBeNull();
    expect(document.querySelector(".fa-skeleton")).not.toBeNull();

    await act(async () => resolveHistory({ history: [{ status: "Participated", playedGoalkeeper: true }] }));

    expect(await screen.findByText("Jogador · Goleiro")).toBeTruthy();
    expect(screen.queryByText("Jogador · Linha")).toBeNull();
  });

  it("diária pendente que chega depois não pinta a etapa antes do skeleton", async () => {
    let resolvePayments!: (value: unknown) => void;
    api.myPayments.mockReturnValue(new Promise((resolve) => { resolvePayments = resolve; }));
    api.upcomingMatch.mockResolvedValue(
      detail({ myStatus: "Participated", match: { ...detail().match, status: "Completed" } }),
    );
    render(<HomePage />);

    expect(await screen.findByRole("status", { name: "Carregando a próxima ação" })).toBeTruthy();
    expect(screen.queryByText("Pelada encerrada")).toBeNull();
    expect(screen.queryByText("Inscrições encerradas")).toBeNull();
    const hero = screen.getByLabelText("Seu resumo");

    await act(async () => resolvePayments({
      matchDays: [
        { matchFeeId: "f2", matchId: "m1", matchTitle: "Pelada de quinta", startsAt: "2026-11-29T23:00:00Z", location: "Arena Pombal", amount: 25, status: "Pending", paymentSource: "None", paidAt: null, dueAt: "2026-12-05T03:00:00Z" },
      ],
    }));

    expect(await screen.findByText("Pelada encerrada")).toBeTruthy();
    expect(screen.getByText("Próxima partida")).toBeTruthy();
    // A diária entra acima da etapa e o hero continua o mesmo nó, sem deslocar.
    const headings = screen.getAllByRole("heading", { level: 3 });
    expect(headings[0].textContent).toMatch(/Diária de/);
    expect(headings[1].textContent).toBe("Pelada de quinta");
    expect(screen.getByLabelText("Seu resumo")).toBe(hero);
  });

  it("troca de jogador: histórico antigo não pinta a função do novo", async () => {
    let resolveOld!: (value: unknown) => void;
    api.playerHistory
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockImplementationOnce(() => Promise.resolve({ history: [{ status: "Participated", playedGoalkeeper: false }] }));
    const view = render(<HomePage />);
    expect(await screen.findByText("Inscrições abertas")).toBeTruthy();
    expect(screen.queryByText("Jogador · Linha")).toBeNull();

    const current = session.current as { user: Record<string, unknown> };
    session.current = { ...(session.current as object), user: { ...current.user, id: "u2", playerProfileId: "me2" } };
    view.rerender(<HomePage />);

    await act(async () => resolveOld({ history: [{ status: "Participated", playedGoalkeeper: true }] }));

    expect(await screen.findByText("Jogador · Linha")).toBeTruthy();
    expect(screen.queryByText("Jogador · Goleiro")).toBeNull();
  });

  it("volta ao app: quem foi promovido da fila vê Confirmado, e não a cópia guardada", async () => {
    const waitlisted = detail({ myStatus: "Waitlisted", myWaitlistPosition: 1 });
    api.upcomingMatch.mockResolvedValue(waitlisted);
    api.getMatch.mockImplementation(async (_id: string, options?: { awaitRevalidation?: boolean }) =>
      options?.awaitRevalidation ? detail({ version: 2 }) : waitlisted,
    );
    render(<HomePage />);
    expect(await screen.findByText(/Na fila · posição #1/)).toBeTruthy();

    await act(async () => windowRefresh.current?.("m1"));

    expect(screen.getByText("Você está Confirmado")).toBeTruthy();
    expect(screen.queryByText(/Na fila · posição #1/)).toBeNull();
  });

  it("troca de grupo: diária do grupo antigo não pinta a ação do novo", async () => {
    let resolveOld!: (value: unknown) => void;
    api.myPayments.mockImplementation((groupId: string) =>
      groupId === "g1"
        ? new Promise((resolve) => { resolveOld = resolve; })
        : Promise.resolve({ matchDays: [] }),
    );
    const view = render(<HomePage />);
    expect(await screen.findByRole("status", { name: "Carregando a próxima ação" })).toBeTruthy();
    const hero = screen.getByLabelText("Seu resumo");

    session.current = { ...(session.current as object), group: { id: "g2", name: "Pelada 2", timeZoneId: "America/Sao_Paulo" } };
    view.rerender(<HomePage />);
    expect(await screen.findByText("Inscrições abertas")).toBeTruthy();

    await act(async () => resolveOld({
      matchDays: [
        { matchFeeId: "f-old", matchId: "m-old", matchTitle: "Pelada antiga", startsAt: "2026-11-29T23:00:00Z", location: "Arena", amount: 25, status: "Pending", paymentSource: "None", paidAt: null, dueAt: "2026-12-05T03:00:00Z" },
      ],
    }));

    expect(screen.queryByText("Pelada encerrada")).toBeNull();
    expect(screen.getByLabelText("Seu resumo")).toBe(hero);
  });
});
