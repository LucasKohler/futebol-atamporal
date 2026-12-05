import { describe, expect, it } from "vitest";
import type { MatchDetail, SeasonStats } from "./api";
import { greeting, heroStats, isMatchDay, stageKey } from "./homeHero";
import { homePlan } from "./homeStage";

const TZ = "America/Sao_Paulo";
const at = (iso: string) => new Date(iso);

const season = {
  rounds: [{}, {}, {}, {}],
  monthScorers: [
    { playerProfileId: "x", displayName: "X", goals: 9, position: 1, isLeader: true },
    { playerProfileId: "me", displayName: "Lucas 7", goals: 4, position: 8, isLeader: false },
  ],
  players: [
    { playerProfileId: "me", roundsPlayed: 3, bestGoalkeeper: 0, penaltySaves: 0 },
    { playerProfileId: "gk", roundsPlayed: 3, bestGoalkeeper: 2, penaltySaves: 11 },
  ],
} as unknown as SeasonStats;

const detail = (startsAt: string, status = "RegistrationOpen") => ({ match: { startsAt, status } }) as unknown as MatchDetail;

describe("saudação do Hero", () => {
  it.each([
    ["2026-12-04T11:00:00Z", "BOM DIA,"], // 08:00 local
    ["2026-12-04T18:00:00Z", "BOA TARDE,"], // 15:00
    ["2026-12-05T01:00:00Z", "BOA NOITE,"], // 22:00
    ["2026-12-04T06:00:00Z", "BOA NOITE,"], // 03:00
  ])("%s → %s", (iso, text) => expect(greeting(at(iso), TZ, false)).toBe(text));

  it("no dia da partida vira DIA DE JOGO,", () => {
    expect(greeting(at("2026-12-04T11:00:00Z"), TZ, true)).toBe("DIA DE JOGO,");
  });

  it("dia da partida é calculado no fuso do grupo", () => {
    // Partida 20:00 local de 10/12 = 23:00Z; às 22:00Z de 10/12 (19:00 local) é dia de jogo.
    expect(isMatchDay(detail("2026-12-10T23:00:00Z"), at("2026-12-10T22:00:00Z"), TZ)).toBe(true);
    // 01:00Z de 11/12 ainda é 10/12 às 22:00 em São Paulo.
    expect(isMatchDay(detail("2026-12-10T23:00:00Z"), at("2026-12-11T01:00:00Z"), TZ)).toBe(true);
    expect(isMatchDay(detail("2026-12-10T23:00:00Z"), at("2026-12-09T22:00:00Z"), TZ)).toBe(false);
    expect(isMatchDay(detail("2026-12-10T23:00:00Z", "Completed"), at("2026-12-10T22:00:00Z"), TZ)).toBe(false);
    expect(isMatchDay(null, at("2026-12-10T22:00:00Z"), TZ)).toBe(false);
  });
});

describe("estatísticas do Hero", () => {
  it("jogador de linha: gols no mês, presenças e posição na artilharia", () => {
    expect(heroStats(season, "me", false)).toEqual([
      { value: "4", label: "GOLS NO MÊS" },
      { value: "3/4", label: "PRESENÇAS" },
      { value: "#8", label: "ARTILHARIA" },
    ]);
  });

  it("goleiro: defesas, presenças e prêmios de melhor goleiro", () => {
    expect(heroStats(season, "gk", true)).toEqual([
      { value: "11", label: "DEFESAS" },
      { value: "3/4", label: "PRESENÇAS" },
      { value: "2×", label: "MELHOR GOL." },
    ]);
  });

  it("sem dados no mês não quebra", () => {
    expect(heroStats(null, "me", false)).toEqual([
      { value: "0", label: "GOLS NO MÊS" },
      { value: "0/0", label: "PRESENÇAS" },
      { value: "—", label: "ARTILHARIA" },
    ]);
  });
});

describe("chave da etapa (o Hero anima de novo só quando muda)", () => {
  const fee = (status: string) => ({ status, startsAt: "2026-11-29T23:00:00Z", dueAt: "2026-11-30T02:59:59Z", matchFeeId: "f", matchId: "m", amount: 25 });
  it("prioridade: atrasada > dia de jogo > inscrição > encerrada", () => {
    expect(stageKey(homePlan(detail("2026-12-10T23:00:00Z", "InProgress"), [fee("Overdue")] as never))).toBe("overdue");
    expect(stageKey(homePlan(detail("2026-12-10T23:00:00Z", "InProgress"), []))).toBe("play");
    expect(stageKey(homePlan(detail("2026-12-10T23:00:00Z"), []))).toBe("confirm");
    expect(stageKey(homePlan(null, [fee("Pending")] as never))).toBe("closed");
    expect(stageKey(homePlan(null, []))).toBe("none");
  });
});
