import type { ComponentPropsWithoutRef, ReactNode } from "react";

/** Posição com empate: "1º". */
export function ordinal(position: number) {
  return `${position}º`;
}

const MEDAL: Record<number, string> = { 1: "text-podium-gold", 2: "text-podium-silver", 3: "text-podium-bronze" };

/**
 * Contêiner de ranking: bloco `surface-subtle` com divisórias entre as linhas e cantos arredondados.
 * As linhas (`RankRow`) ficam soltas dentro dele, sem espaçamento externo.
 */
export function RankList({ children, className, ...rest }: { children: ReactNode } & Omit<ComponentPropsWithoutRef<"ol">, "children">) {
  return (
    <ol
      className={["flex flex-col divide-y divide-line-subtle overflow-hidden rounded-control border border-line-subtle bg-subtle", className ?? ""].join(" ")}
      {...rest}
    >
      {children}
    </ol>
  );
}

/**
 * Linha de lista/ranking: posição em Barlow itálico, nome (quebra linha, nunca corta), selo "Você" e
 * valor alinhado à direita em dourado. O líder (`leader`) ganha faixa dourada à esquerda e fundo selecionado.
 * Use dentro de `RankList` para o contêiner `surface-subtle` com divisórias.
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
      className={["flex min-h-touch items-center gap-3 px-3 py-2", leader ? "border-l-2 border-l-action bg-selected" : ""].join(" ")}
    >
      <span className={["w-6 shrink-0 font-display text-subtitle italic tabular-nums", MEDAL[position] ?? "text-fg-muted"].join(" ")}>{ordinal(position)}</span>
      {leading}
      <span className="min-w-0 flex-1 break-words text-body-strong text-fg">
        {name}
        {isMe ? (
          <span className="ml-2 inline-flex items-center rounded-full border border-[color:var(--brand-deep)] bg-selected px-2 py-0.5 align-middle text-overline uppercase text-fg-brand">
            Você
          </span>
        ) : null}
        {detail ? <span className="block text-caption text-fg-muted">{detail}</span> : null}
      </span>
      <span className={["shrink-0 text-right font-display tabular-nums text-fg-brand", leader ? "text-display-stat" : "text-display-card"].join(" ")}>
        {value}
      </span>
    </li>
  );
}
