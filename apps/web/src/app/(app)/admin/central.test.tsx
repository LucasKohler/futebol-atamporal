// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminPixOverview, Draw, GroupPlayer, MatchDetail, Payment } from "@/lib/api";

const apiMock = vi.hoisted(() => ({
  upcomingMatch: vi.fn(),
  getDraw: vi.fn(),
  listPlayers: vi.fn(),
  listPayments: vi.fn(),
  pixOverview: vi.fn(),
  transitionMatch: vi.fn(),
  updateMatch: vi.fn(),
}));

const sessionMock = vi.hoisted(() => ({
  group: { id: "group-1", name: "Futebol Atemporal", slug: "futebol-atemporal", timeZoneId: "America/Sao_Paulo", role: "Admin" },
  user: null,
  loading: false,
  error: null,
  isAdmin: true,
  refresh: vi.fn(),
  applyUser: vi.fn(),
}));

const shellMock = vi.hoisted(() => ({ props: {} as Record<string, unknown> }));

vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/useSession", () => ({ useSession: () => sessionMock }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin",
}));
vi.mock("@/components/admin/AdminShell", () => ({
  AdminShell: ({ children, ...props }: { children: ReactNode } & Record<string, unknown>) => {
    shellMock.props = props;
    return <div>{children}</div>;
  },
}));

import AdminHubPage from "./page";

/** A está antes de B no documento (o que a leitura em sequência e o teste de ordem enxergam). */
const comesBefore = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

const match: MatchDetail = {
  match: {
    id: "match-1",
    groupId: "group-1",
    title: "Pelada de quinta",
    startsAt: "2026-12-03T23:00:00Z",
    location: "Arena Pombal",
    playerLimit: 18,
    status: "RegistrationOpen",
    notes: null,
    confirmedCount: 14,
    waitlistCount: 2,
    spotsRemaining: 4,
  },
  confirmed: [],
  waitlist: [],
};

const draw: Draw = {
  id: "draw-1",
  matchId: "match-1",
  seed: "seed",
  status: "Confirmed",
  teamCount: 3,
  algorithmVersion: "v1",
  isLegacy: false,
  createdAt: "2026-12-03T20:00:00Z",
  confirmedAt: "2026-12-03T20:10:00Z",
  strengthDelta: 0.1,
  lineAverageSpread: 0.2,
  lineSumSpread: 1,
  lineCountSpread: 0,
  totalCountSpread: 0,
  goalkeepersAssigned: 3,
  goalkeeperSpread: 0.2,
  warnings: [],
  blockers: [],
  rosterChanged: false,
  rosterChanges: [],
  canConfirm: true,
  isLocked: false,
  teams: [],
};

const players: GroupPlayer[] = Array.from({ length: 16 }, (_, i) => ({
  playerProfileId: `player-${i}`,
  registeredName: `Jogador ${i}`,
  nickname: null,
  displayName: `Jogador ${i}`,
  phone: `(11) 98888-${String(i).padStart(4, "0")}`,
  isMonthlyMember: i < 5,
  lineRating: 5,
  canPlayGoalkeeper: i < 3,
  goalkeeperRating: i < 3 ? 7 : null,
}));

const payments: Payment[] = Array.from({ length: 5 }, (_, i) => ({
  id: `payment-${i}`,
  monthlyMembershipId: `member-${i}`,
  playerName: `Jogador ${i}`,
  billingPeriodId: "period-1",
  periodLabel: "12/2026",
  amount: 150,
  status: "Pending",
}));

const pix: AdminPixOverview = {
  gateway: {
    mode: "Simulator",
    isConfigured: true,
    isSimulated: true,
    webhookSecretConfigured: true,
    defaultMonthlyFee: 150,
    defaultMatchDayFee: 25,
    pixExpirationMinutes: 30,
    webhookPath: "/api/pix/webhook",
  },
  kpis: {
    pendingCount: 0,
    approvedCount: 0,
    expiredCount: 0,
    cancelledCount: 0,
    activeCount: 0,
    paidByPixCount: 0,
    paidManualCount: 0,
    exemptCount: 0,
    receivedPix: 0,
    receivedManual: 0,
    pendingAmount: 0,
  },
  charges: [],
};

let writeText: ReturnType<typeof vi.fn>;

beforeEach(() => {
  apiMock.upcomingMatch.mockResolvedValue(match);
  apiMock.getDraw.mockResolvedValue(null);
  apiMock.listPlayers.mockResolvedValue(players);
  apiMock.listPayments.mockResolvedValue(payments);
  apiMock.pixOverview.mockResolvedValue(pix);
  writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.clearAllMocks();
});

async function renderLoaded() {
  render(<AdminHubPage />);
  await screen.findByRole("heading", { level: 1, name: "CENTRAL DO ADMIN" });
  await screen.findByRole("link", { name: /Sortear times/ });
}

describe("Central do admin", () => {
  it("mostra o título, a partida atual com status e as ações secundárias", async () => {
    await renderLoaded();

    expect(shellMock.props.hideNav).toBe(true);
    expect(screen.getByText("PAINEL DO ADMIN")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: /Pelada de quinta$/ })).toBeTruthy();
    expect(screen.getByText(/20:00 · Arena Pombal/)).toBeTruthy();
    expect(screen.getByText("Lista aberta")).toBeTruthy();
    const copy = screen.getByRole("button", { name: "Copiar resumo" });
    const edit = screen.getByRole("button", { name: "Editar partida" });
    expect(copy.getAttribute("data-variant")).toBe("secondary-compact");
    expect(edit.getAttribute("data-variant")).toBe("secondary-compact");
    expect(copy.parentElement).toBe(edit.parentElement);
  });

  it("partida de sábado sem título mostra Hoje: Pelada de sábado quando é hoje", async () => {
    // Sábado 12/12/2026, 12:00 em America/Sao_Paulo; a partida é às 20:00 do mesmo dia.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T15:00:00Z"));
    apiMock.upcomingMatch.mockResolvedValue({
      ...match,
      match: { ...match.match, title: null, startsAt: "2026-12-12T23:00:00Z" },
    });
    await renderLoaded();

    expect(screen.getByRole("heading", { level: 2, name: "Hoje: Pelada de sábado" })).toBeTruthy();
  });

  it("partida de sábado sem título mantém o nome com a data nos outros dias", async () => {
    // Sexta 11/12/2026, 12:00 em America/Sao_Paulo; a partida é no sábado seguinte.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T15:00:00Z"));
    apiMock.upcomingMatch.mockResolvedValue({
      ...match,
      match: { ...match.match, title: null, startsAt: "2026-12-12T23:00:00Z" },
    });
    await renderLoaded();

    expect(screen.getByRole("heading", { level: 2, name: "Pelada de sábado" })).toBeTruthy();
    expect(screen.getByText(/12 de dez\., 20:00 · Arena Pombal/)).toBeTruthy();
  });

  it("marca a lista como etapa atual e usa Sortear times como único primário", async () => {
    await renderLoaded();

    const stepper = screen.getByRole("navigation", { name: "Etapas da rodada semanal" });
    expect(within(stepper).getByText(/^Lista/).closest("li")?.getAttribute("aria-current")).toBe("step");

    const cta = screen.getByRole("link", { name: /Sortear times/ });
    expect(cta.className).toContain("bg-action");
    expect(cta.className).toContain("min-h-touch");
    expect(cta.getAttribute("href")).toBe("/admin/sorteio");
    expect(screen.queryByRole("link", { name: /Editar times/ })).toBeNull();
  });

  it("com a partida sorteada marca Jogo e usa Súmula ao vivo como primário com Editar times em destaque", async () => {
    apiMock.upcomingMatch.mockResolvedValue({ ...match, match: { ...match.match, status: "Drawn" } });
    apiMock.getDraw.mockResolvedValue(draw);
    render(<AdminHubPage />);
    await screen.findByRole("heading", { level: 1, name: "CENTRAL DO ADMIN" });

    const stepper = await screen.findByRole("navigation", { name: "Etapas da rodada semanal" });
    expect(within(stepper).getByText(/^Lista/).closest("li")?.textContent).toContain("concluída");
    expect(within(stepper).getByText(/^Jogo/).closest("li")?.getAttribute("aria-current")).toBe("step");

    const cta = within(stepper).getByRole("link", { name: /Súmula ao vivo/ });
    expect(cta.getAttribute("href")).toBe("/admin/registro");
    expect(cta.className).toContain("bg-action");
    expect(cta.className).toContain("min-h-touch");

    const editTeams = within(stepper).getByRole("link", { name: /Editar times/ });
    expect(editTeams.getAttribute("href")).toBe("/admin/sorteio");
    expect(editTeams.className).toContain("bg-selected");
    expect(editTeams.className).toContain("border-action");
    expect(editTeams.className).not.toContain("bg-action");
    expect(cta.parentElement).toBe(editTeams.parentElement);
    expect(within(stepper).queryByRole("link", { name: /Sortear times/ })).toBeNull();
    expect(screen.getByText("Times sorteados")).toBeTruthy();
  });

  it.each(["InProgress", "AwaitingClose"] as const)(
    "com a partida em %s o primário é Súmula ao vivo e Editar times fica em destaque",
    async (status) => {
      apiMock.upcomingMatch.mockResolvedValue({ ...match, match: { ...match.match, status } });
      apiMock.getDraw.mockResolvedValue(draw);
      render(<AdminHubPage />);
      await screen.findByRole("heading", { level: 1, name: "CENTRAL DO ADMIN" });

      const stepper = await screen.findByRole("navigation", { name: "Etapas da rodada semanal" });
      const cta = within(stepper).getByRole("link", { name: /Súmula ao vivo/ });
      expect(cta.getAttribute("href")).toBe("/admin/registro");
      expect(cta.className).toContain("bg-action");
      const editTeams = within(stepper).getByRole("link", { name: /Editar times/ });
      expect(editTeams.getAttribute("href")).toBe("/admin/sorteio");
      expect(editTeams.className).toContain("bg-selected");
      expect(editTeams.className).toContain("border-action");
      expect(within(stepper).queryByRole("link", { name: /Sortear times/ })).toBeNull();
    },
  );

  it("copia o resumo da lista no formato do WhatsApp", async () => {
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Copiar resumo" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));

    const text = writeText.mock.calls[0][0] as string;
    expect(text).toContain("Pelada de quinta");
    expect(text).toContain("Arena Pombal");
    expect(text).toContain("Vagas: 14/18");
    expect(await screen.findByText(/Resumo copiado/)).toBeTruthy();
  });

  it("mostra os quatro indicadores com os dados que a página carrega", async () => {
    await renderLoaded();

    const vagas = screen.getByText("Vagas").closest("div")!;
    expect(within(vagas).getByText("14/18")).toBeTruthy();
    expect(within(vagas).getByText("2 na fila")).toBeTruthy();

    const elenco = screen.getByText("Elenco ativo").closest("div")!;
    expect(within(elenco).getByText("16")).toBeTruthy();
    expect(within(elenco).getByText("3 goleiros · 5 mens.")).toBeTruthy();

    const mensalidades = screen.getByText("Mensalidades do mês").closest("div")!;
    expect(within(mensalidades).getByText("0/5")).toBeTruthy();
    expect(within(mensalidades).getByText("R$ 750,00 pendente")).toBeTruthy();

    const diaria = screen.getByText("Diária do diarista").closest("div")!;
    expect(within(diaria).getByText("R$ 25,00")).toBeTruthy();
    // O estado do simulador fica como apoio da diária, não como selo no topo.
    expect(within(diaria).getByText("Modo simulador")).toBeTruthy();
  });

  it("mostra — nos indicadores que não puderam ser carregados", async () => {
    apiMock.upcomingMatch.mockResolvedValue(null);
    apiMock.listPlayers.mockRejectedValue(new Error("sem elenco"));
    apiMock.listPayments.mockRejectedValue(new Error("sem mensalidades"));
    apiMock.pixOverview.mockRejectedValue(new Error("sem Pix"));
    render(<AdminHubPage />);
    await screen.findByRole("heading", { level: 1, name: "CENTRAL DO ADMIN" });

    await waitFor(() => expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(4));
    expect(screen.getByText("Elenco ativo").closest("div")!.textContent).toContain("—");
    expect(screen.getByText("Mensalidades do mês").closest("div")!.textContent).toContain("—");
    expect(screen.getByText("Diária do diarista").closest("div")!.textContent).toContain("—");
    expect(screen.queryByText("Modo simulador")).toBeNull();
  });

  it("ordena os blocos da Central: partida, RODADA SEMANAL, indicadores e demais grupos", async () => {
    await renderLoaded();

    expect(screen.queryByText("MÓDULOS DO GRUPO")).toBeNull();
    const partida = screen.getByRole("heading", { level: 2, name: /Pelada de quinta$/ }).closest("section")!;
    const rodada = screen.getByRole("heading", { level: 2, name: "RODADA SEMANAL" }).closest("section")!;
    const indicadores = screen.getByRole("region", { name: "Indicadores da rodada" });
    const pessoas = screen.getByRole("heading", { level: 2, name: "PESSOAS" }).closest("section")!;
    const financeiro = screen.getByRole("heading", { level: 2, name: "FINANCEIRO" }).closest("section")!;
    const grupo = screen.getByRole("heading", { level: 2, name: "GRUPO" }).closest("section")!;

    expect(comesBefore(partida, rodada)).toBe(true);
    expect(comesBefore(rodada, indicadores)).toBe(true);
    expect(comesBefore(indicadores, pessoas)).toBe(true);
    expect(comesBefore(pessoas, financeiro)).toBe(true);
    expect(comesBefore(financeiro, grupo)).toBe(true);

    // RODADA SEMANAL logo abaixo do card dá acesso imediato ao dia de jogo.
    expect(within(rodada).getByRole("link", { name: /Lista & Presença/ }).getAttribute("href")).toBe("/partida");
    expect(within(rodada).getByRole("link", { name: /Súmula do dia/ }).getAttribute("href")).toBe("/admin/registro");
  });

  it("Linhas agrupadas", async () => {
    await renderLoaded();
    expect(screen.queryByText("MÓDULOS DO GRUPO")).toBeNull();

    const titles = ["RODADA SEMANAL", "PESSOAS", "FINANCEIRO", "GRUPO"];
    const sections = titles.map((title) => screen.getByRole("heading", { level: 2, name: title }).closest("section")!);
    // Quatro grupos, na ordem do catálogo, cada um com seu título.
    expect(sections.map((section) => within(section).getByRole("heading", { level: 2 }).textContent)).toEqual(titles);
    for (let i = 0; i < sections.length - 1; i++) expect(comesBefore(sections[i], sections[i + 1])).toBe(true);

    // Módulos em linhas de largura total, sem chips de navegação entre módulos.
    expect(screen.queryByRole("navigation", { name: "Módulos do admin" })).toBeNull();
    const links: [string, string][] = [
      ["Lista & Presença", "/partida"],
      ["Sorteio 3 Cores", "/admin/sorteio"],
      ["Súmula do dia", "/admin/registro"],
      ["Aberturas da lista", "/admin/aberturas"],
      ["Reordenar fila", "/admin/fila"],
      ["Elenco & Notas", "/admin/elenco"],
      ["Mensalidades & Pix", "/admin/mensalistas"],
      ["Notificações", "/admin/notificacoes"],
    ];
    expect(sections.flatMap((section) => within(section).getAllByRole("link").map((link) => link.getAttribute("href")))).toEqual(
      links.map(([, href]) => href),
    );
    for (const [title, href] of links) {
      expect(screen.getByRole("link", { name: new RegExp(title) }).getAttribute("href")).toBe(href);
    }

    const descriptions: [string, string][] = [
      ["Lista & Presença", "Abrir, fechar, fila e ajustes"],
      ["Súmula do dia", "Placar ao vivo, pênaltis e fechamento"],
      ["Elenco & Notas", "Apelidos, notas de linha e gol"],
      ["Mensalidades & Pix", "Diárias, baixas, devoluções e vínculos"],
      ["Notificações", "Lembretes rápidos e comunicados"],
      ["Aberturas da lista", "Abertura automática, vagas e multa"],
      ["Reordenar fila", "Ordem da fila de espera e promoções"],
      ["Sorteio 3 Cores", "Times e cores equilibrados, trocas e escalação para o WhatsApp."],
    ];
    for (const [title, description] of descriptions) {
      const link = screen.getByRole("link", { name: new RegExp(title) });
      expect(within(link).getByText(description)).toBeTruthy();
      // Ícone do módulo e chevron.
      expect(link.querySelectorAll("svg").length).toBeGreaterThanOrEqual(2);
    }

    // Descrição de módulo da Central: Súmula do dia sem emoji.
    const sumula = screen.getByRole("link", { name: /Súmula do dia/ });
    expect(sumula.textContent).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
  });

  it("Pendências na linha", async () => {
    // O selo mede as cobranças Pix pendentes do contrato (kpis.pendingCount), não as mensalidades abertas.
    apiMock.pixOverview.mockResolvedValue({ ...pix, kpis: { ...pix.kpis, pendingCount: 1 } });
    apiMock.listPayments.mockResolvedValue(payments); // 5 mensalidades em aberto
    await renderLoaded();

    let financeiro = screen.getByRole("link", { name: /Mensalidades & Pix/ });
    expect(within(financeiro).getByText("1 pendente")).toBeTruthy();
    expect(within(financeiro).queryByText("1 pendentes")).toBeNull();

    // Plural: a mesma linha com 3 cobranças pendentes.
    cleanup();
    apiMock.pixOverview.mockResolvedValue({ ...pix, kpis: { ...pix.kpis, pendingCount: 3 } });
    await renderLoaded();

    financeiro = screen.getByRole("link", { name: /Mensalidades & Pix/ });
    expect(within(financeiro).getByText("3 pendentes")).toBeTruthy();
    expect(within(financeiro).queryByText("5 pendentes")).toBeNull();
    expect(within(screen.getByRole("link", { name: /Elenco & Notas/ })).queryByText(/pendentes/)).toBeNull();
  });

  it("sem Pix pendentes a linha do Financeiro não mostra selo", async () => {
    apiMock.pixOverview.mockResolvedValue({ ...pix, kpis: { ...pix.kpis, pendingCount: 0 } });
    apiMock.listPayments.mockResolvedValue(payments); // 5 mensalidades em aberto seguem nos indicadores
    await renderLoaded();

    const financeiro = screen.getByRole("link", { name: /Mensalidades & Pix/ });
    expect(within(financeiro).queryByText(/pendentes/)).toBeNull();
    expect(screen.getByText("R$ 750,00 pendente")).toBeTruthy();
  });

  it("Linha abre o módulo", async () => {
    await renderLoaded();

    expect(screen.getByRole("link", { name: /Elenco & Notas/ }).getAttribute("href")).toBe("/admin/elenco");
  });

  it("Editar partida abre os controles da partida em uma folha", async () => {
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Editar partida" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar partida" });
    expect(within(dialog).getByText("Controles da partida")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Fechar" })).toBeTruthy();
  });
});
