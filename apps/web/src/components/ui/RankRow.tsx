import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { Avatar } from "./Avatar";
import { Meter } from "./Meter";

/** Posição com empate: "1º". */
export function ordinal(position: number) {
  return `${position}º`;
}

const MEDAL: Record<number, string> = { 1: "text-podium-gold", 2: "text-podium-silver", 3: "text-podium-bronze" };

/** Marca discreta de "é você" em listas e pódio. */
export function YouTag() {
  return (
    <span className="inline-flex items-center rounded-full border border-[color:var(--brand-deep)] bg-selected px-2 py-0.5 align-middle text-overline uppercase text-fg-brand">
      Você
    </span>
  );
}

/**
 * Contêiner de ranking: um card só, com divisórias finas entre as linhas. As linhas (`RankRow`) ficam soltas
 * dentro dele. `bare` tira a borda quando a lista já está dentro de um card (ex.: abaixo do pódio).
 */
export function RankList({ children, className, bare = false, ...rest }: { children: ReactNode; bare?: boolean } & Omit<ComponentPropsWithoutRef<"ol">, "children">) {
  return (
    <ol
      className={["flex flex-col divide-y divide-line-subtle", bare ? "" : "overflow-hidden rounded-card border border-line-subtle bg-card", className ?? ""].join(" ")}
      {...rest}
    >
      {children}
    </ol>
  );
}

/**
 * Linha de lista/ranking: posição em Barlow itálico, avatar de iniciais, nome (quebra linha, nunca corta), selo
 * "Você" e valor à direita. Dourado só no líder (`leader`, com faixa à esquerda) e na linha de quem está vendo.
 * `share` (0 a 1) desenha a barra proporcional ao líder.
 */
export function RankRow({
  position,
  name,
  value,
  detail,
  share,
  leader = false,
  isMe = false,
  leading,
}: {
  position: number;
  name: string;
  value: ReactNode;
  detail?: ReactNode;
  share?: number;
  leader?: boolean;
  isMe?: boolean;
  /** Marcador opcional no lugar do avatar (ex.: ponto da cor do time). */
  leading?: ReactNode;
}) {
  const highlight = leader || isMe;
  return (
    <li
      data-leader={leader || undefined}
      className={["flex min-h-14 items-center gap-3 px-4 py-2", leader ? "border-l-2 border-l-action" : "", highlight ? "bg-selected" : ""].join(" ")}
    >
      <span className={["w-6 shrink-0 font-display text-subtitle italic tabular-nums", MEDAL[position] ?? "text-fg-muted"].join(" ")}>{ordinal(position)}</span>
      {leading ?? <Avatar name={name} />}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="break-words text-body-strong text-fg">
          {name}
          {isMe ? (
            <>
              {" "}
              <YouTag />
            </>
          ) : null}
        </span>
        {detail ? <span className="text-caption text-fg-muted">{detail}</span> : null}
        {share !== undefined ? <Meter value={share} max={1} className="!h-1" barClassName={highlight ? "bg-action" : "bg-line-control"} /> : null}
      </span>
      <span className={["shrink-0 text-right font-display text-display-stat tabular-nums", highlight ? "text-fg-brand" : "text-fg"].join(" ")}>{value}</span>
    </li>
  );
}
