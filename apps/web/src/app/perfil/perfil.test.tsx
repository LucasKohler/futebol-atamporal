// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallAppBanner } from "@/components/pwa/InstallAppBanner";
import { PushToggle } from "@/components/notifications/PushToggle";
import PerfilPage from "./page";

const h = vi.hoisted(() => ({
  router: { replace: vi.fn() },
  refresh: vi.fn(async () => undefined),
  api: {
    playerHistory: vi.fn(),
    season: vi.fn(),
    vapidPublicKey: vi.fn(),
    logout: vi.fn(),
  },
  session: { current: null as unknown },
  push: {
    subscription: null as { endpoint: string } | null,
    permission: "default" as NotificationPermission,
    standalone: false,
    platform: { isIos: false, isAndroid: false, isIosSafari: false },
    enableResult: { ok: true } as { ok: boolean; reason?: string; message?: string },
    disableResult: { status: "revoked" } as { status: string },
    logoutResult: { revocation: { status: "revoked" }, loggedOut: true } as unknown,
  },
  install: {
    hasPrompt: false,
    promptResult: "accepted" as "accepted" | "dismissed" | "unavailable",
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => h.router,
  usePathname: () => "/perfil",
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div data-testid="app-shell">{children}</div>,
}));

vi.mock("@/lib/useSession", () => ({
  useSession: () => h.session.current,
  registrationStatusLabel: (status: string | null | undefined) => {
    const map: Record<string, string> = { Participated: "Participou", Confirmed: "Confirmado", Absent: "Ausente" };
    return status ? (map[status] ?? status) : "Não inscrito";
  },
}));

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    code?: string;
    constructor(status: number, code?: string) {
      super(code ?? `HTTP ${status}`);
      this.status = status;
      this.code = code;
    }
  },
  api: h.api,
}));

vi.mock("@/lib/push", () => ({
  getSubscription: vi.fn(async () => h.push.subscription),
  isServerRevoked: vi.fn(async () => false),
  pushCapabilities: () => ({ hasNotification: true, hasServiceWorker: true, hasPushManager: true }),
  currentPermission: () => h.push.permission,
  currentPlatform: () => h.push.platform,
  isStandaloneDisplay: () => h.push.standalone,
  canCoordinatePush: () => true,
  enablePush: vi.fn(async () => {
    if (h.push.enableResult.ok) {
      h.push.subscription = { endpoint: "https://push.example/device" };
      h.push.permission = "granted";
    }
    return h.push.enableResult;
  }),
  disablePush: vi.fn(async () => h.push.disableResult),
  disablePushAndLogout: vi.fn(async (logout: () => Promise<void>) => {
    await logout();
    return h.push.logoutResult;
  }),
}));

vi.mock("@/lib/install", () => ({
  hasInstallPrompt: () => h.install.hasPrompt,
  onInstallPromptChange: () => () => undefined,
  promptInstall: async () => h.install.promptResult,
}));

const user = {
  id: "u1",
  phone: "11988880000",
  registeredName: "Lucas Silva",
  nickname: "Lucas 7",
  displayName: "Lucas 7",
  playerProfileId: "p1",
  memberships: [],
};

const group = {
  id: "g1",
  name: "Pelada",
  slug: "pelada",
  timeZoneId: "America/Sao_Paulo",
  role: "Player",
};

const historyFixture = {
  playerProfileId: "p1",
  displayName: "Lucas 7",
  skillRating: null,
  history: [
    {
      matchId: "m1",
      title: "Pelada de quinta",
      startsAt: "2026-11-29T15:00:00Z",
      location: "Arena",
      status: "Participated",
      rating: 7.5,
      playedGoalkeeper: false,
      penaltySaves: 0,
    },
    {
      matchId: "m2",
      title: "Pelada de quinta",
      startsAt: "2026-11-22T15:00:00Z",
      location: "Arena",
      status: "Participated",
      rating: 6,
      playedGoalkeeper: false,
      penaltySaves: 0,
    },
  ],
};

const seasonFixture = {
  year: 2026,
  month: 11,
  timeZoneId: "America/Sao_Paulo",
  monthScorers: [{ playerProfileId: "p1", displayName: "Lucas 7", goals: 3, position: 1, isLeader: true }],
  yearScorers: [{ playerProfileId: "p1", displayName: "Lucas 7", goals: 9, position: 1, isLeader: true }],
  colors: [],
  players: [
    {
      playerProfileId: "p1",
      displayName: "Lucas 7",
      roundsPlayed: 2,
      roundsWon: 1,
      gamesWon: 2,
      goals: 3,
      ownGoals: 0,
      bestPlayer: 1,
      bestGoalkeeper: 0,
      gamesWonOnPenalties: 2,
      penaltySaves: 4,
    },
  ],
  rounds: [],
};

function statText(label: string) {
  return screen.getByText(label).parentElement?.textContent ?? "";
}

async function renderPerfil() {
  render(<PerfilPage />);
  await screen.findByText("Gols e prêmios");
}

beforeEach(() => {
  h.push.subscription = null;
  h.push.permission = "default";
  h.push.standalone = false;
  h.push.platform = { isIos: false, isAndroid: false, isIosSafari: false };
  h.push.enableResult = { ok: true };
  h.push.disableResult = { status: "revoked" };
  h.push.logoutResult = { revocation: { status: "revoked" }, loggedOut: true };
  h.install.hasPrompt = false;
  h.install.promptResult = "accepted";
  h.session.current = {
    user,
    group,
    loading: false,
    error: null,
    isAdmin: false,
    refresh: h.refresh,
    applyUser: vi.fn(async () => undefined),
  };
  h.api.playerHistory.mockReset().mockResolvedValue(historyFixture);
  h.api.season.mockReset().mockResolvedValue(seasonFixture);
  h.api.vapidPublicKey.mockReset().mockResolvedValue({ publicKey: "test-key" });
  h.api.logout.mockReset().mockResolvedValue(undefined);
  h.refresh.mockReset().mockResolvedValue(undefined);
  h.router.replace.mockReset();
});

afterEach(cleanup);

describe("Perfil", () => {
  it("mostra identidade, atalho de pagamentos, app, avisos, estatísticas e histórico", async () => {
    await renderPerfil();

    const title = screen.getByRole("heading", { level: 1 });
    expect(title.textContent).toBe("Lucas 7");
    for (const cls of ["font-display", "text-display-screen", "italic", "uppercase"]) expect(title.className).toContain(cls);
    expect(screen.getByText("(11) 98888-0000")).toBeTruthy();
    const role = screen.getByText("Jogador · Linha");
    expect(role.className).toContain("border");
    expect(role.className).toContain("text-fg-brand");
    expect(role.querySelector("span")?.getAttribute("aria-hidden")).toBe("true");

    const payments = screen.getByRole("link", { name: /Pagamentos & Pix/ });
    expect(payments.getAttribute("href")).toBe("/pagamentos");
    expect(payments.textContent).toContain("Mensalidade e diárias da pelada. Pague com Pix pelo app.");

    expect(screen.getByText("App no celular")).toBeTruthy();
    expect(screen.getByText(/Chrome \(Android\)/)).toBeTruthy();
    expect(screen.getByText(/Safari \(iPhone\)/)).toBeTruthy();
    expect(await screen.findByText("Avisos no celular")).toBeTruthy();
    expect(screen.getByText("Desativado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ativar notificações" })).toBeTruthy();

    expect(statText("PARTIDAS")).toContain("2");
    expect(statText("ÚLTIMA NOTA")).toContain("7,5");

    expect(screen.getByText("Novembro de 2026 · fuso America/Sao_Paulo")).toBeTruthy();
    expect(statText("GOLS EM NOVEMBRO")).toContain("3");
    expect(statText("GOLS EM 2026")).toContain("9");
    expect(statText("MELHOR JOGADOR (MÊS)")).toContain("1");
    expect(statText("MELHOR GOLEIRO (MÊS)")).toContain("0");
    expect(statText("PÊNALTIS DEFENDIDOS")).toContain("4");
    expect(statText("VITÓRIAS PÊNALTIS")).toContain("2");

    expect(screen.getAllByText("Pelada de quinta")).toHaveLength(2);
    expect(screen.getAllByText(/29\/11\/2026 · Participou/).length).toBeGreaterThan(0);
  });

  it("mostra '—' quando a última pelada ainda não tem nota", async () => {
    h.api.playerHistory.mockResolvedValue({
      ...historyFixture,
      history: [{ ...historyFixture.history[0], rating: undefined }],
    });
    await renderPerfil();
    expect(statText("ÚLTIMA NOTA")).toContain("—");
  });

  it("troca o selo para Goleiro quando a última pelada foi no gol", async () => {
    h.api.playerHistory.mockResolvedValue({
      ...historyFixture,
      history: [{ ...historyFixture.history[0], playedGoalkeeper: true }],
    });
    render(<PerfilPage />);
    expect(await screen.findByText("Jogador · Goleiro")).toBeTruthy();
  });

  it("não mostra o card de instalação quando o app roda instalado", async () => {
    h.push.standalone = true;
    render(<PerfilPage />);
    expect(await screen.findByText("Avisos no celular")).toBeTruthy();
    expect(screen.queryByText("App no celular")).toBeNull();
  });

  it("sai da conta pelo botão secundário, limpa a sessão e abre o login", async () => {
    await renderPerfil();
    const logout = screen.getByRole("button", { name: "Sair da conta" });
    expect(logout.getAttribute("data-variant")).toBe("secondary");
    fireEvent.click(logout);
    await waitFor(() => expect(h.router.replace).toHaveBeenCalledWith("/login"));
    expect(h.api.logout).toHaveBeenCalledWith("u1");
    expect(h.refresh).toHaveBeenCalled();
  });
});

describe("InstallAppBanner", () => {
  it("no iPhone mostra os passos do Safari", async () => {
    h.push.platform = { isIos: true, isAndroid: false, isIosSafari: true };
    render(<InstallAppBanner variant="card" />);
    expect(await screen.findByText("App no celular")).toBeTruthy();
    expect(screen.getByText(/No iPhone, instale pelo Safari/)).toBeTruthy();
    expect(screen.getByText(/Adicionar à Tela de Início/)).toBeTruthy();
  });

  it("no Android orienta a usar o Chrome", async () => {
    h.push.platform = { isIos: false, isAndroid: true, isIosSafari: false };
    render(<InstallAppBanner variant="card" />);
    expect(await screen.findByText("App no celular")).toBeTruthy();
    expect(screen.getByText(/No Android, abra este endereço no Chrome/)).toBeTruthy();
  });

  it("some no modo standalone", async () => {
    h.push.standalone = true;
    render(<InstallAppBanner variant="card" />);
    await waitFor(() => expect(screen.queryByText("App no celular")).toBeNull());
  });
});

describe("PushToggle", () => {
  it("permissão negada continua Desativado e ensina a liberar nas configurações", async () => {
    h.push.permission = "denied";
    render(<PushToggle serverMode="Enabled" />);
    expect(await screen.findByText("Desativado")).toBeTruthy();
    expect(screen.getByText(/configurações do app ou do navegador/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ativar notificações" })).toBeNull();
  });

  it("já inscrito mostra Ativado", async () => {
    h.push.permission = "granted";
    h.push.subscription = { endpoint: "https://push.example/device" };
    render(<PushToggle serverMode="Enabled" />);
    expect(await screen.findByText("Ativado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desativar neste aparelho" })).toBeTruthy();
  });

  it("ativar a permissão envia a inscrição e passa para Ativado", async () => {
    render(<PushToggle serverMode="Enabled" />);
    fireEvent.click(await screen.findByRole("button", { name: "Ativar notificações" }));
    expect(await screen.findByText("Ativado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desativar neste aparelho" })).toBeTruthy();
  });
});
