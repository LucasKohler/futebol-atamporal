"use client";

import { Fragment, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  RankList,
  RankRow,
  ScreenTitle,
  Select,
  Skeleton,
  SkeletonScreen,
  StatusBadge,
  StickyTable,
  TeamDot,
  type Column,
} from "@/components/ui";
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

/** Pódio (3 primeiros) e restante em RankList/RankRow; a cascata só roda na primeira exibição da aba. */
function RankingRows({ scorers, meId, animate }: { scorers: Scorer[]; meId: string | null; animate: boolean }) {
  const podium = scorers.slice(0, 3);
  const rest = scorers.slice(3);
  return (
    <RankList>
      {podium.map((scorer) => {
        const row = (
          <RankRow
            position={scorer.position}
            name={playerDisplayName(scorer.displayName)}
            value={scorer.goals}
            leader={scorer.position === 1}
            isMe={scorer.playerProfileId === meId}
          />
        );
        return animate ? (
          <div key={scorer.playerProfileId} className="fa-cascade-item">
            {row}
          </div>
        ) : (
          <Fragment key={scorer.playerProfileId}>{row}</Fragment>
        );
      })}
      {rest.map((scorer) => (
        <RankRow
          key={scorer.playerProfileId}
          position={scorer.position}
          name={playerDisplayName(scorer.displayName)}
          value={scorer.goals}
          leader={scorer.position === 1}
          isMe={scorer.playerProfileId === meId}
        />
      ))}
    </RankList>
  );
}

function PrizeRows({ rows, meId }: { rows: PrizeRow[]; meId: string | null }) {
  if (rows.length === 0) return <p className="text-body text-fg-muted">Sem prêmios no período.</p>;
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
    <div className="flex flex-col gap-4">
      <Card tone="hero" className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="font-display text-display-card uppercase italic text-fg">
              ARTILHEIRO DE <span className="text-fg-brand">{monthLabel}</span>
            </h2>
            <p className="text-caption text-fg-muted">{leaderPhrase(season.monthScorers)}</p>
          </div>
          <Icon name="emoji_events" filled size={24} className="text-fg-brand" />
        </div>
        {season.monthScorers.length > 0 ? <RankingRows scorers={season.monthScorers} meId={meId} animate={animatePodium} /> : null}
      </Card>

      <Card className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-subtitle text-fg">Artilheiro de {year}</h2>
          <p className="text-caption text-fg-muted">{leaderPhrase(season.yearScorers)}</p>
        </div>
        {season.yearScorers.length > 0 ? <RankingRows scorers={season.yearScorers} meId={meId} animate={false} /> : null}
      </Card>
    </div>
  );
}

function CoresTab({ season, month, year }: { season: SeasonStats; month: number; year: number }) {
  const shares = colorShares(season.colors);
  const periodLabel = (month ? capitalize(monthName(month)) : String(year)).toLocaleUpperCase("pt-BR");
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3">
        <h2 className="font-display text-display-card uppercase italic text-fg">
          CORES EM <span className="text-fg-brand">{periodLabel}</span>
        </h2>
        {shares.length === 0 ? (
          <EmptyState icon="groups" title="Sem cores no período">
            Nenhuma rodada fechada neste filtro.
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-2">
            {shares.map((share, index) => {
              const style = teamStyle({ color: share.color, name: share.color });
              return (
                <div
                  key={share.color}
                  data-color-row={share.color}
                  className={["flex items-center justify-between gap-3 rounded-control border bg-subtle p-3", style.border].join(" ")}
                >
                  <TeamDot team={{ color: share.color, name: share.color }} size={12} />
                  <span className={["text-body tabular-nums", index === 0 ? "text-fg-brand" : "text-fg-secondary"].join(" ")}>
                    {share.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-subtitle text-fg">Últimas rodadas</h2>
        {season.rounds.length === 0 ? (
          <EmptyState icon="event" title="Sem rodadas no período">
            Nenhuma rodada fechada neste filtro.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line-subtle">
            {season.rounds.map((round) => (
              <li key={round.matchId} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="flex min-w-0 flex-col">
                  <span className="break-words text-body-strong text-fg">{roundLabel(round.localDate, round.title)}</span>
                  <span className="text-caption text-fg-muted">
                    {round.isLegacy ? "Rodada antiga (Time A/B): cores indisponíveis." : `Campeão do dia: ${round.winnerColors.join(" e ") || "—"}`}
                  </span>
                </div>
                <StatusBadge tone="success">Fechada</StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function PremiosTab({ season, month, meId }: { season: SeasonStats; month: number; meId: string | null }) {
  const monthLabel = capitalize(monthName(month)).toLocaleUpperCase("pt-BR");
  return (
    <div className="flex flex-col gap-4">
      <Card tone="hero" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-display-card uppercase italic text-fg">
            CRAQUES DE <span className="text-fg-brand">{monthLabel}</span>
          </h2>
          <Icon name="star" filled size={22} className="text-fg-brand" />
        </div>
        <PrizeRows rows={prizeRanking(season.players, "bestPlayer")} meId={meId} />
      </Card>

      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-subtitle text-fg">Melhor Goleiro do mês</h2>
          <Icon name="sports_handball" size={20} className="text-fg-brand" />
        </div>
        <PrizeRows rows={prizeRanking(season.players, "bestGoalkeeper")} meId={meId} />
      </Card>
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
          {row.playerProfileId === meId ? (
            <span className="rounded-badge bg-selected px-1.5 py-0.5 text-label text-fg-brand">Você</span>
          ) : null}
        </span>
      ),
    },
    { key: "games", header: "Jogos", numeric: true, cell: (row) => row.games },
    { key: "wins", header: "Vit.", numeric: true, cell: (row) => row.wins },
    {
      key: "goals",
      header: "Gols",
      numeric: true,
      cell: (row) => (
        <span className={row.playerProfileId === topRowId ? "font-body-strong text-fg-brand" : "text-fg"}>{row.goals}</span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "RODADAS", value: totals.rounds },
          { label: "GOLS", value: totals.goals },
          { label: "ATLETAS", value: totals.athletes },
        ].map((stat, index) => (
          <div
            key={stat.label}
            className="flex min-w-0 flex-col items-center gap-1 rounded-card border border-line-subtle bg-card p-3 text-center"
          >
            <span className={["font-display text-display-stat tabular-nums", index === 0 ? "text-fg-brand" : "text-fg"].join(" ")}>
              {stat.value}
            </span>
            <span className="text-overline uppercase text-fg-muted">{stat.label}</span>
          </div>
        ))}
      </div>

      <Card className="flex flex-col gap-3">
        <h2 className="font-display text-display-card uppercase italic text-fg">
          GERAL · <span className="text-fg-brand">HISTÓRICO</span>
        </h2>
        {rows.length === 0 ? (
          <EmptyState icon="history" title="Sem histórico ainda">
            Encerre uma rodada para começar o histórico geral.
          </EmptyState>
        ) : (
          <StickyTable caption="GERAL · HISTÓRICO" rows={rows} rowKey={(row) => row.playerProfileId} columns={columns} />
        )}
      </Card>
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
  const timeZone = allSeason?.timeZoneId ?? season?.timeZoneId ?? group?.timeZoneId ?? "UTC";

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

  function selectTabByKeyboard(event: KeyboardEvent<HTMLButtonElement>, currentTab: RankingTabId) {
    const index = RANKING_TABS.findIndex((option) => option.id === currentTab);
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % RANKING_TABS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + RANKING_TABS.length) % RANKING_TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = RANKING_TABS.length - 1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const next = RANKING_TABS[nextIndex];
    selectTab(next.id);
    document.getElementById(`rankings-tab-${next.id}`)?.focus();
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
        <header className="flex flex-col gap-3">
          <ScreenTitle title="RANKINGS" />

          {tab !== "historico" && year !== null && month !== null ? (
            <div className="grid grid-cols-2 gap-3">
              <Select label="Mês" value={month} onChange={(event) => selectMonth(Number(event.target.value))}>
                {monthOptions.map((option) => (
                  <option key={option} value={option}>
                    {capitalize(monthName(option))}
                  </option>
                ))}
              </Select>
              <Select label="Ano" value={year} onChange={(event) => selectYear(Number(event.target.value))}>
                {yearOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          <div role="tablist" aria-label="Abas de ranking" className="flex flex-wrap gap-2">
            {RANKING_TABS.map((option) => {
              const active = tab === option.id;
              return (
                <Chip
                  key={option.id}
                  id={`rankings-tab-${option.id}`}
                  role="tab"
                  aria-selected={active}
                  aria-pressed={undefined}
                  tabIndex={active ? 0 : -1}
                  active={active}
                  onClick={() => selectTab(option.id)}
                  onKeyDown={(event) => selectTabByKeyboard(event, option.id)}
                >
                  {option.label}
                </Chip>
              );
            })}
          </div>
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

        <p className="text-caption text-fg-muted">Fuso {timeZone} · Gol contra não conta · Empate divide a liderança.</p>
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
        <>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-9 w-44" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-16 w-full" rounded="rounded-control" />
            <Skeleton className="h-16 w-full" rounded="rounded-control" />
          </div>
          <div className="flex flex-wrap gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-9 w-24" rounded="rounded-full" />
            ))}
          </div>
        </>
      ) : null}

      <div className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-2">
            <Skeleton className="h-6 w-48 max-w-full" />
            <Skeleton className="h-3 w-32" />
          </div>
          <Skeleton className="h-6 w-6" rounded="rounded-full" />
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 border-t border-line-subtle pt-3 first:border-t-0 first:pt-0">
            <Skeleton className="h-5 w-6 shrink-0" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-5 w-8 shrink-0" />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4">
        <Skeleton className="h-5 w-40" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3 border-t border-line-subtle pt-3 first:border-t-0 first:pt-0">
            <Skeleton className="h-5 w-6 shrink-0" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-5 w-8 shrink-0" />
          </div>
        ))}
      </div>
    </SkeletonScreen>
  );
}
