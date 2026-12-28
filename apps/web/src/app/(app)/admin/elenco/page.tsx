"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { AddPlayerForm } from "@/components/admin/PlayerAccess";
import { PlayerEditor } from "@/components/admin/PlayerEditor";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { Avatar, Button, Chip, ChipGroup, EmptyState, SkeletonRows } from "@/components/ui";
import { countPlayers, filterPlayers, PLAYER_FILTERS, type PlayerFilter } from "@/lib/adminFilters";
import { api, GroupPlayer, MonthlyMember } from "@/lib/api";
import { formatPhone, isPlaceholderPhone } from "@/lib/phone";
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
  const [adding, setAdding] = useState(false);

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

  /** Abre o jogador novo na lista: o envio do acesso é o passo seguinte. */
  function onAdded(player: GroupPlayer) {
    setPlayers((list) => [...(list ?? []), player]);
    setAdding(false);
    clearFilters();
    setEditingId(player.playerProfileId);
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
            {adding ? (
              <AddPlayerForm groupId={group!.id} onAdded={onAdded} onCancel={() => setAdding(false)} />
            ) : (
              <Button variant="secondary" className="self-start" onClick={() => setAdding(true)}>
                Adicionar jogador
              </Button>
            )}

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
                Nenhum jogador no grupo ainda.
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
              <ul className="flex flex-col divide-y divide-line-subtle overflow-hidden rounded-card border border-line-subtle bg-card">
                {visible.map((p) => {
                  const name = playerDisplayName(p.registeredName, p.nickname);
                  const open = editingId === p.playerProfileId;
                  const nameId = `jogador-${p.playerProfileId}`;
                  const panelId = `editor-${p.playerProfileId}`;
                  return (
                    <li key={p.playerProfileId} aria-labelledby={nameId} className={`flex flex-col ${open ? "bg-subtle" : ""}`}>
                      {/* A linha toda abre o editor: a área do botão cobre a linha (after:inset-0). */}
                      <div className="relative flex min-h-16 items-center gap-2 py-2 pl-4 pr-1">
                        <Avatar name={name} className="max-[359px]:hidden" />
                        <div className="min-w-0 flex-1">
                          <h2 id={nameId} className="break-words text-body-strong text-fg">
                            {name}
                          </h2>
                          <p className="whitespace-nowrap text-caption tabular-nums text-fg-muted">{isPlaceholderPhone(p.phone) ? "Sem celular" : formatPhone(p.phone, "compact")}</p>
                          <p className="flex flex-wrap gap-x-2 text-caption text-fg-muted">
                            <span>{p.isMonthlyMember ? "Mensalista" : "Avulso"}</span>
                            {p.awaitingFirstAccess ? <span className="text-warning">Nunca entrou</span> : null}
                            {p.primaryRole === "Goalkeeper" ? (
                              <span className="text-fg-brand">Goleiro</span>
                            ) : p.canPlayGoalkeeper ? (
                              <span className="text-success">Apto p/ gol</span>
                            ) : null}
                          </p>
                        </div>
                        <Rating label="LIN" spoken={`Linha ${formatRating(p.lineRating)}`} value={formatRating(p.lineRating)} />
                        <Rating
                          label="GOL"
                          spoken={p.goalkeeperRating !== null ? `Gol ${formatRating(p.goalkeeperRating)}` : "Sem gol"}
                          value={p.goalkeeperRating !== null ? formatRating(p.goalkeeperRating) : null}
                        />
                        <button
                          type="button"
                          aria-label={open ? "Fechar" : "Editar"}
                          aria-expanded={open}
                          aria-controls={panelId}
                          onClick={() => setEditingId(open ? null : p.playerProfileId)}
                          className={`inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center text-fg-muted after:absolute after:inset-0 hover:text-fg ${focusRing}`}
                        >
                          <Icon name="expand_more" className={`transition-transform duration-fast ease-standard ${open ? "rotate-180" : ""}`} />
                        </button>
                      </div>

                      {open ? (
                        <div id={panelId} className="border-t border-line-subtle p-4">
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
                    </li>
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

/** Nota compacta: rótulo curto em cima e número em Barlow; o leitor de tela ouve a frase inteira. */
function Rating({ label, value, spoken }: { label: string; value: string | null; spoken: string }) {
  return (
    <span className="flex w-9 shrink-0 flex-col items-center">
      <span className="sr-only">{spoken}</span>
      <span aria-hidden="true" className="text-overline text-fg-muted">
        {label}
      </span>
      <span aria-hidden="true" className={`font-display text-subtitle tabular-nums ${value ? "text-fg" : "text-fg-placeholder"}`}>
        {value ?? "–"}
      </span>
    </span>
  );
}
