// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveDay, RoundResult } from "@/lib/api";

vi.mock("@/lib/useSession", () => ({ useSession: () => ({ group: { id: "g1" } }) }));
vi.mock("@/components/live/DayBoard", () => ({ colorResolver: () => (id: string) => ({ V: "Verde", L: "Laranja" })[id] ?? id, standingColumns: () => [] }));
const api = vi.hoisted(() => ({ listPlayers: vi.fn(), paymentSettings: vi.fn(), updateLivePresence: vi.fn(), closeLiveDay: vi.fn() }));
vi.mock("@/lib/api", () => ({ api }));

import { CloseDayTab } from "./CloseDayTab";

const pl = (id: string, name: string, teamId: string, o: Record<string, unknown> = {}) => ({
  playerProfileId: id,
  displayName: name,
  teamId,
  present: true,
  playedGoalkeeper: false,
  goals: 0,
  ownGoals: 0,
  gamesWon: 0,
  gamesWonOnPenalties: 0,
  penaltySaves: 0,
  teamGoalsConceded: null,
  soleGoalkeeperForTeam: false,
  ...o,
});
const day = (status = "AwaitingClose") =>
  ({
    matchId: "m1",
    localDate: "2026-12-04",
    matchStatus: status,
    version: 9,
    teams: [],
    games: [{ id: "g1", status: "Finished" }],
    standings: [],
    players: [
      pl("gui", "Gui", "L", { goals: 2, gamesWon: 1 }),
      pl("fabio", "Fábio", "V", { goals: 1, gamesWon: 2, gamesWonOnPenalties: 2 }),
      pl("muralha", "Muralha", "V", { playedGoalkeeper: true }),
      pl("mensal", "Mensal", "L"),
      pl("faltou", "Faltou", "L", { present: false }),
    ],
    suggestedNext: null,
  }) as unknown as LiveDay;

beforeEach(() => {
  api.listPlayers.mockResolvedValue([{ playerProfileId: "mensal", isMonthlyMember: true }, { playerProfileId: "muralha", isMonthlyMember: true }]);
  api.paymentSettings.mockResolvedValue({ defaultMatchDayFee: 25 });
});
afterEach(cleanup);

function openSelect(name: string) {
  fireEvent.click(screen.getByRole("combobox", { name }));
  return screen.getByRole("listbox", { name });
}

function chooseMulti(optionName: RegExp) {
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: optionName }));
}

function confirmMulti(count: number) {
  fireEvent.click(screen.getByRole("button", { name: `Confirmar (${count})` }));
  expect(screen.queryByRole("listbox")).toBeNull();
}

describe("Fim e melhores (18b)", () => {
  it("resumo: só avulsos presentes recebem diária; mensalistas não pagam", async () => {
    render(<CloseDayTab day={day()} round={null} busy={false} mutate={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText(/2 diaristas presentes receberão diária de R\$\s25,00/)).toBeTruthy();
    expect(screen.getByText(/Mensalistas ativos não pagam diária/)).toBeTruthy();
    expect(screen.getByText("4 presentes · 1 no gol")).toBeTruthy();
  });

  it("prêmios começam em Sem prêmio e mostram resumo de gols e vitórias", async () => {
    render(<CloseDayTab day={day()} round={null} busy={false} mutate={vi.fn()} onClose={vi.fn()} />);
    const playersTrigger = screen.getByRole("combobox", { name: "Melhores da partida" });
    const keepersTrigger = screen.getByRole("combobox", { name: "Melhores goleiros" });
    expect(playersTrigger.getAttribute("data-state")).toBe("empty");
    expect(keepersTrigger.getAttribute("data-state")).toBe("empty");

    const listbox = openSelect("Melhores da partida");
    expect(within(listbox).getByRole("option", { name: "Sem prêmio" }).getAttribute("aria-selected")).toBe("true");
    const gui = within(listbox).getByRole("option", { name: /Gui/ });
    expect(within(gui).getByText("2 gols · 1 vitória")).toBeTruthy();
    expect(gui.querySelector("[data-team-dot]")).toBeTruthy();
    expect(within(gui).getByText("Laranja", { selector: ".sr-only" })).toBeTruthy();
    const fabio = within(listbox).getByRole("option", { name: /Fábio/ });
    expect(within(fabio).getByText(/2 vitórias \(2 pên\.\)/)).toBeTruthy();
  });

  it("seleciona vários melhores da partida e goleiros e envia arrays no fechamento", async () => {
    const onClose = vi.fn(() => Promise.resolve(true));
    const d = day();
    d.players = [
      ...d.players.map((p) => (p.playerProfileId === "muralha" ? { ...p, photoUrl: "/muralha.png" } : p)),
      pl("gato", "Gato", "V", { playedGoalkeeper: true }),
    ];
    render(<CloseDayTab day={d} round={null} busy={false} mutate={vi.fn()} onClose={onClose} />);
    await screen.findByText(/3 avulsos presentes/);

    openSelect("Melhores da partida");
    chooseMulti(/Gui/);
    chooseMulti(/Fábio/);
    confirmMulti(2);
    const playerTrigger = screen.getByRole("combobox", { name: "Melhores da partida" });
    expect(playerTrigger.querySelectorAll("[data-chip]")).toHaveLength(2);
    expect(within(playerTrigger).getByText("Gui")).toBeTruthy();
    expect(within(playerTrigger).getByText("Fábio")).toBeTruthy();
    expect(within(playerTrigger).getByRole("button", { name: "Remover Gui" })).toBeTruthy();

    openSelect("Melhores goleiros");
    const listbox = screen.getByRole("listbox", { name: "Melhores goleiros" });
    const muralha = within(listbox).getByRole("option", { name: /Muralha/ });
    expect(muralha.querySelector("img")?.getAttribute("src")).toBe("/muralha.png");
    expect(muralha.querySelector("[data-team-dot]")).toBeTruthy();
    const gato = within(listbox).getByRole("option", { name: /Gato/ });
    expect(within(gato).getByText("G")).toBeTruthy();
    chooseMulti(/Muralha/);
    chooseMulti(/Gato/);
    confirmMulti(2);
    const keeperTrigger = screen.getByRole("combobox", { name: "Melhores goleiros" });
    expect(keeperTrigger.querySelectorAll("[data-chip]")).toHaveLength(2);
    expect(within(keeperTrigger).getByText("Muralha")).toBeTruthy();
    expect(within(keeperTrigger).getByText("Gato")).toBeTruthy();
    expect(within(keeperTrigger).getByRole("button", { name: "Remover Gato" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Concluir dia e lançar diárias" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirmar e lançar diárias" }));
    });
    await waitFor(() =>
      expect(onClose).toHaveBeenCalledWith(
        expect.objectContaining({
          expectedLiveVersion: 9,
          bestPlayerProfileIds: ["gui", "fabio"],
          bestPlayerProfileId: "gui",
          bestGoalkeeperProfileIds: ["muralha", "gato"],
          bestGoalkeeperProfileId: "muralha",
        }),
      ),
    );
  });

  it("Melhores da partida limita a 3 selecionados e mostra a contagem no seletor", async () => {
    render(<CloseDayTab day={day()} round={null} busy={false} mutate={vi.fn()} onClose={vi.fn()} />);
    await screen.findByText(/2 avulsos presentes/);

    openSelect("Melhores da partida");
    const dialog = screen.getByRole("dialog", { name: "Melhores da partida" });
    expect(within(dialog).getByText("Escolha até 3")).toBeTruthy();
    expect(within(dialog).getByText("0/3")).toBeTruthy();
    chooseMulti(/Gui/);
    chooseMulti(/Fábio/);
    chooseMulti(/Muralha/);
    expect(within(dialog).getByText("3/3")).toBeTruthy();

    const mensal = within(screen.getByRole("listbox")).getByRole("option", { name: /Mensal/ });
    expect(mensal.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(mensal);
    expect(within(screen.getByRole("listbox")).getByRole("option", { name: /Mensal/ }).getAttribute("aria-selected")).toBe("false");
    expect(within(dialog).getByText("3/3")).toBeTruthy();

    confirmMulti(3);
    expect(screen.getByRole("combobox", { name: "Melhores da partida" }).querySelectorAll("[data-chip]")).toHaveLength(3);
  });

  it("Melhores goleiros limita a 2 selecionados e mostra a contagem no seletor", async () => {
    const d = day();
    d.players = [
      ...d.players.map((p) => (p.playerProfileId === "muralha" ? { ...p, playedGoalkeeper: true } : p)),
      pl("gato", "Gato", "V", { playedGoalkeeper: true }),
      pl("terceiro", "Terceiro Goleiro", "L", { playedGoalkeeper: true }),
    ];
    render(<CloseDayTab day={d} round={null} busy={false} mutate={vi.fn()} onClose={vi.fn()} />);
    await screen.findByText(/4 avulsos presentes/);

    openSelect("Melhores goleiros");
    const dialog = screen.getByRole("dialog", { name: "Melhores goleiros" });
    expect(within(dialog).getByText("Escolha até 2")).toBeTruthy();
    expect(within(dialog).getByText("0/2")).toBeTruthy();
    chooseMulti(/Muralha/);
    chooseMulti(/Gato/);
    expect(within(dialog).getByText("2/2")).toBeTruthy();

    const terceiro = within(screen.getByRole("listbox")).getByRole("option", { name: /Terceiro Goleiro/ });
    expect(terceiro.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(terceiro);
    expect(
      within(screen.getByRole("listbox")).getByRole("option", { name: /Terceiro Goleiro/ }).getAttribute("aria-selected"),
    ).toBe("false");
    expect(within(dialog).getByText("2/2")).toBeTruthy();

    confirmMulti(2);
    expect(screen.getByRole("combobox", { name: "Melhores goleiros" }).querySelectorAll("[data-chip]")).toHaveLength(2);
  });

  it("conclui com 0 prêmios enviando arrays vazios e legados nulos", async () => {
    const onClose = vi.fn(() => Promise.resolve(true));
    render(<CloseDayTab day={day()} round={null} busy={false} mutate={vi.fn()} onClose={onClose} />);
    await screen.findByText(/2 avulsos presentes/);

    fireEvent.click(screen.getByRole("button", { name: "Concluir dia e lançar diárias" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirmar e lançar diárias" }));
    });
    await waitFor(() =>
      expect(onClose).toHaveBeenCalledWith(
        expect.objectContaining({
          bestPlayerProfileIds: [],
          bestPlayerProfileId: null,
          bestGoalkeeperProfileIds: [],
          bestGoalkeeperProfileId: null,
        }),
      ),
    );
  });

  it("celebração exibe todos os premiados da rodada", () => {
    const round = {
      bestPlayerName: "Gui",
      bestPlayerNames: ["Gui", "Fábio"],
      bestGoalkeeperName: "Muralha",
      bestGoalkeeperNames: ["Muralha", "Gato"],
    } as unknown as RoundResult;
    render(<CloseDayTab day={day("Completed")} round={round} busy={false} mutate={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("Melhor Jogador: Gui, Fábio")).toBeTruthy();
    expect(screen.getByText("Melhor Goleiro: Muralha, Gato")).toBeTruthy();
  });

  it("celebração cai para os nomes legados quando a rodada não traz as listas", () => {
    const round = {
      bestPlayerName: "Gui",
      bestPlayerNames: [],
      bestGoalkeeperName: "Muralha",
      bestGoalkeeperNames: null,
    } as unknown as RoundResult;
    render(<CloseDayTab day={day("Completed")} round={round} busy={false} mutate={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("Melhor Jogador: Gui")).toBeTruthy();
    expect(screen.getByText("Melhor Goleiro: Muralha")).toBeTruthy();
  });

  it("concluir pede confirmação com quantidade e valor e celebra ao lançar", async () => {
    const onClose = vi.fn(() => Promise.resolve(true));
    render(<CloseDayTab day={day()} round={null} busy={false} mutate={vi.fn()} onClose={onClose} />);
    await screen.findByText(/2 diaristas presentes/);
    fireEvent.click(screen.getByRole("button", { name: "Concluir dia e lançar diárias" }));
    const dialog = screen.getByRole("alertdialog", { name: "Concluir a pelada?" });
    expect(dialog.textContent).toMatch(/As diárias de 2 diaristas \(R\$\s25,00\) serão lançadas agora/);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirmar e lançar diárias" }));
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledWith(expect.objectContaining({ expectedLiveVersion: 9 })));
    expect(await screen.findByText(/Rodada concluída · 2 diárias lançadas/)).toBeTruthy();
  });

  it("tirar Gol do único goleiro premiado limpa o prêmio e não bloqueia Concluir dia", async () => {
    const base = day();
    api.updateLivePresence.mockImplementationOnce(
      async (_matchId: string, body: { expectedVersion: number; presence: { playerProfileId: string; present: boolean; playedGoalkeeper: boolean }[] }) => ({
        ...base,
        version: body.expectedVersion + 1,
        players: base.players.map((p) => {
          const next = body.presence.find((x) => x.playerProfileId === p.playerProfileId);
          return next ? { ...p, present: next.present, playedGoalkeeper: next.playedGoalkeeper } : p;
        }),
      }),
    );
    const onClose = vi.fn(() => Promise.resolve(true));
    function Harness() {
      const [current, setCurrent] = useState(base);
      const mutate = async (fn: (version: number, d: LiveDay) => Promise<LiveDay>) => {
        setCurrent(await fn(current.version, current));
        return true;
      };
      return <CloseDayTab day={current} round={null} busy={false} mutate={mutate} onClose={onClose} />;
    }
    render(<Harness />);
    await screen.findByText(/2 avulsos presentes/);

    openSelect("Melhores goleiros");
    const listbox = screen.getByRole("listbox", { name: "Melhores goleiros" });
    const muralha = within(listbox).getByRole("option", { name: /Muralha/ });
    expect(within(muralha).getByText(/0 defesas pên\./)).toBeTruthy();
    chooseMulti(/Muralha/);
    confirmMulti(1);
    expect(within(screen.getByRole("combobox", { name: "Melhores goleiros" })).getByText("Muralha")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Muralha atuou no gol" }));
    await waitFor(() => {
      const trigger = screen.getByRole("combobox", { name: "Melhores goleiros" });
      expect(trigger.querySelectorAll("[data-chip]")).toHaveLength(0);
      expect(trigger.textContent).toContain("Selecione");
      expect(trigger.textContent).not.toContain("Muralha");
    });

    const conclude = screen.getByRole("button", { name: "Concluir dia e lançar diárias" });
    expect(conclude).toHaveProperty("disabled", false);
    fireEvent.click(conclude);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirmar e lançar diárias" }));
    });
    await waitFor(() =>
      expect(onClose).toHaveBeenCalledWith(
        expect.objectContaining({
          bestGoalkeeperProfileIds: [],
          bestGoalkeeperProfileId: null,
        }),
      ),
    );
    expect(await screen.findByText("Melhor Goleiro: sem prêmio")).toBeTruthy();
  });

  it("presença vira chip Veio/Gol com estado acessível", () => {
    const mutate = vi.fn();
    render(<CloseDayTab day={day()} round={null} busy={false} mutate={mutate} onClose={vi.fn()} />);
    const veio = screen.getByRole("button", { name: "Gui presente" });
    expect(veio.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(veio);
    expect(mutate).toHaveBeenCalled();
  });
});
