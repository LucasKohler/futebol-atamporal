// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/fila", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/useSession", () => ({
  useSession: () => ({ user: { id: "u1", displayName: "Admin", memberships: [] }, group: { id: "g1", timeZoneId: "America/Sao_Paulo" }, loading: false, isAdmin: true }),
}));
vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/components/pwa/InstallAppBanner", () => ({ InstallAppBanner: () => null }));

const api = vi.hoisted(() => ({ upcomingMatch: vi.fn(), moveWaitlist: vi.fn(), readNotification: vi.fn() }));
const { ApiError } = vi.hoisted(() => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(msg: string, status: number) {
      super(msg);
      this.status = status;
    }
  },
}));
vi.mock("@/lib/api", () => ({ api, ApiError }));

import ReordenarFilaPage from "./page";
import { AppFrame } from "@/components/AppFrame";

/** A moldura é compartilhada (app/(app)/layout.tsx): o teste replica o layout em volta da página. */
const renderPage = () => render(<AppFrame><ReordenarFilaPage /></AppFrame>);

const p = (id: string, name: string, cls = "Casual", enteredAt?: string) => ({
  registrationId: `r${id}`,
  playerProfileId: id,
  displayName: name,
  status: "Waitlisted",
  priorityClass: cls,
  skillRating: null,
  enteredAt,
});
const detail = (wait: ReturnType<typeof p>[], version = 5, groupTimeZoneId?: string) => ({
  match: { id: "m1", title: "Pelada de quinta" },
  version,
  waitlist: wait,
  confirmed: [],
  groupTimeZoneId,
});

beforeEach(() => {
  api.upcomingMatch.mockResolvedValue(detail([p("b", "Bruno"), p("r", "Rafael", "Monthly"), p("t", "Thiago")]));
  api.moveWaitlist.mockReset();
  api.upcomingMatch.mockClear();
});
afterEach(cleanup);

describe("Reordenar fila", () => {
  it("lista com posição e vínculo; seta de subir desabilitada no 1º", async () => {
    renderPage();
    expect(await screen.findByText("Bruno")).toBeTruthy();
    expect(screen.getByText("Mensalista")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Reordenar fila" })).toBeTruthy();
    expect(screen.getByText("3 na fila")).toBeTruthy();
    expect(screen.getByText(/Use as setas para ajustar a prioridade de entrada/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Subir Bruno" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Descer Thiago" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("partida de sábado sem título usa o nome padrão pelo dia", async () => {
    const base = detail([p("b", "Bruno")]);
    api.upcomingMatch.mockResolvedValue({
      ...base,
      match: { ...base.match, title: null, startsAt: "2026-12-12T23:00:00Z" },
    });
    renderPage();
    expect(await screen.findByText("Pelada de sábado")).toBeTruthy();
  });

  it("mostra o horário de entrada no fuso do grupo", async () => {
    api.upcomingMatch.mockResolvedValue(
      detail([p("b", "Bruno", "Casual", "2026-12-04T15:08:00Z")], 5, "America/Sao_Paulo"),
    );
    renderPage();
    expect(await screen.findByText("Diarista · entrou às 12:08")).toBeTruthy();
  });

  it("sem enteredAt mostra só o vínculo", async () => {
    renderPage();
    await screen.findByText("Bruno");
    expect(screen.getAllByText("Diarista")).toHaveLength(2);
    expect(screen.queryByText(/entrou às/)).toBeNull();
  });

  it("salvar envia os movimentos com a versão esperada e mostra a nova ordem", async () => {
    api.moveWaitlist.mockResolvedValue(detail([p("t", "Thiago"), p("b", "Bruno"), p("r", "Rafael", "Monthly")], 6));
    renderPage();
    await screen.findByText("Thiago");
    fireEvent.click(screen.getByRole("button", { name: "Subir Thiago" }));
    fireEvent.click(screen.getByRole("button", { name: "Subir Thiago" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordem da fila" }));
    await waitFor(() =>
      expect(api.moveWaitlist).toHaveBeenCalledWith("m1", expect.objectContaining({ playerProfileId: "t", targetPosition: 1, expectedVersion: 5 })),
    );
  });

  it("falha na leitura inicial mostra aviso e Tentar de novo, sem lista vazia", async () => {
    let resolveRetry: (value: ReturnType<typeof detail>) => void = () => undefined;
    const pending = new Promise<ReturnType<typeof detail>>((resolve) => {
      resolveRetry = resolve;
    });
    api.upcomingMatch
      .mockRejectedValueOnce(new Error("A API demorou para responder. Tente de novo."))
      .mockReturnValueOnce(pending);
    renderPage();

    expect(await screen.findByText("A API demorou para responder. Tente de novo.")).toBeTruthy();
    expect(screen.queryByText("Nenhuma partida aberta")).toBeNull();
    expect(screen.queryByRole("button", { name: "Salvar ordem da fila" })).toBeNull();

    const retry = screen.getByRole("button", { name: "Tentar de novo" });
    fireEvent.click(retry);
    await waitFor(() => expect(retry.getAttribute("aria-busy")).toBe("true"));
    expect(api.moveWaitlist).not.toHaveBeenCalled();

    resolveRetry(detail([p("b", "Bruno")]));
    expect(await screen.findByText("Bruno")).toBeTruthy();
    expect(api.upcomingMatch).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    // A leitura inicial usa o cache imediato; o retry aguarda a resposta da rede.
    expect(api.upcomingMatch.mock.calls).toEqual([["g1"], ["g1", { awaitRevalidation: true }]]);
  });

  it("conflito de versão recarrega a fila e não aplica a ordem antiga", async () => {
    api.moveWaitlist.mockRejectedValue(new ApiError("conflito", 409));
    renderPage();
    await screen.findByText("Thiago");
    fireEvent.click(screen.getByRole("button", { name: "Subir Thiago" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordem da fila" }));
    expect(await screen.findByText(/A fila mudou enquanto você editava/)).toBeTruthy();
    expect(api.upcomingMatch).toHaveBeenCalledTimes(2);
    // A recarga após o erro de gravação aguarda a revalidação, sem o snapshot do TTL.
    expect(api.upcomingMatch.mock.calls).toEqual([["g1"], ["g1", { awaitRevalidation: true }]]);
  });

  it("conflito no 2º movimento avisa que a ordem foi salva só em parte e mostra o estado do servidor", async () => {
    // [b, r, t] -> [t, r, b]: move b para 3º e r para 2º. O 1º grava; o 2º conflita.
    const serverAfterFirst = detail([p("r", "Rafael", "Monthly"), p("t", "Thiago"), p("b", "Bruno")], 6);
    api.moveWaitlist
      .mockResolvedValueOnce(serverAfterFirst)
      .mockRejectedValueOnce(new ApiError("conflito", 409));
    renderPage();
    await screen.findByText("Bruno");
    api.upcomingMatch.mockResolvedValueOnce(serverAfterFirst);
    fireEvent.click(screen.getByRole("button", { name: "Subir Thiago" }));
    fireEvent.click(screen.getByRole("button", { name: "Subir Thiago" }));
    fireEvent.click(screen.getByRole("button", { name: "Descer Bruno" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordem da fila" }));

    expect(await screen.findByText(/A ordem foi salva só em parte/)).toBeTruthy();
    expect(screen.getByText(/A fila mudou enquanto você editava/)).toBeTruthy();
    expect(api.moveWaitlist).toHaveBeenCalledTimes(2);
    expect(api.moveWaitlist.mock.calls[1][1]).toEqual(expect.objectContaining({ expectedVersion: 6 }));
    expect(api.upcomingMatch).toHaveBeenCalledTimes(2);
    // A tela mostra a ordem real do servidor (1º movimento), não a ordem desejada.
    const names = screen.getAllByText(/^(Rafael|Thiago|Bruno)$/).map((el) => el.textContent);
    expect(names).toEqual(["Rafael", "Thiago", "Bruno"]);
    expect(api.upcomingMatch.mock.calls).toEqual([["g1"], ["g1", { awaitRevalidation: true }]]);
  });

  it("gravação falha e recarga falha: Tentar de novo limpa a falha de recarga e o erro de leitura, preservando o aviso de gravação", async () => {
    renderPage();
    await screen.findByText("Bruno");
    api.upcomingMatch.mockRejectedValueOnce(new Error("A API demorou para responder. Tente de novo."));
    api.upcomingMatch.mockResolvedValueOnce(detail([p("r", "Rafael", "Monthly"), p("b", "Bruno"), p("t", "Thiago")], 6));
    api.moveWaitlist.mockRejectedValue(new Error("Não foi possível salvar a ordem."));
    fireEvent.click(screen.getByRole("button", { name: "Subir Thiago" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordem da fila" }));

    expect(await screen.findByText(/Não foi possível recarregar/)).toBeTruthy();
    expect(screen.getByText("A API demorou para responder. Tente de novo.")).toBeTruthy();
    expect(api.moveWaitlist).toHaveBeenCalledTimes(1);
    expect(api.upcomingMatch).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => {
      const names = screen.getAllByText(/^(Rafael|Bruno|Thiago)$/).map((el) => el.textContent);
      expect(names).toEqual(["Rafael", "Bruno", "Thiago"]);
    });
    expect(screen.queryByText(/Não foi possível recarregar/)).toBeNull();
    expect(screen.queryByText("A API demorou para responder. Tente de novo.")).toBeNull();
    expect(screen.getByText(/Não foi possível salvar a ordem\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(api.moveWaitlist).toHaveBeenCalledTimes(1);
    expect(api.upcomingMatch).toHaveBeenCalledTimes(3);
    // Só a leitura inicial usa o cache; recarga pós-erro e retry aguardam a rede.
    expect(api.upcomingMatch.mock.calls).toEqual([["g1"], ["g1", { awaitRevalidation: true }], ["g1", { awaitRevalidation: true }]]);
  });

  it("gravação parcial e recarga falha: Tentar de novo limpa só a falha de recarga e preserva o aviso parcial", async () => {
    const serverAfterFirst = detail([p("r", "Rafael", "Monthly"), p("t", "Thiago"), p("b", "Bruno")], 6);
    const serverOnRetry = detail([p("t", "Thiago"), p("b", "Bruno"), p("r", "Rafael", "Monthly")], 7);
    renderPage();
    await screen.findByText("Bruno");
    api.upcomingMatch.mockRejectedValueOnce(new Error("A API demorou para responder. Tente de novo."));
    api.upcomingMatch.mockResolvedValueOnce(serverOnRetry);
    api.moveWaitlist
      .mockResolvedValueOnce(serverAfterFirst)
      .mockRejectedValueOnce(new Error("A API falhou no segundo movimento."));
    fireEvent.click(screen.getByRole("button", { name: "Subir Thiago" }));
    fireEvent.click(screen.getByRole("button", { name: "Subir Thiago" }));
    fireEvent.click(screen.getByRole("button", { name: "Descer Bruno" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordem da fila" }));

    expect(await screen.findByText(/Não foi possível recarregar/)).toBeTruthy();
    expect(screen.getByText(/A ordem foi salva só em parte: 1 de 2 movimentos foram aplicados\./)).toBeTruthy();
    expect(screen.getByText("A API demorou para responder. Tente de novo.")).toBeTruthy();
    expect(api.moveWaitlist).toHaveBeenCalledTimes(2);
    expect(api.upcomingMatch).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => {
      const names = screen.getAllByText(/^(Thiago|Bruno|Rafael)$/).map((el) => el.textContent);
      expect(names).toEqual(["Thiago", "Bruno", "Rafael"]);
    });
    expect(screen.queryByText(/Não foi possível recarregar/)).toBeNull();
    expect(screen.queryByText("A API demorou para responder. Tente de novo.")).toBeNull();
    expect(screen.getByText(/A ordem foi salva só em parte: 1 de 2 movimentos foram aplicados\./)).toBeTruthy();
    expect(screen.getByText(/A API falhou no segundo movimento\./)).toBeTruthy();
    expect(api.moveWaitlist).toHaveBeenCalledTimes(2);
    expect(api.upcomingMatch).toHaveBeenCalledTimes(3);
    expect(api.upcomingMatch.mock.calls).toEqual([["g1"], ["g1", { awaitRevalidation: true }], ["g1", { awaitRevalidation: true }]]);
  });
});
