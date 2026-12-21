// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/aberturas", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const session = vi.hoisted(() => ({
  admin: {
    user: { id: "u1", displayName: "Admin", memberships: [] },
    group: { id: "g1", timeZoneId: "America/Sao_Paulo" },
    loading: false,
    isAdmin: true,
  },
  current: null as null | {
    user: { id: string; displayName: string; memberships: unknown[] };
    group: { id: string; timeZoneId: string };
    loading: boolean;
    isAdmin: boolean;
  },
}));
session.current = session.admin;

vi.mock("@/lib/useSession", () => ({ useSession: () => session.current }));
vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/components/pwa/InstallAppBanner", () => ({ InstallAppBanner: () => null }));

const api = vi.hoisted(() => ({
  registrationSchedule: vi.fn(),
  saveRegistrationSchedule: vi.fn(),
  upcomingMatch: vi.fn(),
  openNow: vi.fn(),
  readNotification: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api }));

import AberturasPage from "./page";
import { AppFrame } from "@/components/AppFrame";

/** A moldura é compartilhada (app/(app)/layout.tsx): o teste replica o layout em volta da página. */
const renderPage = () => render(<AppFrame><AberturasPage /></AppFrame>);

const schedule = {
  enabled: true,
  matchDay: 4,
  matchTime: "20:00",
  location: "Arena Pombal",
  title: "Pelada de quinta",
  playerLimit: 14,
  monthlyOpenDay: 2,
  monthlyOpenTime: "12:00",
  casualOpenDay: 3,
  casualOpenTime: "12:00",
  autoPromoteWaitlist: true,
  cancellationFineEnabled: true,
  cancellationFineDeadline: "17:00",
  cancellationFineAmount: 15,
  groupTimeZoneId: "America/Sao_Paulo",
  nextStartsAt: "2026-12-10T23:00:00Z",
  nextMonthlyOpensAt: "2026-12-08T15:00:00Z",
  nextCasualOpensAt: "2026-12-09T15:00:00Z",
};

beforeEach(() => {
  session.current = session.admin;
  api.registrationSchedule.mockReset();
  api.saveRegistrationSchedule.mockReset();
  api.registrationSchedule.mockResolvedValue(schedule);
  api.saveRegistrationSchedule.mockImplementation((_g: string, body: object) => Promise.resolve({ ...schedule, ...body }));
  api.upcomingMatch.mockResolvedValue({ match: { id: "m1" }, version: 3 });
  api.openNow.mockResolvedValue({ match: { id: "m1" }, version: 4 });
});
afterEach(cleanup);

describe("Aberturas da lista", () => {
  it("mostra a próxima abertura e um único primário fixo no rodapé", async () => {
    renderPage();
    expect(await screen.findByText("Terça, 08/12 · 12:00")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Aberturas da lista" })).toBeTruthy();
    expect(screen.getByText("Admin")).toBeTruthy();

    const primaries = screen.getAllByRole("button").filter((b) => b.getAttribute("data-variant") === "primary");
    expect(primaries.map((b) => b.textContent)).toEqual(["Salvar configuração"]);
    const footer = primaries[0].parentElement!;
    expect(footer.className).toContain("sticky");
    expect(footer.className).toContain("bottom-0");
    expect(footer.className).toContain("bg-page");
  });

  it("valor do limite aparece em Barlow dourado entre os botões − e +", async () => {
    renderPage();
    const counter = await screen.findByText("14", { selector: 'span[aria-live="polite"]' });
    expect(counter.className).toContain("font-display");
    expect(counter.className).toContain("text-fg-brand");
    expect(counter.previousElementSibling?.getAttribute("aria-label")).toBe("Diminuir vagas");
    expect(counter.nextElementSibling?.getAttribute("aria-label")).toBe("Aumentar vagas");
  });

  it("+ aumenta o limite com pulso e só persiste ao salvar", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Aumentar vagas" }));
    const counter = screen.getByText("15", { selector: 'span[aria-live="polite"]' });
    expect(counter.className).toContain("fa-pop-bump");
    expect(api.saveRegistrationSchedule).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
    await waitFor(() =>
      expect(api.saveRegistrationSchedule).toHaveBeenCalledWith(
        "g1",
        expect.objectContaining({ playerLimit: 15, cancellationFineAmount: 15 }),
      ),
    );
  });

  it("selo clicável alterna Abertura automática sem salvar", async () => {
    renderPage();
    const badge = await screen.findByRole("button", { name: "Abertura automática" });
    expect(badge.getAttribute("aria-pressed")).toBe("true");
    expect(badge.textContent).toBe("Ativa");
    fireEvent.click(badge);
    expect(badge.getAttribute("aria-pressed")).toBe("false");
    expect(badge.getAttribute("data-state")).toBe("off");
    expect(badge.className).toContain("bg-raised");
    expect(badge.className).toContain("text-fg-secondary");
    expect(badge.textContent).toBe("Inativa");
    expect(api.saveRegistrationSchedule).not.toHaveBeenCalled();
  });

  it("promoção automática é um selo clicável Ativo/Inativo", async () => {
    renderPage();
    const badge = await screen.findByRole("button", { name: "Promoção automática" });
    expect(badge.getAttribute("aria-pressed")).toBe("true");
    expect(badge.textContent).toBe("Ativo");
    fireEvent.click(badge);
    expect(badge.getAttribute("aria-pressed")).toBe("false");
    expect(badge.textContent).toBe("Inativo");
  });

  it("multa sem valor configurado fica vazia com placeholder e nunca mostra undefined", async () => {
    api.registrationSchedule.mockResolvedValue({ ...schedule, cancellationFineAmount: undefined as unknown as number });
    renderPage();
    const input = (await screen.findByLabelText("Multa (R$)")) as HTMLInputElement;
    expect(input.value).toBe("");
    expect(input.placeholder).toBe("0,00");
    expect(document.body.textContent).not.toContain("undefined");
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
    await waitFor(() =>
      expect(api.saveRegistrationSchedule).toHaveBeenCalledWith("g1", expect.objectContaining({ cancellationFineAmount: 0 })),
    );
  });

  it("multa salva de 1250,5 aparece como 1.250,50 e volta intacta ao salvar sem tocar no campo", async () => {
    api.registrationSchedule.mockResolvedValue({ ...schedule, cancellationFineAmount: 1250.5 });
    renderPage();
    const input = (await screen.findByLabelText("Multa (R$)")) as HTMLInputElement;
    expect(input.value).toBe("1.250,50");
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
    await waitFor(() =>
      expect(api.saveRegistrationSchedule).toHaveBeenCalledWith("g1", expect.objectContaining({ cancellationFineAmount: 1250.5 })),
    );
  });

  it.each(["1.250,50", "1250,50"])("digitar %s no campo de multa envia 1250.5", async (typed) => {
    renderPage();
    const input = (await screen.findByLabelText("Multa (R$)")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: typed } });
    expect(input.value).toBe(typed);
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
    await waitFor(() =>
      expect(api.saveRegistrationSchedule).toHaveBeenCalledWith("g1", expect.objectContaining({ cancellationFineAmount: 1250.5 })),
    );
  });

  it.each([
    ["15.50", 15.5],
    ["15.5", 15.5],
    ["1.250", 1250],
  ])("ponto como decimal ou milhar: %s envia %s", async (typed, expected) => {
    renderPage();
    const input = (await screen.findByLabelText("Multa (R$)")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: typed } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
    await waitFor(() =>
      expect(api.saveRegistrationSchedule).toHaveBeenCalledWith("g1", expect.objectContaining({ cancellationFineAmount: expected })),
    );
  });

  it.each(["1.25,50", "12.5,00", "1,2,3"])("milhar malformado %s não salva", async (typed) => {
    renderPage();
    const input = (await screen.findByLabelText("Multa (R$)")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: typed } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
    expect(await screen.findByText(/Informe um valor de multa válido/)).toBeTruthy();
    expect(api.saveRegistrationSchedule).not.toHaveBeenCalled();
  });

  it.each(["0.500", "0.150", "0.500,00"])("milhar com zero à esquerda %s não salva", async (typed) => {
    renderPage();
    const input = (await screen.findByLabelText("Multa (R$)")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: typed } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
    expect(await screen.findByText(/Informe um valor de multa válido/)).toBeTruthy();
    expect(api.saveRegistrationSchedule).not.toHaveBeenCalled();
  });

  it.each(["-15,00", "-5.50"])("multa negativa %s não salva nem chama a API", async (typed) => {
    renderPage();
    const input = (await screen.findByLabelText("Multa (R$)")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: typed } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
    expect(await screen.findByText(/Informe um valor de multa válido/)).toBeTruthy();
    expect(api.saveRegistrationSchedule).not.toHaveBeenCalled();
  });

  it("multa inválida marca o campo com aria-invalid e descreve o erro; digitar de novo limpa o erro", async () => {
    renderPage();
    const input = (await screen.findByLabelText("Multa (R$)")) as HTMLInputElement;
    expect(input.getAttribute("aria-invalid")).not.toBe("true");

    fireEvent.change(input, { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));

    await waitFor(() => expect(input.getAttribute("aria-invalid")).toBe("true"));
    const describedBy = input.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    const error = document.getElementById(describedBy!);
    expect(error).not.toBeNull();
    expect(error!.textContent).toMatch(/Informe um valor de multa válido/);

    fireEvent.change(input, { target: { value: "15,00" } });
    await waitFor(() => expect(input.getAttribute("aria-invalid")).not.toBe("true"));
    expect(screen.queryByText(/Informe um valor de multa válido/)).toBeNull();
  });

  it("multa inválida não salva e mostra erro de validação em vez de enviar zero", async () => {
    renderPage();
    const input = (await screen.findByLabelText("Multa (R$)")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
    await waitFor(() => expect(api.saveRegistrationSchedule).not.toHaveBeenCalled());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/multa/i);
    expect(alert.textContent).toMatch(/válid/i);
  });

  it("Nome personalizado: salva o título que a próxima partida herda", async () => {
    renderPage();
    const input = (await screen.findByLabelText("Nome da pelada")) as HTMLInputElement;
    expect(input.value).toBe("Pelada de quinta");
    expect(input.maxLength).toBe(120);
    fireEvent.change(input, { target: { value: "Pelada dos Amigos" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
    await waitFor(() =>
      expect(api.saveRegistrationSchedule).toHaveBeenCalledWith("g1", expect.objectContaining({ title: "Pelada dos Amigos" })),
    );
  });

  it("Espaços viram vazio: título só com espaços é salvo vazio", async () => {
    renderPage();
    const input = (await screen.findByLabelText("Nome da pelada")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar configuração" }));
    await waitFor(() => expect(api.saveRegistrationSchedule).toHaveBeenCalledWith("g1", expect.objectContaining({ title: "" })));
    await waitFor(() => expect(input.value).toBe(""));
  });

  it("Apoio mostra o dia configurado e acompanha a troca do dia", async () => {
    renderPage();
    await screen.findByLabelText("Nome da pelada");
    expect(screen.getByText("Se ficar vazio, usamos Pelada de quinta.")).toBeTruthy();

    fireEvent.click(screen.getByRole("combobox", { name: "Partida: dia da semana" }));
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Sábado" }));
    expect(screen.getByText("Se ficar vazio, usamos Pelada de sábado.")).toBeTruthy();
  });

  it("falha ao carregar mostra aviso e Tentar de novo recarrega só a leitura", async () => {
    let resolveRetry: (value: typeof schedule) => void = () => undefined;
    const pending = new Promise<typeof schedule>((resolve) => {
      resolveRetry = resolve;
    });
    api.registrationSchedule
      .mockRejectedValueOnce(new Error("A API demorou para responder. Tente de novo."))
      .mockReturnValueOnce(pending);
    renderPage();

    expect(await screen.findByText("A API demorou para responder. Tente de novo.")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Carregando a configuração" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Aberturas da lista" })).toBeTruthy();

    const retry = screen.getByRole("button", { name: "Tentar de novo" });
    fireEvent.click(retry);
    await waitFor(() => expect(retry.getAttribute("aria-busy")).toBe("true"));
    expect(api.saveRegistrationSchedule).not.toHaveBeenCalled();
    expect(api.openNow).not.toHaveBeenCalled();

    resolveRetry(schedule);
    expect(await screen.findByText("Terça, 08/12 · 12:00")).toBeTruthy();
    expect(api.registrationSchedule).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });

  it("jogador sem papel de admin vê a área restrita", async () => {
    session.current = { ...session.admin, isAdmin: false };
    renderPage();
    expect(await screen.findByRole("heading", { name: "Área restrita" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Salvar configuração" })).toBeNull();
  });

  it("Abrir agora pede confirmação e chama a API com a versão", async () => {
    renderPage();
    await screen.findByText("Terça, 08/12 · 12:00");
    await waitFor(() => expect((screen.getByRole("button", { name: "Abrir agora" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Abrir agora" }));
    const dialog = screen.getByRole("alertdialog", { name: "Abrir a lista agora?" });
    fireEvent.click(dialog.querySelector('[data-variant="primary"]')!);
    await waitFor(() => expect(api.openNow).toHaveBeenCalledWith("m1", expect.objectContaining({ expectedVersion: 3 })));
  });
});
