"use client";

import type { LivePlayer } from "@/lib/api";
import { MAX_SAVES_PER_GAME } from "@/lib/live";
import { playerDisplayName } from "@/lib/playerDisplayName";
import { Icon } from "@/components/icons/Icon";
import { focusRing } from "@/components/admin/ui";

/**
 * Defesas de pênalti por goleiro do jogo, no padrão do Stitch 16b: card com o título
 * "Goleiro defendeu pênalti?", o goleiro com o selo da cor e − / + de 44 px.
 */
export function SavesCounter({
  keepers,
  saves,
  onChange,
  onAdjust,
  disabled,
  colorOf,
  swatchOf,
  clamp,
}: {
  keepers: LivePlayer[];
  saves: Record<string, number>;
  /** Rascunho local (edição): recebe um atualizador, para toques rápidos seguidos somarem todos. */
  onChange?: (update: (prev: Record<string, number>) => Record<string, number>) => void;
  /** Ao vivo: cada toque grava no servidor na hora (o valor exibido vem da súmula salva). */
  onAdjust?: (goalkeeperProfileId: string, delta: number) => void;
  disabled?: boolean;
  colorOf: (teamId: string) => string;
  /** Classe do ponto da cor do time (ex.: "bg-team-green"). Sem ela, o selo fica sem o ponto. */
  swatchOf?: (teamId: string) => string | undefined;
  clamp: (n: number) => number;
}) {
  const adjust = (id: string, delta: number) => {
    if (onAdjust) onAdjust(id, delta);
    else onChange?.((prev) => ({ ...prev, [id]: clamp((prev[id] ?? 0) + delta) }));
  };
  const btn = `grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line-control bg-subtle text-fg hover:bg-raised disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
  return (
    <section className="flex flex-col gap-3 rounded-card border border-line-subtle bg-card p-4">
      <h2 className="flex items-center gap-2 text-body-strong text-fg">
        <Icon name="sports_handball" size={20} className="text-fg-brand" />
        Goleiro defendeu pênalti?
      </h2>
      {keepers.length === 0 ? (
        <p className="text-body text-fg-secondary">Nenhum goleiro marcado nessas cores. Ajuste “atuou no gol” na presença.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {keepers.map((k) => {
            const n = saves[k.playerProfileId] ?? 0;
            const name = playerDisplayName(k.displayName);
            const swatch = swatchOf?.(k.teamId);
            return (
              <div key={k.playerProfileId} className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="min-w-0 break-words text-body text-fg">{name}</span>
                  <span className="inline-flex shrink-0 items-center">
                    <span
                      aria-hidden="true"
                      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${swatch ?? "bg-raised ring-1 ring-line-control"}`}
                    />
                    <span className="sr-only">{colorOf(k.teamId)}</span>
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    className={btn}
                    aria-label={`Tirar uma defesa de pênalti de ${name}`}
                    disabled={disabled || n <= 0}
                    onClick={() => adjust(k.playerProfileId, -1)}
                  >
                    <Icon name="remove" size={20} />
                  </button>
                  <span className="w-6 text-center font-display text-display-stat tabular-nums text-fg" aria-live="polite" aria-label={`${n} defesas de ${name}`}>
                    {n}
                  </span>
                  <button
                    type="button"
                    className={`${btn} text-fg-brand`}
                    aria-label={`Mais uma defesa de pênalti de ${name}`}
                    disabled={disabled || n >= MAX_SAVES_PER_GAME}
                    onClick={() => adjust(k.playerProfileId, 1)}
                  >
                    <Icon name="add" size={20} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
