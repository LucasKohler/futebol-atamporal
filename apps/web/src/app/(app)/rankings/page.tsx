"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  RankList,
  RankRow,
  Meter,
  ScreenTitle,
  SectionTitle,
  Select,
  Skeleton,
  SkeletonScreen,
  StatCard,
  StatGrid,
  StatusBadge,
  StickyTable,
  TeamDot,
  YouTag,
  ordinal,
  type Column,
} from "@/components/ui";
import { TabRail } from "@/components/TabRail";
import { api, type Scorer, type SeasonStats } from "@/lib/api";
import { playerDisplayName } from "@/lib/playerDisplayName";
import {
  RANKING_TABS,
  colorShares,
  historyTable,
  historyTotals,
  leaderPhrase,
  parseRankingsQuery,
  prizeRanking,
  rankingsQuery,
  type HistoryRow,
  type PrizeRow,
  type RankingTabId,
  type RankingsQuery,
} from "@/lib/rankings";
import { groupPeriod, monthName } from "@/lib/season";
import { teamStyle } from "@/lib/teams";
import { useSession } from "@/lib/useSession";

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/** Seletor de período compacto, na mesma linha do título. */
const PERIOD_SELECT = "!w-auto !gap-0.5 !rounded-full !px-2.5 !text-label";

function formatRoundDate(localDate: string): string {
  const [year, month, day] = localDate.split("-");
  if (!year || !month || !day) return localDate;
  return `${day.padStart(2, "0")}/${month.padStart(2, "0")}/${year}`;
}

function weekdayLabel(localDate: string): string {
  const date = new Date(`${localDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "";
  return capitalize(date.toLocaleDateString("pt-BR", { weekday: "long" }));
}

function roundLabel(localDate: string, title: string | null): string {
  const date = formatRoundDate(localDate);
  const name = title?.trim() || weekdayLabel(localDate) || "Rodada";
  return `${date} · ${name}`;
}

const MEDAL_TEXT = ["text-podium-gold", "text-podium-silver", "text-podium-bronze"];
const MEDAL_RING = ["border-podium-gold", "border-podium-silver", "border-podium-bronze"];

/** Pódio dos 3 primeiros: o líder fica no meio e maior; a ordem no DOM continua 1º, 2º, 3º. */
function Podium({ scorers, meId, animate }: { scorers: Scorer[]; meId: string | null; animate: boolean }) {
  const column = ["order-2", "order-1", "order-3"];
  return (
    <ol className="grid grid-cols-3 items-end gap-2 px-3 pb-4 pt-5">
      {scorers.map((scorer, index) => {
        const name = playerDisplayName(scorer.displayName);
        const first = index === 0;
        const medal = Math.min(scorer.position, 3) - 1;
        return (
          <li key={scorer.playerProfileId} className={`flex min-w-0 flex-col items-center gap-1 text-center ${column[index]} ${animate ? "fa-cascade-item" : ""}`}>
            {first ? <Icon name="emoji_events" filled size={22} className="text-podium-gold" /> : null}
            <Avatar name={name} size={first ? "lg" : "md"} className={`!border-2 ${MEDAL_RING[medal]} ${first ? "shadow-glow-brand-ring" : ""}`} />
            <span className={`mt-1 font-display text-subtitle italic tabular-nums ${MEDAL_TEXT[medal]}`}>{ordinal(scorer.position)}</span>
            <span className="w-full break-words text-body-strong text-fg">{name}</span>
            {scorer.playerProfileId === meId ? <YouTag /> : null}
            <span className={`font-display tabular-nums ${first ? "text-display-hero text-fg-brand" : "text-display-stat text-fg"}`}>{scorer.goals}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Ranking de gols: pódio (quando há 3 ou mais) e o restante em linhas com barra proporcional ao líder. */
function RankingRows({ scorers, meId, animate, podium }: { scorers: Scorer[]; meId: string | null; animate: boolean; podium: boolean }) {
  const top = podium && scorers.length >= 3 ? scorers.slice(0, 3) : [];
  const rest = scorers.slice(top.length);
  const max = scorers[0]?.goals ?? 0;
  return (
    <Card tone={podium ? "hero" : "default"} className="overflow-hidden !p-0">
      {top.length > 0 ? <Podium scorers={top} meId={meId} animate={animate} /> : null}
      {rest.length > 0 ? (
        <RankList bare className={top.length > 0 ? "border-t border-line-subtle" : ""}>
          {rest.map((scorer) => (
            <RankRow
              key={scorer.playerProfileId}
              position={scorer.position}
              name={playerDisplayName(scorer.displayName)}
              value={scorer.goals}
              share={max > 0 ? scorer.goals / max : 0}
              leader={scorer.position === 1}
              isMe={scorer.playerProfileId === meId}
            />
          ))}
        </RankList>
      ) : null}
    </Card>
  );
}

function PrizeRows({ rows, meId }: { rows: PrizeRow[]; meId: string | null }) {
  if (rows.length === 0)
    return (
      <Card>
        <p className="text-body text-fg-muted">Sem prêmios no período.</p>
      </Card>
    );
  return (
    <RankList>
      {rows.map((row) => (
        <RankRow
          key={row.playerProfileId}
          position={row.position}
          name={row.name}
          value={row.count}
          leader={row.position === 1}
          isMe={row.playerProfileId === meId}
        />
      ))}
    </RankList>
  );
}

const countLabel = (n: number, one: string, many: string) => (n > 0 ? `${n} ${n === 1 ? one : many}` : null);

function ArtilhariaTab({
  season,
  month,
  year,
  meId,
  animatePodium,
}: {
  season: SeasonStats;
  month: number;
  year: number;
  meId: string | null;
  animatePodium: boolean;
}) {
  const monthLabel = capitalize(monthName(month)).toLocaleUpperCase("pt-BR");
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <SectionTitle aside={countLabel(season.monthScorers.length, "jogador", "jogadores")}>ARTILHEIRO DE {monthLabel}</SectionTitle>
        <LeaderPhrase scorers={season.monthScorers} />
        {season.monthScorers.length > 0 ? <RankingRows scorers={season.monthScorers} meId={meId} animate={animatePodium} podium /> : null}
      </section>
      <section className="flex flex-col gap-3">
        <SectionTitle aside={countLabel(season.yearScorers.length, "jogador", "jogadores")}>Artilheiro de {year}</SectionTitle>
        <LeaderPhrase scorers={season.yearScorers} />
        {season.yearScorers.length > 0 ? <RankingRows scorers={season.yearScorers} meId={meId} animate={false} podium={false} /> : null}
      </section>
    </div>
  );
}

/** Com lista à vista, a frase do líder repete o pódio: fica só para leitor de tela. Sem gols, vira o estado vazio. */
function LeaderPhrase({ scorers }: { scorers: Scorer[] }) {
  const phrase = leaderPhrase(scorers);
  if (scorers.length > 0) return <p className="sr-only">{phrase}</p>;
  return (
    <Card>
      <p className="text-body text-fg-muted">{phrase}</p>
    </Card>
  );
}

function CoresTab({ season, month, year }: { season: SeasonStats; month: number; year: number }) {
  const shares = [...colorShares(season.colors)].sort((a, b) => b.percent - a.percent);
  const periodLabel = (month ? capitalize(monthName(month)) : String(year)).toLocaleUpperCase("pt-BR");
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <SectionTitle aside={shares.length > 0 ? "aproveitamento" : null}>CORES EM {periodLabel}</SectionTitle>
        {shares.length === 0 ? (
          <EmptyState icon="groups" title="Sem cores no período">
            Nenhuma rodada fechada neste filtro.
          </EmptyState>
        ) : (
          <Card tone="hero" className="divide-y divide-line-subtle !p-0">
            {shares.map((share, index) => (
              <div key={share.color} data-color-row={share.color} className="flex flex-col gap-2 px-4 py-3">
                <div className="flex items-center gap-2">
                  <TeamDot team={{ color: share.color, name: share.color }} size={12} className="text-body-strong" />
                  <span className="flex-1 text-caption tabular-nums text-fg-muted">
                    {share.wins} {share.wins === 1 ? "vitória" : "vitórias"}
                  </span>
                  <span className={`font-display text-display-stat tabular-nums ${index === 0 ? "text-fg-brand" : "text-fg"}`}>{share.percent}%</span>
                </div>
                <Meter value={share.percent} barClassName={teamStyle({ color: share.color, name: share.color }).bar} />
              </div>
            ))}
          </Card>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle aside={countLabel(season.rounds.length, "rodada", "rodadas")}>Últimas rodadas</SectionTitle>
        {season.rounds.length === 0 ? (
          <EmptyState icon="event" title="Sem rodadas no período">
            Nenhuma rodada fechada neste filtro.
          </EmptyState>
        ) : (
          <Card as="ul" className="divide-y divide-line-subtle !p-0">
            {season.rounds.map((round) => (
              <li key={round.matchId} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="break-words text-body-strong text-fg">{roundLabel(round.localDate, round.title)}</span>
                  <span className="flex flex-wrap items-center gap-1.5 text-caption text-fg-muted">
                    {round.isLegacy
                      ? null
                      : round.winnerColors.map((color) => (
                          <span key={color} aria-hidden="true" className={`h-2 w-2 rounded-full ${teamStyle({ color, name: color }).swatch}`} />
                        ))}
                    <span>{round.isLegacy ? "Rodada antiga (Time A/B): cores indisponíveis." : `Campeão do dia: ${round.winnerColors.join(" e ") || "—"}`}</span>
                  </span>
                </div>
                <StatusBadge tone="success">Fechada</StatusBadge>
              </li>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}

function PremiosTab({ season, month, meId }: { season: SeasonStats; month: number; meId: string | null }) {
  const monthLabel = capitalize(monthName(month)).toLocaleUpperCase("pt-BR");
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <SectionTitle aside={<Icon name="star" filled size={18} className="text-fg-brand" />}>CRAQUES DE {monthLabel}</SectionTitle>
        <PrizeRows rows={prizeRanking(season.players, "bestPlayer")} meId={meId} />
      </section>
      <section className="flex flex-col gap-3">
        <SectionTitle aside={<Icon name="sports_handball" size={18} className="text-fg-brand" />}>Melhor Goleiro do mês</SectionTitle>
        <PrizeRows rows={prizeRanking(season.players, "bestGoalkeeper")} meId={meId} />
      </section>
    </div>
  );
}

function HistoricoTab({ season, meId }: { season: SeasonStats; meId: string | null }) {
  const totals = historyTotals(season);
  const rows = historyTable(season);
  const topRowId = rows[0]?.playerProfileId ?? null;
  const columns: Column<HistoryRow>[] = [
    {
      key: "name",
      header: "Jogador",
      cell: (row) => (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span className="break-words">{row.name}</span>
          {row.playerProfileId === meId ? <YouTag /> : null}
        </span>
      ),
    },
    { key: "games", header: "Jogos", numeric: true, cell: (row) => row.games },
    { key: "wins", header: "Vit.", numeric: true, cell: (row) => row.wins },
    {
      key: "goals",
      header: "Gols",
      numeric: true,
      cell: (row) => <span className={`font-semibold ${row.playerProfileId === topRowId ? "text-fg-brand" : "text-fg"}`}>{row.goals}</span>,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <StatGrid>
        <StatCard label="RODADAS" value={totals.rounds} />
        <StatCard label="GOLS" value={totals.goals} />
        <StatCard label="ATLETAS" value={totals.athletes} />
      </StatGrid>

      <section className="flex flex-col gap-3">
        <SectionTitle aside={countLabel(rows.length, "atleta", "atletas")}>GERAL · HISTÓRICO</SectionTitle>
        {rows.length === 0 ? (
          <EmptyState icon="history" title="Sem histórico ainda">
            Encerre uma rodada para começar o histórico geral.
          </EmptyState>
        ) : (
          <Card>
            <StickyTable caption="GERAL · HISTÓRICO" rows={rows} rowKey={(row) => row.playerProfileId} columns={columns} />
          </Card>
        )}
      </section>
    </div>
  );
}

export default function RankingsPage() {
  // useSearchParams() exige uma fronteira de Suspense no build estático (Next 15).
  return (
    <Suspense fallback={<RankingsSkeleton withTabs />}>
      <RankingsContent />
    </Suspense>
  );
}

function RankingsContent() {
  const { group, user, loading } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const query = parseRankingsQuery(searchParams.toString());
  const tab = query.tab;

  const current = group ? groupPeriod(new Date(), group.timeZoneId) : null;
  const year = query.year ?? current?.year ?? null;
  const month = query.month ?? current?.month ?? null;

  const [allSeason, setAllSeason] = useState<SeasonStats | null>(null);
  const [allLoading, setAllLoading] = useState(true);
  const [allError, setAllError] = useState<string | null>(null);
  const [allAttempt, setAllAttempt] = useState(0);
  const [season, setSeason] = useState<SeasonStats | null>(null);
  const [seasonLoading, setSeasonLoading] = useState(true);
  const [periodError, setPeriodError] = useState<string | null>(null);
  const [periodAttempt, setPeriodAttempt] = useState(0);

  // A cascata do pódio roda uma vez por aba; trocar mês/ano não reanima os números.
  const shownTabs = useRef<Set<RankingTabId>>(new Set());
  const [cascadeTab, setCascadeTab] = useState<RankingTabId | null>(null);
  useEffect(() => {
    if (shownTabs.current.has(tab)) {
      setCascadeTab(null);
      return;
    }
    shownTabs.current.add(tab);
    setCascadeTab(tab);
  }, [tab]);

  const lastPeriod = useRef<string | null>(null);
  useEffect(() => {
    if (year === null || month === null) return;
    const key = `${year}-${month}`;
    if (lastPeriod.current === null) {
      lastPeriod.current = key;
      return;
    }
    if (lastPeriod.current !== key) {
      lastPeriod.current = key;
      setCascadeTab(null);
    }
  }, [year, month]);

  useEffect(() => {
    if (!group) return;
    let cancelled = false;
    setAllLoading(true);
    setAllError(null);
    api
      .season(group.id, undefined, undefined, true)
      .then((data) => {
        if (!cancelled) setAllSeason(data);
      })
      .catch((err) => {
        if (!cancelled) setAllError(err instanceof Error ? err.message : "Não foi possível carregar o histórico.");
      })
      .finally(() => {
        if (!cancelled) setAllLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [group, allAttempt]);

  useEffect(() => {
    if (!group || year === null || month === null) return;
    let cancelled = false;
    setSeason(null);
    setSeasonLoading(true);
    setPeriodError(null);
    api
      .season(group.id, year, month)
      .then((data) => {
        if (!cancelled) setSeason(data);
      })
      .catch((err) => {
        if (!cancelled) setPeriodError(err instanceof Error ? err.message : "Não foi possível carregar o período.");
      })
      .finally(() => {
        if (!cancelled) setSeasonLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [group, year, month, periodAttempt]);

  const periods = useMemo(() => {
    const found = new Map<string, { year: number; month: number }>();
    for (const round of allSeason?.rounds ?? []) {
      const match = /^(\d{4})-(\d{2})/.exec(round.localDate);
      if (!match) continue;
      const roundYear = Number(match[1]);
      const roundMonth = Number(match[2]);
      found.set(`${roundYear}-${roundMonth}`, { year: roundYear, month: roundMonth });
    }
    return [...found.values()];
  }, [allSeason]);

  const years = useMemo(() => [...new Set(periods.map((period) => period.year))].sort((a, b) => b - a), [periods]);
  const months = useMemo(
    () =>
      periods
        .filter((period) => period.year === year)
        .map((period) => period.month)
        .sort((a, b) => b - a),
    [periods, year],
  );
  // O período atual entra na lista mesmo sem rodada para o select nunca ficar sem opção selecionada.
  const yearOptions = useMemo(() => {
    const found = new Set(years);
    if (year !== null) found.add(year);
    return [...found].sort((a, b) => b - a);
  }, [year, years]);
  const monthOptions = useMemo(() => {
    const found = new Set(months);
    if (month !== null) found.add(month);
    return [...found].sort((a, b) => b - a);
  }, [month, months]);

  const meId = user?.playerProfileId ?? null;

  function navigate(next: RankingsQuery) {
    router.replace(rankingsQuery(next));
  }

  /** Cada ação repete só a leitura da aba visível; o período e a aba seguem os da URL. */
  function retryAll() {
    setAllAttempt((attempt) => attempt + 1);
  }

  function retryPeriod() {
    setPeriodAttempt((attempt) => attempt + 1);
  }

  function selectTab(nextTab: RankingTabId) {
    navigate({ tab: nextTab, year: query.year, month: query.month });
  }

  function selectYear(nextYear: number) {
    // Ano sozinho mantém o mês escolhido quando ele veio da URL; sem mês, a página usa o período atual.
    navigate({ tab, year: nextYear, month: query.month });
  }

  function selectMonth(nextMonth: number) {
    if (year === null) return;
    navigate({ tab, year, month: nextMonth });
  }

  if (loading) {
    return <RankingsSkeleton withTabs />;
  }

  return (
    <div className="flex flex-col gap-4">
        <header className="flex flex-col gap-4">
          <div className="flex min-h-touch flex-wrap items-center justify-between gap-2">
            <ScreenTitle title="RANKINGS" />
            {tab !== "historico" && year !== null && month !== null ? (
              <div className="flex gap-1.5">
                <Select aria-label="Mês" className={PERIOD_SELECT} value={month} onChange={(event) => selectMonth(Number(event.target.value))}>
                  {monthOptions.map((option) => (
                    <option key={option} value={option}>
                      {capitalize(monthName(option))}
                    </option>
                  ))}
                </Select>
                <Select aria-label="Ano" className={PERIOD_SELECT} value={year} onChange={(event) => selectYear(Number(event.target.value))}>
                  {yearOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
          </div>
          <TabRail label="Abas de ranking" tabs={RANKING_TABS} value={tab} onChange={selectTab} idFor={(id) => `rankings-tab-${id}`} />
        </header>

        {tab === "historico" ? (
          allError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-danger/40 bg-danger-bg p-3 text-body text-danger"
            >
              <p className="flex items-center gap-2">
                <Icon name="warning" />
                {allError}
              </p>
              <Button variant="secondary" onClick={retryAll}>
                Tentar de novo
              </Button>
            </div>
          ) : null
        ) : periodError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-danger/40 bg-danger-bg p-3 text-body text-danger"
          >
            <p className="flex items-center gap-2">
              <Icon name="warning" />
              {periodError}
            </p>
            <Button variant="secondary" onClick={retryPeriod}>
              Tentar de novo
            </Button>
          </div>
        ) : null}

        {tab === "historico" ? (
          allSeason ? (
            <HistoricoTab season={allSeason} meId={meId} />
          ) : allLoading ? (
            <RankingsSkeleton withTabs={false} />
          ) : allError ? null : (
            <EmptyState icon="history" title="Sem histórico ainda">
              Encerre uma rodada para começar o histórico geral.
            </EmptyState>
          )
        ) : season ? (
          <>
            {tab === "artilharia" && year !== null && month !== null ? (
              <ArtilhariaTab season={season} year={year} month={month} meId={meId} animatePodium={cascadeTab === "artilharia"} />
            ) : null}
            {tab === "cores" && year !== null && month !== null ? <CoresTab season={season} year={year} month={month} /> : null}
            {tab === "premios" && month !== null ? <PremiosTab season={season} month={month} meId={meId} /> : null}
          </>
        ) : seasonLoading ? (
          <RankingsSkeleton withTabs={false} />
        ) : periodError ? null : (
          <EmptyState icon="leaderboard" title="Sem dados no período">
            Escolha outro mês ou ano para ver o ranking.
          </EmptyState>
        )}

        <p className="text-caption text-fg-muted">Fuso {group?.timeZoneId ?? "America/Sao_Paulo"} · Gol contra não conta · Empate divide a liderança.</p>
      </div>
  );
}

/**
 * Rankings carregando: título, selects e abas (com chrome) e cards com pódio/linhas no formato final.
 * `withTabs` é falso quando a página já pintou o cabeçalho e só o período está a caminho.
 */
function RankingsSkeleton({ withTabs = false }: { withTabs?: boolean }) {
  return (
    <SkeletonScreen label="Carregando os rankings" className="flex flex-col gap-4">
      {withTabs ? (
        <div className="flex flex-col gap-4">
          <div className="flex min-h-touch items-center justify-between gap-3">
            <Skeleton className="h-8 w-32" />
            <div className="flex gap-2">
              <Skeleton className="h-11 w-28" rounded="rounded-full" />
              <Skeleton className="h-11 w-20" rounded="rounded-full" />
            </div>
          </div>
          <Skeleton className="h-[54px] w-full" rounded="rounded-control" />
        </div>
      ) : null}

      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-56 max-w-full" />
        <div className="rounded-card border border-line-subtle bg-card">
          <div className="grid grid-cols-3 items-end gap-2 px-3 pb-4 pt-5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col items-center gap-2">
                <Skeleton className={i === 1 ? "h-16 w-16" : "h-12 w-12"} rounded="rounded-full" />
                <Skeleton className="h-4 w-16 max-w-full" />
                <Skeleton className="h-7 w-8" />
              </div>
            ))}
          </div>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex min-h-14 items-center gap-3 border-t border-line-subtle px-4 py-2">
              <Skeleton className="h-5 w-6 shrink-0" />
              <Skeleton className="h-9 w-9 shrink-0" rounded="rounded-full" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-6 w-6 shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </SkeletonScreen>
  );
}
