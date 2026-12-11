"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { PushCard } from "@/components/pwa/PushCard";
import { InstallAppBanner } from "@/components/pwa/InstallAppBanner";
import { Button, Card, EmptyState, RoleBadge, Skeleton, SkeletonRows, SkeletonScreen, StatCard } from "@/components/ui";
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

  if (loading) {
    return <PerfilSkeleton />;
  }

  return (
    <div className="flex flex-col gap-4">
        <section aria-label="Identidade" className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="break-words font-display text-display-screen uppercase italic text-fg">
              {playerDisplayName(user?.registeredName ?? history?.displayName, user?.nickname)}
            </h1>
            {user?.phone ? <p className="text-body tabular-nums text-fg-muted">{formatBr(user.phone)}</p> : null}
          </div>
          {/* Função só depois do histórico: nunca pinta "Linha" para então virar "Goleiro". */}
          <RoleBadge>{roleLabel ?? <Skeleton className="h-4 w-24" />}</RoleBadge>
        </section>

        <Card
          as={Link}
          href="/pagamentos"
          className={`press flex min-h-touch items-center justify-between gap-3 transition-colors duration-fast ease-standard hover:bg-raised ${focusRing}`}
        >
          <span className="flex min-w-0 flex-col gap-1">
            <span className="text-subtitle text-fg">Pagamentos &amp; Pix</span>
            <span className="text-body text-fg-muted">Mensalidade e diárias da pelada. Pague com Pix pelo app.</span>
          </span>
          <Icon name="arrow_forward" className="text-fg-brand" />
        </Card>

        <section aria-label="App e avisos" className="flex flex-col gap-4">
          <InstallAppBanner variant="card" />
          <PushCard key={pushKey} serverMode={pushMode} />
        </section>

        <section aria-label="Resumo" className="grid grid-cols-2 gap-3">
          <StatCard value={matchCount} label="PARTIDAS" />
          <StatCard value={lastRating} label="ÚLTIMA NOTA" />
        </section>

        {season ? (
          <section aria-labelledby="temporada-titulo" className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <h2 id="temporada-titulo" className="text-subtitle text-fg">
                Gols e prêmios
              </h2>
              <p className="text-caption text-fg-muted">
                {monthLabel} de {season.year} · fuso {season.timeZoneId}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <StatCard value={mine ? mine.monthGoals : "—"} label={`GOLS EM ${monthLabel.toUpperCase()}`} />
              <StatCard value={mine ? mine.yearGoals : "—"} label={`GOLS EM ${season.year}`} />
              <StatCard value={mine ? mine.bestPlayer : "—"} label="MELHOR JOGADOR (MÊS)" />
              <StatCard value={mine ? mine.bestGoalkeeper : "—"} label="MELHOR GOLEIRO (MÊS)" />
              <StatCard value={mine ? mine.penaltySaves : "—"} label="PÊNALTIS DEFENDIDOS" />
              <StatCard value={mine ? mine.gamesWonOnPenalties : "—"} label="VITÓRIAS PÊNALTIS" />
            </div>
          </section>
        ) : seasonLoaded ? null : (
          <SeasonSkeleton />
        )}

        <section aria-labelledby="historico-titulo" className="flex flex-col gap-2">
          <h2 id="historico-titulo" className="text-subtitle text-fg">
            Histórico
          </h2>
          {history?.history.length ? (
            <ul className="overflow-hidden rounded-card border border-line-subtle bg-card">
              {history.history.map((h, i) => (
                <li
                  key={h.matchId}
                  className={`flex flex-col gap-0.5 px-4 py-3 ${i > 0 ? "border-t border-line-subtle" : ""}`}
                >
                  <p className="text-body-strong text-fg">{h.title || "Partida"}</p>
                  <p className="text-caption text-fg-muted">
                    {new Date(h.startsAt).toLocaleDateString("pt-BR")} · {registrationStatusLabel(h.status)}
                    {h.rating != null ? ` · nota ${formatRating(h.rating)}` : ""}
                    {h.playedGoalkeeper ? " · no gol" : ""}
                    {h.penaltySaves ? ` · ${h.penaltySaves} ${h.penaltySaves === 1 ? "defesa" : "defesas"}` : ""}
                  </p>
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
    <SkeletonScreen label="Carregando o perfil" className="flex flex-col gap-4">
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <Skeleton className="h-9 w-48 max-w-full" />
          <Skeleton className="h-4 w-32" />
        </div>
        <Skeleton className="h-5 w-28" rounded="rounded-badge" />
      </section>

      <div className="flex flex-col gap-2 rounded-card border border-line-subtle bg-card p-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-full" />
      </div>

      <div className="flex flex-col gap-2 rounded-card border border-line-subtle bg-card p-4">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-11 w-full" rounded="rounded-control" />
      </div>

      <section className="grid grid-cols-2 gap-3">
        {[0, 1].map((i) => (
          <div key={i} className="flex flex-col gap-2 rounded-card border border-line-subtle bg-card p-3">
            <Skeleton className="h-7 w-14" />
            <Skeleton className="h-3 w-20" />
          </div>
        ))}
      </section>

      <SeasonSkeleton />

      <section className="flex flex-col gap-2">
        <Skeleton className="h-5 w-28" />
        <div className="flex flex-col gap-0 overflow-hidden rounded-card border border-line-subtle bg-card">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col gap-2 border-b border-line-subtle px-4 py-3 last:border-b-0">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      </section>
    </SkeletonScreen>
  );
}

/** Seção "Gols e prêmios" reservando a grade 2×3 até a temporada chegar. */
function SeasonSkeleton() {
  return (
    <SkeletonScreen label="Carregando a temporada" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-3 w-48" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-card border border-line-subtle bg-card p-3">
            <Skeleton className="h-7 w-14" />
            <Skeleton className="h-3 w-24 max-w-full" />
          </div>
        ))}
      </div>
    </SkeletonScreen>
  );
}
