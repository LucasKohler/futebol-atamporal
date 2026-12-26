// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { LiveDay, LiveGame } from "@/lib/api";

const api = vi.hoisted(() => ({ addLiveGoal: vi.fn(), removeLiveGoal: vi.fn(), finishLiveGame: vi.fn(), updateLiveGame: vi.fn(), startLiveGame: vi.fn() }));
vi.mock("@/lib/api", () => ({ api }));

import { LiveTab, type Mutate } from "./LiveTab";

const teams = [
  { id: "V", name: "Verde", color: "Verde" },
  { id: "P", name: "Preto", color: "Preto" },
  { id: "L", name: "Laranja", color: "Laranja" },
];
const player = (id: string, name: string, teamId: string, gk = false) => ({
  playerProfileId: id,
  displayName: name,
  teamId,
  present: true,
  playedGoalkeeper: gk,
  goals: 0,
  ownGoals: 0,
  gamesWon: 0,
  gamesWonOnPenalties: 0,
  penaltySaves: 0,
  teamGoalsConceded: null,
  soleGoalkeeperForTeam: gk,
});
const game = (o: Partial<LiveGame> = {}): LiveGame => ({
  id: "g3",
  order: 3,
  status: "InProgress",
  homeTeamId: "V",
  awayTeamId: "P",
  homeScore: 2,
  awayScore: 1,
  decidedByPenalties: false,
  goals: [
    { id: "x1", playerProfileId: "joao", displayName: "João", ownGoal: false, teamCreditedId: "V" },
    { id: "x2", playerProfileId: "fabio", displayName: "Fábio", ownGoal: false, teamCreditedId: "P" },
    { id: "x3", playerProfileId: "joao", displayName: "João", ownGoal: false, teamCreditedId: "V" },
  ],
  penaltyWinnerTeamId: null,
  winnerTeamId: null,
  penaltySaves: [],
  ...o,
});
const day = (g: LiveGame = game()): LiveDay =>
  ({
    matchId: "m1",
    localDate: "2026-11-29",
    matchStatus: "InProgress",
    version: 7,
    teams,
    games: [g],
    standings: [],
    players: [player("muralha", "Muralha", "V", true), player("joao", "João", "V"), player("marcao", "Marcão", "P", true), player("fabio", "Fábio", "P")],
    suggestedNext: null,
  }) as unknown as LiveDay;

afterEach(cleanup);

function setup(mutate: Mutate, d = day()) {
  return render(
    <ToastProvider>
      <LiveTab day={d} busy={false} mutate={mutate} onGoToCheck={() => {}} />
    </ToastProvider>,
  );
}

describe("Súmula ao vivo (16b)", () => {
  it("placar em Barlow 47, último autor por cor e o nome sempre visível ao lado de Desfazer", () => {
    setup(vi.fn(() => Promise.resolve(true)));
    expect(screen.getByLabelText("Verde 2 gols").className).toContain("text-display-score");
    expect(screen.getByText("Último: João")).toBeTruthy();
    expect(screen.getByText("Último: Fábio")).toBeTruthy();
    const undo = screen.getByRole("button", { name: /Desfazer o último gol de João/ });
    expect(undo.textContent).toContain("Desfazer");
    expect(undo.parentElement?.textContent).toContain("Último: João");
  });

  it("título da partida, Desfazer em linha própria e Finalizar no fluxo normal, sem cobrir os cards", () => {
    setup(vi.fn(() => Promise.resolve(true)));
    expect(screen.getByRole("heading", { level: 1, name: /Partida #3 · ao vivo/i })).toBeTruthy();
    expect(document.querySelector("[data-sticky-save]")).toBeNull();
    const finish = screen.getByRole("button", { name: "Finalizar Partida #3 e preparar #4" });
    expect(finish.closest("[data-sticky-save]")).toBeNull();
    const wrapper = finish.parentElement!;
    expect(wrapper.className).not.toContain("sticky");
    expect(wrapper.className).not.toMatch(/\bbottom-/);
    expect(wrapper.className).toContain("pt-1");
  });

  it("SavesCounter usa só a bolinha da cor com texto sr-only e mantém o goleiro de apelido longo na mesma linha dos controles", () => {
    const d = {
      ...day(),
      players: [
        { ...player("labubonico", "LABUBÔNICO", "V", true), penaltySaves: 0 },
        { ...player("marcao", "Marcão", "P", true), penaltySaves: 0 },
      ],
    } as LiveDay;
    setup(vi.fn(() => Promise.resolve(true)), d);
    const section = screen.getByRole("heading", { name: "Goleiro defendeu pênalti?" }).closest("section")!;
    const rows = Array.from(section.querySelectorAll(":scope > div > div"));
    expect(rows).toHaveLength(2);
    const row = rows[0];
    expect(row.className).toContain("items-center");
    expect(row.className).not.toContain("flex-wrap");
    const left = row.firstElementChild as HTMLElement;
    expect(left.className).toContain("min-w-0");
    expect(left.className).toContain("flex-1");
    const name = left.children[0] as HTMLElement;
    expect(name.textContent).toBe("LABUBÔNICO");
    expect(name.className).toContain("min-w-0");
    expect(name.className).toContain("break-words");
    expect(left.querySelector(".rounded-badge")).toBeNull();
    expect(left.textContent).toBe("LABUBÔNICOVerde");
    const dot = left.querySelector('[aria-hidden="true"]') as HTMLElement;
    expect(dot.className).toContain("rounded-full");
    expect(dot.className).toContain("bg-team-green");
    const srOnly = left.querySelector(".sr-only") as HTMLElement;
    expect(srOnly.textContent).toBe("Verde");
    const right = row.lastElementChild as HTMLElement;
    expect(right.className).toContain("shrink-0");
    expect(right.querySelectorAll("button")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Tirar uma defesa de pênalti de LABUBÔNICO" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mais uma defesa de pênalti de LABUBÔNICO" })).toBeTruthy();
  });

  it("botões de gol têm alvo de 56 px e nome sem corte", () => {
    setup(vi.fn(() => Promise.resolve(true)));
    const b = screen.getByRole("button", { name: "Gol de João (Verde)" });
    expect(b.className).toContain("min-h-touch-game");
    expect(b.innerHTML).not.toContain("truncate");
  });

  it("tocar no jogador envia o gol na hora e pisca na cor do time", async () => {
    const mutate = vi.fn(() => Promise.resolve(true));
    setup(mutate);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Gol de João (Verde)" }));
    });
    expect(mutate).toHaveBeenCalledTimes(1);
    const b = screen.getByRole("button", { name: "Gol de João (Verde)" });
    expect(b.className).toContain("fa-team-flash");
    expect(b.getAttribute("style")).toContain("--team-flash: var(--team-green)");
  });

  it("falha ao salvar o gol mostra toast com Tentar de novo reaproveitando o mesmo gol", async () => {
    const mutate = vi.fn<Mutate>(() => Promise.resolve(false));
    setup(mutate);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Gol de João (Verde)" }));
    });
    expect(await screen.findByText("Gol de João não foi salvo.")).toBeTruthy();
    const firstCall = mutate.mock.calls[0][0];
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    });
    expect(mutate).toHaveBeenCalledTimes(2);
    // Mesmo goalId nas duas tentativas (idempotente no servidor).
    api.addLiveGoal.mockResolvedValue(day());
    await firstCall(7, day());
    await mutate.mock.calls[1][0](7, day());
    expect(api.addLiveGoal.mock.calls[0][2].goalId).toBe(api.addLiveGoal.mock.calls[1][2].goalId);
  });

  it("Desfazer remove o gol mais recente da partida, de qualquer time", async () => {
    api.removeLiveGoal.mockResolvedValue(day());
    const mutate = vi.fn<Mutate>(async (fn) => {
      await fn(7, day());
      return true;
    });
    setup(
      mutate,
      day(
        game({
          goals: [
            { id: "g-joao-1", playerProfileId: "joao", displayName: "João", ownGoal: false, teamCreditedId: "V" },
            { id: "g-joao-2", playerProfileId: "joao", displayName: "João", ownGoal: false, teamCreditedId: "V" },
            { id: "g-fabio-ultimo", playerProfileId: "fabio", displayName: "Fábio", ownGoal: false, teamCreditedId: "P" },
          ],
        }),
      ),
    );
    const undo = screen.getByRole("button", { name: "Desfazer o último gol de Fábio" });
    await act(async () => {
      fireEvent.click(undo);
    });
    expect(api.removeLiveGoal).toHaveBeenCalledWith("m1", "g3", "g-fabio-ultimo", 7);
  });

  it("desfazer avisa Gol desfeito", async () => {
    setup(vi.fn(() => Promise.resolve(true)));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Desfazer o último gol de João/ }));
    });
    expect(await screen.findByText("Gol desfeito")).toBeTruthy();
  });

  it("gol contra fica armado por cor e credita o adversário", async () => {
    api.addLiveGoal.mockResolvedValue(day());
    const mutate = vi.fn<Mutate>(async (fn) => {
      await fn(7, day());
      return true;
    });
    setup(mutate);
    fireEvent.click(screen.getByRole("button", { name: "+ Gol contra (Verde)" }));
    expect(screen.getByText(/o gol conta para Preto/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Gol contra de João (Verde)" }));
    });
    expect(api.addLiveGoal).toHaveBeenCalledWith("m1", "g3", expect.objectContaining({ playerProfileId: "joao", ownGoal: true }));
  });

  it("iniciar partida escolhe Cor 1 e Cor 2 em seletor em folha, sem select nativo", async () => {
    api.startLiveGame.mockClear();
    api.startLiveGame.mockResolvedValue(day());
    const mutate = vi.fn<Mutate>(async (fn) => {
      await fn(7, day());
      return true;
    });
    const startDay = { ...day(), games: [], suggestedNext: null } as LiveDay;
    const { container } = setup(mutate, startDay);

    expect(container.querySelector("select")).toBeNull();
    const home = screen.getByRole("combobox", { name: "Cor 1" });
    const away = screen.getByRole("combobox", { name: "Cor 2" });
    expect(home.textContent).toContain("Verde");
    expect(away.textContent).toContain("Preto");

    fireEvent.click(home);
    fireEvent.click(within(screen.getByRole("listbox", { name: "Cor 1" })).getByRole("option", { name: /Laranja/ }));
    expect(screen.getByRole("combobox", { name: "Cor 1" }).textContent).toContain("Laranja");
    expect(screen.getByText("Fica de fora: Verde")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Iniciar Partida #1" }));
    });
    await waitFor(() =>
      expect(api.startLiveGame).toHaveBeenCalledWith("m1", { homeTeamId: "L", awayTeamId: "P", expectedVersion: 7 }),
    );
  });

  it("empate mostra o painel de pênaltis com alvos de 56 px", () => {
    setup(vi.fn(() => Promise.resolve(true)), day(game({ homeScore: 1, awayScore: 1 })));
    expect(screen.getByText("Empate · disputa de pênaltis")).toBeTruthy();
    const radio = screen.getAllByRole("radio")[0].closest("label")!;
    expect(radio.className).toContain("min-h-touch-game");
  });
});

describe("rodízio de 4 goleiros", () => {
  const NONE = "00000000-0000-0000-0000-000000000000";
  const keeper = (id: string, name: string) => ({ ...player(id, name, NONE, true), rotatingGoalkeeper: true });
  const rotationDay = (o: Partial<LiveDay> = {}): LiveDay => ({
    ...day(),
    players: [player("joao", "João", "V"), player("fabio", "Fábio", "P"), keeper("k1", "Costela"), keeper("k2", "Wallace"), keeper("k3", "Labu"), keeper("k4", "Marcelo")],
    ...o,
  });
  const run = (d: LiveDay) =>
    vi.fn<Mutate>(async (fn) => {
      await fn(7, d);
      return true;
    });

  it("sugere a dupla da vez e deixa trocar antes de iniciar", async () => {
    api.startLiveGame.mockClear();
    const d = rotationDay({ games: [], suggestedNext: { homeTeamId: "V", awayTeamId: "P", homeGoalkeeperId: "k1", awayGoalkeeperId: "k2" } });
    setup(run(d), d);
    expect(screen.getByRole("combobox", { name: "Goleiro do Verde" }).textContent).toContain("Costela");
    // Escolher o goleiro do outro lado inverte os dois.
    fireEvent.click(screen.getByRole("combobox", { name: "Goleiro do Verde" }));
    fireEvent.click(within(screen.getByRole("listbox", { name: "Goleiro do Verde" })).getByRole("option", { name: /Wallace/ }));
    expect(screen.getByRole("combobox", { name: "Goleiro do Preto" }).textContent).toContain("Costela");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Iniciar Partida #1" }));
    });
    expect(api.startLiveGame).toHaveBeenCalledWith("m1", { homeTeamId: "V", awayTeamId: "P", homeGoalkeeperId: "k2", awayGoalkeeperId: "k1", expectedVersion: 7 });
  });

  it("com um goleiro ausente, qualquer um dos outros três pode ser escolhido em qualquer cor", async () => {
    api.startLiveGame.mockClear();
    const base = rotationDay();
    const d = rotationDay({
      games: [],
      players: base.players.map((p) => (p.playerProfileId === "k4" ? { ...p, present: false } : p)),
      suggestedNext: { homeTeamId: "V", awayTeamId: "P", homeGoalkeeperId: "k1", awayGoalkeeperId: "k2" },
    });
    setup(run(d), d);
    expect(screen.getByText(/são só a sugestão do rodízio/)).toBeTruthy();
    for (const name of ["Goleiro do Verde", "Goleiro do Preto"]) {
      fireEvent.click(screen.getByRole("combobox", { name }));
      const options = within(screen.getByRole("listbox", { name })).getAllByRole("option");
      expect(options.map((o) => o.textContent)).toEqual([expect.stringContaining("Costela"), expect.stringContaining("Wallace"), expect.stringContaining("Labu")]);
      if (name === "Goleiro do Preto") fireEvent.click(options[2]);
      else fireEvent.click(options[0]);
    }
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Iniciar Partida #1" }));
    });
    expect(api.startLiveGame).toHaveBeenCalledWith("m1", expect.objectContaining({ homeGoalkeeperId: "k1", awayGoalkeeperId: "k3" }));
  });

  it("na partida só aparecem os dois goleiros escolhidos, cada um na sua cor", async () => {
    api.updateLiveGame.mockClear();
    const d = rotationDay({ games: [game({ homeGoalkeeperId: "k3", awayGoalkeeperId: "k1" })] });
    setup(run(d), d);
    expect(screen.getByRole("button", { name: "Gol de Labu (Verde)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gol de Costela (Preto)" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Gol de Wallace/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Mais uma defesa de pênalti de Labu" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /defesa de pênalti de Marcelo/ })).toBeNull();

    fireEvent.click(screen.getByRole("combobox", { name: "Goleiro do Preto" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("listbox", { name: "Goleiro do Preto" })).getByRole("option", { name: /Marcelo/ }));
    });
    expect(api.updateLiveGame).toHaveBeenCalledWith("m1", "g3", expect.objectContaining({ homeGoalkeeperId: "k3", awayGoalkeeperId: "k4", status: "InProgress" }));
  });

  it("só um goleiro presente: mudar de lado manda null no lado vazio, não texto vazio", async () => {
    api.startLiveGame.mockClear();
    const d = rotationDay({ games: [], suggestedNext: { homeTeamId: "V", awayTeamId: "P", homeGoalkeeperId: "k1", awayGoalkeeperId: null } });
    setup(run(d), d);
    fireEvent.click(screen.getByRole("combobox", { name: "Goleiro do Preto" }));
    fireEvent.click(within(screen.getByRole("listbox", { name: "Goleiro do Preto" })).getByRole("option", { name: /Costela/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Iniciar Partida #1" }));
    });
    expect(api.startLiveGame).toHaveBeenCalledWith("m1", expect.objectContaining({ homeGoalkeeperId: null, awayGoalkeeperId: "k1" }));
  });

  it("trocar o goleiro que já defendeu pênalti tira só as defesas dele", async () => {
    api.updateLiveGame.mockClear();
    const penaltySaves = [
      { goalkeeperProfileId: "k3", displayName: "Labu", count: 1 },
      { goalkeeperProfileId: "k1", displayName: "Costela", count: 2 },
    ];
    const d = rotationDay({ games: [game({ homeGoalkeeperId: "k3", awayGoalkeeperId: "k1", penaltySaves })] });
    setup(run(d), d);
    fireEvent.click(screen.getByRole("combobox", { name: "Goleiro do Verde" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("listbox", { name: "Goleiro do Verde" })).getByRole("option", { name: /Wallace/ }));
    });
    expect(api.updateLiveGame).toHaveBeenCalledWith("m1", "g3", expect.objectContaining({ homeGoalkeeperId: "k2", penaltySaves: [{ goalkeeperProfileId: "k1", count: 2 }] }));
  });

  it("sem rodízio não há seletor de goleiro", () => {
    setup(vi.fn(() => Promise.resolve(true)));
    expect(screen.queryByRole("combobox", { name: /Goleiro do/ })).toBeNull();
  });
});
