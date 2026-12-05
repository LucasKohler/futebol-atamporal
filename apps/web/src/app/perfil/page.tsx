"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { focusRing } from "@/components/admin/ui";
import { AppShell } from "@/components/AppShell";
import { Icon } from "@/components/icons/Icon";
import { PushToggle } from "@/components/notifications/PushToggle";
import { InstallAppBanner } from "@/components/pwa/InstallAppBanner";
import { Button, Card, EmptyState, SkeletonCard, StatCard, StatusBadge } from "@/components/ui";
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
  const [season, setSeason] = useState<SeasonStats | null>(null);

  useEffect(() => {
    if (!user?.playerProfileId) return;
    api.playerHistory(user.playerProfileId).then(setHistory).catch(console.error);
  }, [user]);

  useEffect(() => {
    if (!group) return;
    // Mês/ano no fuso do grupo (mesma regra da API), não no fuso do aparelho.
    const { year, month } = groupPeriod(new Date(), group.timeZoneId);
    api.season(group.id, year, month).then(setSeason).catch(console.error);
  }, [group]);

  // Push desligado no servidor (503 push_not_configured) → o controle explica em vez de oferecer "Ativar".
  const [pushMode, setPushMode] = useState<string | null>(null);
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
  const monthLabel = capitalize(monthName(season?.month ?? 1));
  const matchCount = history ? history.history.length : "—";
  const lastRating = history?.history[0]?.rating != null ? formatRating(history.history[0].rating) : "—";

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-page text-body text-fg-muted">
        Carregando…
      </div>
    );
  }

  return (
    <AppShell>
      <div className="flex flex-col gap-4">
        <section aria-label="Identidade" className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="break-words font-display text-display-hero uppercase italic text-fg">
              {playerDisplayName(user?.registeredName ?? history?.displayName, user?.nickname)}
            </h1>
            {user?.phone ? <p className="text-body tabular-nums text-fg-muted">{formatBr(user.phone)}</p> : null}
            {user?.nickname ? (
              <p className="text-caption text-fg-muted">Nome cadastrado: {user.registeredName}</p>
            ) : null}
            {/* A API só envia a nota para administradores. */}
            {history?.skillRating != null ? (
              <p className="text-label text-fg-muted">Nota de linha: {formatRating(history.skillRating)}</p>
            ) : null}
          </div>
          <StatusBadge tone="brand">{isGoalkeeper ? "Jogador · Goleiro" : "Jogador · Linha"}</StatusBadge>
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
          <PushToggle key={pushKey} serverMode={pushMode} />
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
              <StatCard value={mine ? mine.monthGoals : "—"} label={`Gols em ${monthLabel}`} />
              <StatCard value={mine ? mine.yearGoals : "—"} label={`Gols em ${season.year}`} />
              <StatCard value={mine ? mine.bestPlayer : "—"} label="Melhor jogador (mês)" />
              <StatCard value={mine ? mine.bestGoalkeeper : "—"} label="Melhor goleiro (mês)" />
              <StatCard value={mine ? mine.penaltySaves : "—"} label="Pênaltis defendidos" />
              <StatCard value={mine ? mine.gamesWonOnPenalties : "—"} label="Vitórias nos pênaltis" />
            </div>
          </section>
        ) : null}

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
          ) : history ? (
            <EmptyState icon="history" title="Sem histórico">
              Suas peladas concluídas aparecem aqui.
            </EmptyState>
          ) : (
            <SkeletonCard lines={2} label="Carregando histórico" />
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
    </AppShell>
  );
}
