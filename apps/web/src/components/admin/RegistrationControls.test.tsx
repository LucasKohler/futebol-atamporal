// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MatchDetail } from "@/lib/api";
import PartidaPage from "@/app/(app)/partida/page";
import { RegistrationControls } from "./RegistrationControls";

const h = vi.hoisted(() => ({
  session: { current: null as unknown },
  api: {
    upcomingMatch: vi.fn(),
    getMatch: vi.fn(),
    getDraw: vi.fn(),
    getLive: vi.fn(),
    listMatches: vi.fn(),
    joinMatch: vi.fn(),
    leaveMatch: vi.fn(),
    removeRegistration: vi.fn(),
    createMatch: vi.fn(),
    listPlayers: vi.fn(),
    adminEnroll: vi.fn(),
    adjustRegistrationStatus: vi.fn(),
    updateRegistrationWindows: vi.fn(),
    moveWaitlist: vi.fn(),
    waitlistAudit: vi.fn(),
    updateMatch: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/partida",
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div data-testid="app-shell">{children}</div>,
}));

vi.mock("@/lib/useSession", () => ({
  useSession: () => h.session.current,
  matchStatusLabel: (status: string) => {
    const map: Record<string, string> = {
      RegistrationOpen: "Inscrições abertas",
      RegistrationClosed: "Inscrições encerradas",
      Drawn: "Times sorteados",
      InProgress: "Em andamento",
      AwaitingClose: "Aguardando fechamento",
      Completed: "Concluída",
      Cancelled: "Cancelada",
    };
    return map[status] ?? status;
  },
}));

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  api: h.api,
}));

beforeEach(() => {
  window.history.replaceState({}, "", "/partida");
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const windows = {
  isConfigured: true,
  monthlyOpensAt: "2026-11-25T20:00:00Z",
  casualOpensAt: "2026-11-26T20:00:00Z",
  serverNowUtc: "2026-11-26T21:00:00Z",
  myEligibility: "Monthly" as const,
  isAdminEarlyBypass: false,
  canJoinNow: true,
  myOpensAt: null,
  reasonCode: null,
};

const detail: MatchDetail = {
  match: {
    id: "m1",
    groupId: "g1",
    title: "Pelada de quinta",
    startsAt: "2026-11-26T23:00:00Z",
    location: "Arena Pombal",
    playerLimit: 3,
    status: "RegistrationOpen",
    confirmedCount: 3,
    waitlistCount: 2,
    spotsRemaining: 0,
  },
  myStatus: "Confirmed",
  myWaitlistPosition: null,
  confirmed: [
    { registrationId: "r1", playerProfileId: "p1", displayName: "Lucas 7", status: "Confirmed", priorityClass: "Monthly", waitlistPosition: null, skillRating: 6 },
    { registrationId: "r2", playerProfileId: "p2", displayName: "Bruno G", status: "Confirmed", priorityClass: "Casual", waitlistPosition: null, skillRating: null },
    { registrationId: "r3", playerProfileId: "p3", displayName: "Muralha", status: "Confirmed", priorityClass: "Monthly", waitlistPosition: null, skillRating: 7 },
  ],
  waitlist: [
    { registrationId: "r4", playerProfileId: "p4", displayName: "Nando", status: "Waitlisted", priorityClass: "Casual", waitlistPosition: 1, skillRating: null },
    { registrationId: "r5", playerProfileId: "p5", displayName: "Otávio", status: "Waitlisted", priorityClass: "Casual", waitlistPosition: 2, skillRating: null },
  ],
  version: 7,
  groupTimeZoneId: "America/Sao_Paulo",
  registrationWindows: windows,
};

const user = {
  id: "u1",
  phone: "11988880000",
  registeredName: "Lucas Silva",
  nickname: "Lucas 7",
  displayName: "Lucas 7",
  playerProfileId: "p1",
  memberships: [{ groupId: "g1", groupName: "Pelada", groupSlug: "pelada", role: "Admin", status: "Active" }],
};

const group = { id: "g1", name: "Pelada", slug: "pelada", timeZoneId: "America/Sao_Paulo", role: "Admin" };

const eligible = {
  playerProfileId: "p9",
  registeredName: "Caio",
  nickname: null,
  displayName: "Caio",
  phone: "11999990000",
  isMonthlyMember: false,
  lineRating: 6,
  canPlayGoalkeeper: false,
  goalkeeperRating: null,
};

/** Admin que ainda não está na lista (a Home manda para cá quando a janela fecha). */
function outsideList(overrides: Partial<MatchDetail> = {}): MatchDetail {
  return {
    ...detail,
    myStatus: null,
    myWaitlistPosition: null,
    confirmed: [
      ...detail.confirmed.filter((player) => player.playerProfileId !== "p1"),
      { registrationId: "r6", playerProfileId: "p6", displayName: "Caio", status: "Confirmed", priorityClass: "Casual", waitlistPosition: null, skillRating: 6 },
    ],
    ...overrides,
  };
}

function setup(pageDetail: MatchDetail = detail) {
  h.session.current = { user, group, loading: false, error: null, isAdmin: true, refresh: vi.fn(), applyUser: vi.fn() };
  h.api.upcomingMatch.mockResolvedValue(pageDetail);
  h.api.getMatch.mockResolvedValue(pageDetail);
  h.api.getDraw.mockResolvedValue(null);
  h.api.getLive.mockResolvedValue(null);
  h.api.listMatches.mockResolvedValue([pageDetail.match]);
  h.api.listPlayers.mockResolvedValue([eligible]);
  h.api.joinMatch.mockResolvedValue(pageDetail);
  h.api.leaveMatch.mockResolvedValue({ ...pageDetail, myStatus: "Withdrawn" });
  h.api.adminEnroll.mockResolvedValue(pageDetail);
  h.api.adjustRegistrationStatus.mockResolvedValue(pageDetail);
  h.api.removeRegistration.mockResolvedValue(pageDetail);
  h.api.updateRegistrationWindows.mockResolvedValue(pageDetail);
  h.api.moveWaitlist.mockResolvedValue(pageDetail);
  h.api.waitlistAudit.mockResolvedValue([]);
  h.api.updateMatch.mockResolvedValue(pageDetail);
}

async function renderAdmin(pageDetail: MatchDetail = detail) {
  setup(pageDetail);
  render(<PartidaPage />);
  await screen.findByText("Pelada de quinta");
}

describe("Partida do admin", () => {
  it("mostra etapa, vagas, título, contadores, CTA de sorteio e atalhos", async () => {
    await renderAdmin();

    expect(screen.getByText("ETAPA 1 DE 4 · LISTA E FILA")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("GERENCIAR LISTA");
    expect(screen.getByText("LISTA").className).toContain("text-fg-brand");
    expect(screen.getByText("3/3 vagas")).toBeTruthy();
    expect(screen.getByText(/26 de nov\., 20:00 · Arena Pombal/)).toBeTruthy();

    const confirmedStat = screen.getByText("CONFIRMADOS").parentElement!;
    const freeStat = screen.getByText("LIVRES").parentElement!;
    const queueStat = screen.getByText("NA FILA").parentElement!;
    expect(confirmedStat.textContent).toContain("3");
    // LIVRES soma as vagas da linha (0) com as de goleiro (limite padrão 4, nenhum confirmado).
    expect(freeStat.textContent).toContain("4");
    expect(queueStat.textContent).toContain("2");

    expect(screen.getByRole("link", { name: "Sortear 3 cores" }).getAttribute("href")).toBe("/admin/sorteio");
    expect(screen.getByRole("link", { name: "Aberturas" }).getAttribute("href")).toBe("/admin/aberturas");
    expect(screen.getByRole("link", { name: "Reordenar fila" }).getAttribute("href")).toBe("/admin/fila");
    expect(screen.getByLabelText("Buscar na lista ou fila")).toBeTruthy();
  });

  it("segue o 04a: só a fila em dourado e atalhos compactos lado a lado", async () => {
    await renderAdmin();

    // 04a: CONFIRMADOS e LIVRES no texto primário; NA FILA no dourado do tema.
    expect(screen.getByText("CONFIRMADOS").parentElement!.querySelector(".text-fg")).toBeTruthy();
    expect(screen.getByText("LIVRES").parentElement!.querySelector(".text-fg")).toBeTruthy();
    expect(screen.getByText("NA FILA").parentElement!.querySelector(".text-fg")).toBeNull();

    const aberturas = screen.getByRole("link", { name: "Aberturas" });
    const pair = aberturas.parentElement!;
    expect(pair.className).toContain("grid-cols-2");
    for (const link of [aberturas, screen.getByRole("link", { name: "Reordenar fila" })]) {
      expect(link.className).toContain("whitespace-nowrap");
      expect(link.className).toContain("text-label");
      expect(link.querySelector("svg")?.getAttribute("width")).toBe("18");
    }
  });

  it("numera os confirmados com função e vínculo e a fila com posição ordinal", async () => {
    await renderAdmin();

    const confirmed = screen.getByRole("region", { name: "Confirmados (3)" });
    const rows = within(confirmed).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain("1.");
    expect(rows[0].textContent).toContain("Lucas 7");
    expect(rows[0].textContent).toContain("Linha 6 · Mensalista");
    expect(rows[1].textContent).toContain("2.");
    expect(rows[1].textContent).toContain("Bruno G");
    expect(rows[1].textContent).toContain("Diarista");
    expect(rows[2].textContent).toContain("3.");

    const waitlist = screen.getByRole("region", { name: "Fila de espera (2)" });
    const queueRows = within(waitlist).getAllByRole("listitem");
    expect(queueRows[0].textContent).toContain("1º");
    expect(queueRows[0].textContent).toContain("Nando");
    expect(queueRows[1].textContent).toContain("2º");
  });

  it("desabilita o sorteio e mostra o motivo quando falta gente", async () => {
    const few: MatchDetail = {
      ...detail,
      match: { ...detail.match, playerLimit: 14, confirmedCount: 2, spotsRemaining: 12 },
      confirmed: detail.confirmed.slice(0, 2),
    };
    await renderAdmin(few);

    const draw = screen.getByRole("button", { name: "Sortear 3 cores" });
    expect(draw).toHaveProperty("disabled", true);
    expect(screen.getByText(/Falta 1 confirmado para o sorteio/)).toBeTruthy();
  });

  it("move um confirmado para a fila pelo menu, com confirmação e versão esperada", async () => {
    await renderAdmin();

    fireEvent.click(screen.getByRole("button", { name: "Ações para Lucas 7" }));
    fireEvent.click(screen.getByRole("button", { name: "Mover para a fila" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Mover Lucas 7 para a fila?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mover para a fila" }));

    await waitFor(() => expect(h.api.adjustRegistrationStatus).toHaveBeenCalledTimes(1));
    expect(h.api.adjustRegistrationStatus).toHaveBeenCalledWith("m1", "p1", {
      reason: "Movido para a fila pelo admin na lista da partida.",
      expectedVersion: 7,
      targetStatus: "Waitlisted",
      promoteNext: true,
    });
  });

  it("remove um confirmado pelo menu depois da confirmação", async () => {
    await renderAdmin();

    fireEvent.click(screen.getByRole("button", { name: "Ações para Bruno G" }));
    fireEvent.click(screen.getByRole("button", { name: "Remover" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Remover Bruno G?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remover" }));

    await waitFor(() => expect(h.api.removeRegistration).toHaveBeenCalledWith("m1", "p2"));
  });
});

describe("Presença do admin", () => {
  it("admin fora da lista vê Entrar na lista como ação secundária", async () => {
    await renderAdmin(outsideList());

    expect(screen.getByRole("heading", { name: "Sua presença" })).toBeTruthy();
    expect(screen.getByText("Fora da lista")).toBeTruthy();
    const join = screen.getByRole("button", { name: "Entrar na lista" });
    expect(join.getAttribute("data-variant")).toBe("secondary");
    expect(screen.getByRole("link", { name: "Sortear 3 cores" }).className).toContain("bg-action");
  });

  it("admin com isAdminEarlyBypass abre o diálogo de motivo antes de entrar na fila", async () => {
    await renderAdmin(outsideList({
      registrationWindows: { ...windows, isAdminEarlyBypass: true, canJoinNow: true },
    }));

    fireEvent.click(screen.getByRole("button", { name: "Entrar antes na fila" }));
    expect(await screen.findByText("Entrar antes na fila de espera")).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Abertura antecipada do admin" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(h.api.joinMatch).toHaveBeenCalledWith("m1", "Abertura antecipada do admin"));
  });

  it("admin confirmado vê Sair da lista e o diálogo com a multa", async () => {
    await renderAdmin({ ...detail, leaveFineAmount: 15 });

    const leave = screen.getByRole("button", { name: "Sair da lista" });
    expect(leave.getAttribute("data-variant")).toBe("secondary");
    fireEvent.click(leave);

    const dialog = await screen.findByRole("alertdialog", { name: "Sair da lista?" });
    expect(within(dialog).getByText("Sair agora gera multa de R$ 15,00")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar saída" }));

    await waitFor(() => expect(h.api.leaveMatch).toHaveBeenCalledWith("m1"));
  });

  it("com o elenco fechado avisa e não oferece Sair da lista", async () => {
    await renderAdmin({ ...detail, match: { ...detail.match, status: "InProgress" } });

    expect(screen.getByText("Elenco fechado após o início. Não vai jogar? Avise o admin.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sair da lista" })).toBeNull();
  });
});

describe("Inscrever exceção", () => {
  it("pede quem será rebaixado quando a lista está cheia antes de enviar", async () => {
    setup();
    const onChanged = vi.fn();
    render(<RegistrationControls detail={detail} locked={false} onChanged={onChanged} enrollOnly />);

    fireEvent.click(screen.getByRole("button", { name: "+ Inscrever exceção" }));
    const dialog = await screen.findByRole("dialog", { name: "Inscrever outro membro por exceção" });
    expect(document.querySelector("dialog")).toBeNull();

    fireEvent.click(within(dialog).getByRole("combobox", { name: "Membro do grupo" }));
    fireEvent.click(screen.getByRole("option", { name: "Caio" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Colocação" }));
    fireEvent.click(screen.getByRole("option", { name: "Confirmado" }));

    fireEvent.click(screen.getByRole("combobox", { name: "Confirmado que irá para a fila" }));
    fireEvent.click(screen.getByRole("option", { name: "Lucas 7" }));
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Liberação pedida pelo grupo" } });
    expect(document.querySelector("select")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(h.api.adminEnroll).toHaveBeenCalledTimes(1));
    expect(h.api.adminEnroll).toHaveBeenCalledWith("m1", {
      reason: "Liberação pedida pelo grupo",
      expectedVersion: 7,
      playerProfileId: "p9",
      placement: "Confirmed",
      targetWaitlistPosition: undefined,
      demotePlayerProfileId: "p1",
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(detail));
  });

  it("abre direto na fila quando a URL tem ?inscrever=fila", async () => {
    window.history.replaceState({}, "", "/partida?inscrever=fila");
    setup();
    render(<PartidaPage />);
    await screen.findByText("Pelada de quinta");

    expect(await screen.findByText("Inscrever outro membro por exceção")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Colocação" }).textContent).toContain("Fila de espera");
    expect(screen.getByLabelText("Posição na fila (vazio: fim)")).toBeTruthy();
    expect(h.api.listPlayers).toHaveBeenCalledWith("g1");
    expect(document.querySelector("select")).toBeNull();
  });

  it("Escape fecha só o seletor aninhado e preserva o motivo do formulário aberto", async () => {
    setup();
    h.api.listPlayers.mockResolvedValue([
      { ...eligible, playerProfileId: "p10", displayName: "Goleiro Novo", canPlayGoalkeeper: true, goalkeeperRating: 7 },
    ]);
    render(<RegistrationControls detail={detail} locked={false} onChanged={vi.fn()} enrollOnly slot="Goalkeeper" />);

    fireEvent.click(screen.getByRole("button", { name: "Inscrever goleiro" }));
    const reasonDialog = await screen.findByRole("dialog", { name: "Inscrever goleiro por exceção" });
    const reason = within(reasonDialog).getByLabelText(/Motivo/) as HTMLTextAreaElement;
    fireEvent.change(reason, { target: { value: "Motivo preservado" } });

    fireEvent.click(within(reasonDialog).getByRole("combobox", { name: "Membro do grupo" }));
    expect(await screen.findByRole("dialog", { name: "Membro do grupo" })).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Membro do grupo" })).toBeNull());

    const stillOpen = screen.getByRole("dialog", { name: "Inscrever goleiro por exceção" });
    expect((within(stillOpen).getByLabelText(/Motivo/) as HTMLTextAreaElement).value).toBe("Motivo preservado");
  });
});

describe("Limites da partida e seletores customizados", () => {
  it("edita o limite de goleiros com padrão 4 e envia updateMatch", async () => {
    setup();
    const onChanged = vi.fn();
    const withLimit: MatchDetail = {
      ...detail,
      match: { ...detail.match, goalkeeperLimit: 3 },
    };
    const { container } = render(<RegistrationControls detail={withLimit} locked={false} onChanged={onChanged} />);

    const gkLimit = screen.getByLabelText("Limite de goleiros") as HTMLInputElement;
    expect(gkLimit.value).toBe("3");
    fireEvent.change(gkLimit, { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar limites" }));

    await waitFor(() => expect(h.api.updateMatch).toHaveBeenCalledTimes(1));
    expect(h.api.updateMatch).toHaveBeenCalledWith("m1", {
      title: "Pelada de quinta",
      startsAt: "2026-11-26T23:00:00Z",
      location: "Arena Pombal",
      playerLimit: 3,
      goalkeeperLimit: 2,
      notes: null,
    });
    expect(container.querySelector("select")).toBeNull();
  });

  it("usa 4 como limite padrão de goleiros quando a partida não informa o campo", () => {
    setup();
    render(<RegistrationControls detail={detail} locked={false} onChanged={vi.fn()} />);

    expect((screen.getByLabelText("Limite de goleiros") as HTMLInputElement).value).toBe("4");
  });

  it("orienta recarregar a página se o getMatch falhar depois de salvar os limites", async () => {
    setup();
    const onChanged = vi.fn();
    render(<RegistrationControls detail={{ ...detail, match: { ...detail.match, goalkeeperLimit: 3 } }} locked={false} onChanged={onChanged} />);
    h.api.getMatch.mockRejectedValueOnce(new Error("Falha ao recarregar"));

    fireEvent.click(screen.getByRole("button", { name: "Salvar limites" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Recarregue a página");
    expect(onChanged).not.toHaveBeenCalled();
    expect(h.api.updateMatch).toHaveBeenCalledTimes(1);
  });
});

describe("Validação de jogador selecionado", () => {
  it("não inscreve por exceção sem selecionar jogador", async () => {
    setup();
    const onChanged = vi.fn();
    render(<RegistrationControls detail={detail} locked={false} onChanged={onChanged} enrollOnly />);

    fireEvent.click(screen.getByRole("button", { name: "+ Inscrever exceção" }));
    const dialog = await screen.findByRole("dialog", { name: "Inscrever outro membro por exceção" });
    fireEvent.change(within(dialog).getByLabelText(/Motivo/), { target: { value: "Motivo válido para teste" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));

    expect((await within(dialog).findByRole("alert")).textContent).toContain("Selecione um jogador.");
    expect(h.api.adminEnroll).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("não altera a situação sem selecionar jogador", async () => {
    setup();
    const onChanged = vi.fn();
    render(<RegistrationControls detail={detail} locked={false} onChanged={onChanged} actions={["status"]} />);

    fireEvent.click(screen.getByRole("button", { name: "Mover entre lista e fila" }));
    const dialog = await screen.findByRole("dialog", { name: "Mover entre lista e fila" });
    fireEvent.change(within(dialog).getByLabelText(/Motivo/), { target: { value: "Motivo válido para teste" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));

    expect((await within(dialog).findByRole("alert")).textContent).toContain("Selecione um jogador.");
    expect(h.api.adjustRegistrationStatus).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("não reordena a fila sem selecionar jogador", async () => {
    setup();
    const onChanged = vi.fn();
    render(<RegistrationControls detail={detail} locked={false} onChanged={onChanged} actions={["move"]} />);

    fireEvent.click(screen.getByRole("button", { name: "Reordenar fila" }));
    const dialog = await screen.findByRole("dialog", { name: "Reordenar fila" });
    fireEvent.change(within(dialog).getByLabelText("Nova posição"), { target: { value: "1" } });
    fireEvent.change(within(dialog).getByLabelText(/Motivo/), { target: { value: "Motivo válido para teste" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));

    expect((await within(dialog).findByRole("alert")).textContent).toContain("Selecione um jogador.");
    expect(h.api.moveWaitlist).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });
});
