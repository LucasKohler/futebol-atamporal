import type { ReactNode } from "react";

/** Posição com empate: "1º". */
export function ordinal(position: number) {
  return `${position}º`;
}

const MEDAL: Record<number, string> = { 1: "text-podium-gold", 2: "text-podium-silver", 3: "text-podium-bronze" };

/**
 * Linha de lista/ranking: posição, nome (quebra linha, nunca corta), selo "Você" e valor alinhado à direita em dourado.
 * O líder (`leader`) ganha faixa dourada à esquerda e degradê suave.
 */
export function RankRow({
  position,
  name,
  value,
  detail,
  leader = false,
  isMe = false,
  leading,
}: {
  position: number;
  name: string;
  value: ReactNode;
  detail?: ReactNode;
  leader?: boolean;
  isMe?: boolean;
  /** Marcador opcional antes do nome (ex.: ponto da cor do time). */
  leading?: ReactNode;
}) {
  return (
    <li
      data-leader={leader || undefined}
      className={[
        "flex items-center gap-3 rounded-control px-3 py-3",
        leader ? "border-l-4 border-l-action bg-gradient-to-r from-selected to-card" : "bg-card",
      ].join(" ")}
    >
      <span className={["w-8 shrink-0 font-display text-display-card", MEDAL[position] ?? "text-fg-muted"].join(" ")}>{ordinal(position)}</span>
      {leading}
      <span className="min-w-0 flex-1 break-words text-body-strong text-fg">
        {name}
        {isMe ? <span className="ml-2 rounded-badge bg-selected px-1.5 py-0.5 text-label text-fg-brand">Você</span> : null}
        {detail ? <span className="block text-caption text-fg-muted">{detail}</span> : null}
      </span>
      <span className="shrink-0 text-right font-display text-display-card text-fg-brand">{value}</span>
    </li>
  );
}
