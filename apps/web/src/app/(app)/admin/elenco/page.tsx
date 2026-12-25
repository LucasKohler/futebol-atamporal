"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { PlayerEditor } from "@/components/admin/PlayerEditor";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { Button, Card, Chip, ChipGroup, EmptyState, SkeletonRows, StatusBadge } from "@/components/ui";
import { countPlayers, filterPlayers, PLAYER_FILTERS, type PlayerFilter } from "@/lib/adminFilters";
import { api, GroupPlayer, MonthlyMember } from "@/lib/api";
import { formatPhone } from "@/lib/phone";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { formatRating } from "@/lib/ratings";
import { useSession } from "@/lib/useSession";

/** Elenco & Notas: busca, filtros e edição de um jogador por vez. */
export default function ElencoPage() {
  const { group, isAdmin } = useSession();
  const [players, setPlayers] = useState<GroupPlayer[] | null>(null);
  const [members, setMembers] = useState<MonthlyMember[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PlayerFilter>("all");
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!group) return;
    setError(null);
    const [p, m] = await Promise.all([api.listPlayers(group.id), api.listMembers(group.id)]);
    setPlayers(p);
    setMembers(m);
  }, [group]);

  useEffect(() => {
    if (!group || !isAdmin) return;
    load().catch((e) => setError(e instanceof Error ? e.message : "Não foi possível carregar o elenco."));
  }, [group, isAdmin, load]);

  const visible = useMemo(() => (players ? filterPlayers(players, query, filter) : []), [players, query, filter]);
  const counts = useMemo(() => (players ? countPlayers(players) : undefined), [players]);
  const trimmedQuery = query.trim();

  function clearFilters() {
    setQuery("");
    setFilter("all");
  }

  return (
    // O AdminShell cuida da trilha, do título, da descrição e dos módulos (09).
    <AdminShell
      moduleId="elenco"
      title="Elenco & Notas"
      description="Busque um jogador para editar apelido, notas de linha e goleiro e vínculo."
    >
      <div className="flex flex-col gap-4">
        {error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-danger/40 bg-danger-bg p-3 text-danger">
            <p className="flex items-center gap-2 text-body">
              <Icon name="warning" />
              {error}
            </p>
            <Button variant="ghost" onClick={() => load().catch(() => undefined)}>
              Tentar de novo
            </Button>
          </div>
        ) : null}

        {players === null ? (
          error ? null : <SkeletonRows rows={5} label="Carregando elenco" />
        ) : (
          <>
            <section aria-label="Buscar e filtrar elenco" className="flex flex-col gap-3">
              <div className="relative">
                <label htmlFor="busca-elenco" className="sr-only">
                  Buscar jogador
                </label>
                <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted" />
                <input
                  id="busca-elenco"
                  type="search"
                  autoComplete="off"
                  placeholder="Nome, apelido ou celular"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className={`min-h-touch w-full rounded-full border border-line-subtle bg-card py-2 pl-10 pr-24 text-body text-fg placeholder:text-fg-placeholder focus:border-action ${focusRing}`}
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className={`absolute right-1 top-1/2 min-h-touch -translate-y-1/2 rounded-full px-3 text-label text-fg-secondary underline hover:text-fg ${focusRing}`}
                  >
                    Limpar
                  </button>
                ) : null}
              </div>

              <ChipGroup label="Filtrar elenco">
                {PLAYER_FILTERS.map((option) => (
                  <Chip
                    key={option.id}
                    active={filter === option.id}
                    count={counts?.[option.id]}
                    aria-label={counts ? `${option.label} (${counts[option.id]})` : option.label}
                    onClick={() => setFilter(option.id)}
                  >
                    {option.label}
                  </Chip>
                ))}
              </ChipGroup>
            </section>

            {players.length === 0 ? (
              <EmptyState icon="group" title="Elenco vazio">
                Nenhum jogador no grupo ainda. Jogadores aparecem aqui depois do primeiro cadastro.
              </EmptyState>
            ) : visible.length === 0 ? (
              <EmptyState
                icon="search"
                title={trimmedQuery ? `Nenhum jogador encontrado para “${trimmedQuery}”` : "Nenhum jogador com esses filtros"}
              >
                <div className="flex flex-col items-center gap-2">
                  <p>
                    {trimmedQuery
                      ? `Não encontramos ninguém com “${trimmedQuery}”. Tente outro nome, apelido ou celular.`
                      : "Nenhum jogador corresponde ao filtro escolhido."}
                  </p>
                  <Button variant="ghost" onClick={clearFilters}>
                    Limpar busca e filtros
                  </Button>
                </div>
              </EmptyState>
            ) : (
              <ul className="flex flex-col gap-3">
                {visible.map((p) => {
                  const name = playerDisplayName(p.registeredName, p.nickname);
                  const open = editingId === p.playerProfileId;
                  const nameId = `jogador-${p.playerProfileId}`;
                  const panelId = `editor-${p.playerProfileId}`;
                  return (
                    <Card as="li" key={p.playerProfileId} aria-labelledby={nameId} className="flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <div className="flex min-w-0 flex-col">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h2 id={nameId} className="break-words text-body-strong text-fg">
                                {name}
                              </h2>
                              {p.primaryRole === "Goalkeeper" ? (
                                <StatusBadge tone="brand">Goleiro</StatusBadge>
                              ) : p.canPlayGoalkeeper ? (
                                <StatusBadge tone="success">Apto p/ gol</StatusBadge>
                              ) : null}
                            </div>
                            <span className="text-caption tabular-nums text-fg-muted">{formatPhone(p.phone, "compact")}</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <StatusBadge tone="brand">Linha {formatRating(p.lineRating)}</StatusBadge>
                            {p.goalkeeperRating !== null ? (
                              <StatusBadge tone="success">Gol {formatRating(p.goalkeeperRating)}</StatusBadge>
                            ) : (
                              <StatusBadge tone="info">Sem gol</StatusBadge>
                            )}
                            <StatusBadge tone={p.isMonthlyMember ? "success" : "info"}>{p.isMonthlyMember ? "Mensalista" : "Diarista"}</StatusBadge>
                          </div>
                        </div>
                        <Button
                          variant="secondary"
                          className="shrink-0"
                          aria-expanded={open}
                          aria-controls={panelId}
                          trailingIcon="expand_more"
                          onClick={() => setEditingId(open ? null : p.playerProfileId)}
                        >
                          {open ? "Fechar" : "Editar"}
                        </Button>
                      </div>

                      {open ? (
                        <div id={panelId} className="border-t border-line-subtle pt-4">
                          <PlayerEditor
                            groupId={group!.id}
                            player={p}
                            membership={members.find((m) => m.playerProfileId === p.playerProfileId)}
                            onPlayerSaved={(updated) =>
                              setPlayers((list) => (list ?? []).map((row) => (row.playerProfileId === updated.playerProfileId ? updated : row)))
                            }
                            onMembershipChanged={load}
                            onClose={() => setEditingId(null)}
                          />
                        </div>
                      ) : null}
                    </Card>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </AdminShell>
  );
}
