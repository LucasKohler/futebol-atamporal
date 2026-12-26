"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { PushCard } from "@/components/pwa/PushCard";
import { InstallAppBanner } from "@/components/pwa/InstallAppBanner";
import { Avatar, Button, Card, EmptyState, SectionTitle, Skeleton, SkeletonRows, SkeletonScreen, StatCard, StatGrid } from "@/components/ui";
import { api, ApiError, SeasonStats } from "@/lib/api";
import { canLogoutAfter, revocationMessage } from "@/lib/notifications";
import { disablePushAndLogout } from "@/lib/push";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { groupPeriod, monthName, myStats } from "@/lib/season";
import { formatBr } from "@/lib/phone";
import { formatRating } from "@/lib/ratings";
import { registrationStatusLabel, useSession } from "@/lib/useSession";

type History = Awaited<ReturnType<typeof api.playerHistory>>;

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function PerfilPage() {
  const router = useRouter();
  const { user, group, loading, refresh } = useSession();
  const [history, setHistory] = useState<History | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [season, setSeason] = useState<SeasonStats | null>(null);
  const [seasonLoaded, setSeasonLoaded] = useState(false);
  const groupId = group?.id;
  const groupTimeZone = group?.timeZoneId;
  const playerProfileId = user?.playerProfileId;

  // Troca de usuário/grupo sem remontar o Perfil: limpa o estado da identidade anterior antes de
  // pintar e os efeitos descartam respostas antigas que cheguem depois.
  const groupIdentity = groupId ? `${groupId}|${groupTimeZone}` : null;
  const [boundGroupIdentity, setBoundGroupIdentity] = useState(groupIdentity);
  if (groupIdentity !== boundGroupIdentity) {
    setBoundGroupIdentity(groupIdentity);
    setSeason(null);
    setSeasonLoaded(false);
  }
  const [boundPlayerIdentity, setBoundPlayerIdentity] = useState(playerProfileId ?? null);
  if ((playerProfileId ?? null) !== boundPlayerIdentity) {
    setBoundPlayerIdentity(playerProfileId ?? null);
    setHistory(null);
    setHistoryLoaded(false);
    setHistoryError(false);
  }

  useEffect(() => {
    if (!playerProfileId) {
      // Sem perfil de jogador não há histórico: encerra o skeleton em vez de esperar para sempre.
      setHistory(null);
      setHistoryLoaded(true);
      setHistoryError(false);
      return;
    }
    let active = true;
    api
      .playerHistory(playerProfileId)
      .then((h) => {
        if (active) setHistory(h);
      })
      .catch(() => {
        // Falha e ausência de perfil são estados diferentes do "ainda carregando".
        if (active) setHistoryError(true);
      })
      .finally(() => {
        if (active) setHistoryLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [playerProfileId]);

  useEffect(() => {
    if (!groupId || !groupTimeZone) return;
    let active = true;
    // Mês/ano no fuso do grupo (mesma regra da API), não no fuso do aparelho.
    const { year, month } = groupPeriod(new Date(), groupTimeZone);
    api
      .season(groupId, year, month)
      .then((s) => {
        if (active) setSeason(s);
      })
      .catch(() => {
        if (active) setSeason(null);
      })
      .finally(() => {
        if (active) setSeasonLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [groupId, groupTimeZone]);

  // Push desligado no servidor (503 push_not_configured) → o card explica em vez de oferecer "Ativar".
  // `undefined` = a API ainda não respondeu: o card fica em skeleton, sem piscar "Desativado".
  const [pushMode, setPushMode] = useState<string | null | undefined>(undefined);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  // Remonta o controle de push depois de uma tentativa de saída, para mostrar o estado real do aparelho.
  const [pushKey, setPushKey] = useState(0);
  useEffect(() => {
    api
      .vapidPublicKey()
      .then(() => setPushMode("Enabled"))
      .catch((e) => setPushMode(e instanceof ApiError && e.code === "push_not_configured" ? "Disabled" : null));
  }, []);

  const mine = myStats(season, user?.playerProfileId);
  // A API não expõe "goleiro" no perfil; a função mais próxima é a da última pelada em que o jogador participou.
  const lastPlayed = history?.history.find((h) => h.status === "Participated");
  const isGoalkeeper = lastPlayed?.playedGoalkeeper === true;
  const roleLabel = !playerProfileId
    ? "Jogador"
    : !historyLoaded
      ? null
      : historyError || !history
        ? "Jogador"
        : isGoalkeeper
          ? "Jogador · Goleiro"
          : "Jogador · Linha";
  const monthLabel = capitalize(monthName(season?.month ?? 1));
  const matchCount = history ? history.history.length : "—";
  const lastRating = history?.history[0]?.rating != null ? formatRating(history.history[0].rating) : "—";

  const displayName = playerDisplayName(user?.registeredName ?? history?.displayName, user?.nickname);
  /** Número da temporada: esqueleto enquanto carrega, "—" quando o jogador não tem linha no período. */
  const seasonValue = (value: number | undefined) => (season ? (value ?? "—") : <Skeleton className="h-7 w-8" />);

  if (loading) {
    return <PerfilSkeleton />;
  }

  return (
    <div className="flex flex-col gap-6">
        <Card as="section" tone="hero" aria-label="Identidade" className="flex items-center gap-4">
          <Avatar name={displayName} size="lg" brand />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h1 className="break-words font-display text-display-hero uppercase italic text-fg">{displayName}</h1>
            {user?.phone ? <p className="text-body tabular-nums text-fg-muted">{formatBr(user.phone)}</p> : null}
            {/* Função só depois do histórico: nunca pinta "Linha" para então virar "Goleiro". */}
            <p className="min-h-4 text-label text-fg-brand">{roleLabel ?? <Skeleton className="h-4 w-24" />}</p>
          </div>
        </Card>

        <section aria-labelledby="temporada-titulo" className="flex flex-col gap-3">
          <SectionTitle id="temporada-titulo" aside={season ? `${monthLabel} de ${season.year}` : null}>
            Temporada
          </SectionTitle>
          {season || !seasonLoaded ? (
            <StatGrid aria-busy={!season || undefined}>
              <StatCard value={matchCount} label="PARTIDAS" />
              <StatCard value={lastRating} label="ÚLTIMA NOTA" brand />
              <StatCard value={seasonValue(mine?.monthGoals)} label={season ? `GOLS EM ${monthLabel.slice(0, 3).toUpperCase()}` : "GOLS NO MÊS"} />
              <StatCard value={seasonValue(mine?.yearGoals)} label={season ? `GOLS EM ${season.year}` : "GOLS NO ANO"} />
              <StatCard value={seasonValue(mine?.bestPlayer)} label="MELHOR JOG. (MÊS)" />
              <StatCard value={seasonValue(mine?.bestGoalkeeper)} label="MELHOR GOL. (MÊS)" />
              <StatCard value={seasonValue(mine?.gamesWonOnPenalties)} label="VITÓRIAS PÊNALTIS" />
              <StatCard value={seasonValue(mine?.penaltySaves)} label="PÊNALTIS DEFENDIDOS" className="col-span-2" />
            </StatGrid>
          ) : (
            <StatGrid columns={2}>
              <StatCard value={matchCount} label="PARTIDAS" />
              <StatCard value={lastRating} label="ÚLTIMA NOTA" brand />
            </StatGrid>
          )}
          {group ? <p className="text-caption text-fg-muted">Mês e ano no fuso {group.timeZoneId}.</p> : null}
        </section>

        <section aria-labelledby="historico-titulo" className="flex flex-col gap-3">
          <SectionTitle id="historico-titulo" aside={history?.history.length ? `${history.history.length} ${history.history.length === 1 ? "pelada" : "peladas"}` : null}>
            Histórico
          </SectionTitle>
          {history?.history.length ? (
            <ul className="overflow-hidden rounded-card border border-line-subtle bg-card">
              {history.history.map((h, i) => (
                <li
                  key={h.matchId}
                  className={`flex items-center justify-between gap-3 px-4 py-3 ${i > 0 ? "border-t border-line-subtle" : ""}`}
                >
                  <div className="min-w-0">
                    <p className="text-body-strong text-fg">{h.title || "Partida"}</p>
                    <p className="text-caption text-fg-muted">
                      {new Date(h.startsAt).toLocaleDateString("pt-BR")} · {registrationStatusLabel(h.status)}
                      {h.playedGoalkeeper ? " · no gol" : ""}
                      {h.penaltySaves ? ` · ${h.penaltySaves} ${h.penaltySaves === 1 ? "defesa" : "defesas"}` : ""}
                    </p>
                  </div>
                  {h.rating != null ? (
                    <p className="flex shrink-0 items-baseline gap-1.5">
                      <span className="text-overline uppercase text-fg-muted">nota</span>
                      <span className="font-display text-display-stat tabular-nums text-fg">{formatRating(h.rating)}</span>
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : historyLoaded ? (
            historyError ? (
              <EmptyState icon="history" title="Histórico indisponível">
                Não foi possível carregar suas peladas agora. Tente de novo em instantes.
              </EmptyState>
            ) : (
              <EmptyState icon="history" title="Sem histórico">
                Suas peladas concluídas aparecem aqui.
              </EmptyState>
            )
          ) : (
            <SkeletonRows rows={3} label="Carregando histórico" />
          )}
        </section>

        <section aria-label="App e avisos" className="flex flex-col gap-3">
          <SectionTitle>Atalhos</SectionTitle>
          <Card
            as={Link}
            href="/pagamentos"
            className={`press flex min-h-touch items-center gap-3 transition-colors duration-fast ease-standard hover:bg-raised ${focusRing}`}
          >
            <Icon name="qr_code_2" className="shrink-0 text-fg-brand" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-subtitle text-fg">Pagamentos &amp; Pix</span>
              <span className="text-body text-fg-muted">Mensalidade e diárias da pelada</span>
            </span>
            <Icon name="chevron_right" className="shrink-0 text-fg-muted" />
          </Card>
          <InstallAppBanner variant="card" />
          <PushCard key={pushKey} serverMode={pushMode} />
        </section>

        {logoutError ? (
          <p id="logout-erro" role="alert" className="rounded-control bg-danger-bg p-3 text-body text-danger">
            {logoutError}
          </p>
        ) : null}
        <Button
          variant="secondary"
          fullWidth
          disabled={loggingOut}
          aria-describedby={logoutError ? "logout-erro" : undefined}
          onClick={async () => {
            // Conta da ação capturada no toque: DELETE do push e logout só valem para ela.
            const expectedUserId = user?.id;
            setLoggingOut(true);
            setLogoutError(null);
            try {
              // D2: cancela o push ANTES de sair. Se nenhuma ponta confirmar a revogação, não sai:
              // o aparelho poderia continuar recebendo avisos desta conta depois do logout.
              // O logout acontece com o bloqueio de gravação do push na mão: nenhuma ativação grava no intervalo.
              const { revocation, loggedOut, sessionChanged, sessionEnded } = await disablePushAndLogout(
                () => api.logout(expectedUserId),
                expectedUserId,
              );
              if (sessionChanged) {
                // Outra conta assumiu o cookie: não é logout desta ação; mantém o estado local e a sessão vigente.
                setLogoutError(revocationMessage({ status: "failed", reason: "session" }, "logout"));
                setPushKey((k) => k + 1);
                return;
              }
              if (sessionEnded) {
                // 401: a sessão já não existe no servidor (logout em outra aba, expiração de 28 dias ou cookie antigo).
                // O logout não apaga o cookie (204 sem Set-Cookie): a sessão é conferida em /me e a tela vai ao login.
                await refresh();
                router.replace("/login");
                return;
              }
              if (!loggedOut || !canLogoutAfter(revocation)) {
                setLogoutError(revocationMessage(revocation, "logout"));
                setPushKey((k) => k + 1);
                return;
              }
              await refresh();
              router.replace("/login");
            } catch (e) {
              setLogoutError(e instanceof Error ? `Não foi possível sair: ${e.message}` : "Não foi possível sair. Tente de novo.");
            } finally {
              setLoggingOut(false);
            }
          }}
        >
          {loggingOut ? "Saindo…" : "Sair da conta"}
        </Button>
      </div>
  );
}

/** Perfil carregando: identidade, atalhos, resumo, temporada e histórico no formato final. */
function PerfilSkeleton() {
  return (
    <SkeletonScreen label="Carregando o perfil" className="flex flex-col gap-6">
      <div className="flex items-center gap-4 rounded-card border border-line-subtle bg-card p-4">
        <Skeleton className="h-16 w-16 shrink-0" rounded="rounded-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Skeleton className="h-8 w-48 max-w-full" />
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-24" />
        </div>
      </div>

      <section className="flex flex-col gap-3">
        <Skeleton className="h-6 w-36" />
        <StatGrid>
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className={`flex flex-col gap-1 bg-card p-3 ${i === 7 ? "col-span-2" : ""}`}>
              <Skeleton className="h-6 w-16 max-w-full" />
              <Skeleton className="h-7 w-10" />
            </div>
          ))}
        </StatGrid>
      </section>

      <SkeletonRows rows={3} label="Carregando histórico" />
    </SkeletonScreen>
  );
}
