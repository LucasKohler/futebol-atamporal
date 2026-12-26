import type { ReactNode } from "react";
import { Avatar } from "./Avatar";
import { YouTag } from "./RankRow";

/** Card único de uma lista de pessoas, com divisórias finas entre as linhas. */
export function PersonList({ children, className, as: Tag = "ol" }: { children: ReactNode; className?: string; as?: "ol" | "ul" }) {
  return <Tag className={["flex flex-col divide-y divide-line-subtle overflow-hidden rounded-card border border-line-subtle bg-card", className ?? ""].join(" ")}>{children}</Tag>;
}

/**
 * Linha de pessoa (refino 12/2026): posição opcional, avatar de iniciais, nome (quebra linha, nunca corta),
 * apoio curto e, à direita, no máximo um selo ou ação.
 */
export function PersonRow({
  name,
  position,
  waiting = false,
  detail,
  isMe = false,
  children,
}: {
  name: string;
  /** "1." na lista, "1º" na fila. */
  position?: string;
  /** Fila: a posição é o dado principal e fica dourada. */
  waiting?: boolean;
  detail?: ReactNode;
  isMe?: boolean;
  /** Selo ou ação à direita. */
  children?: ReactNode;
}) {
  return (
    <li className={`flex min-h-14 items-center gap-3 px-4 py-2 ${isMe ? "bg-selected" : ""}`}>
      {position ? (
        <span className={`w-6 shrink-0 text-right font-display text-subtitle tabular-nums ${waiting ? "text-fg-brand" : "text-fg-muted"}`}>{position}</span>
      ) : null}
      <Avatar name={name} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-body-strong text-fg">
          {name}
          {isMe ? (
            <>
              {" "}
              <YouTag />
            </>
          ) : null}
        </p>
        {detail ? <p className="text-caption text-fg-muted">{detail}</p> : null}
      </div>
      {children ? <div className="flex shrink-0 items-center gap-2">{children}</div> : null}
    </li>
  );
}
