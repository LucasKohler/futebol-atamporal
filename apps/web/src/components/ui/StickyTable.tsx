import type { ReactNode } from "react";

export type Column<Row> = { key: string; header: string; cell: (row: Row) => ReactNode; numeric?: boolean };

/**
 * Tabela de colunas curtas (Cor, J, V, VP, D, SG, G). Se não couber, rola na horizontal com a primeira coluna fixa.
 */
export function StickyTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
}: {
  caption: string;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
}) {
  return (
    <div className="-mx-4 overflow-x-auto px-4" role="region" aria-label={caption} tabIndex={0}>
      <table className="w-full min-w-max border-separate border-spacing-0 text-body">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th
                key={c.key}
                scope="col"
                className={[
                  "border-b border-line-subtle px-2 py-2 text-overline uppercase text-fg-muted",
                  c.numeric ? "text-right" : "text-left",
                  i === 0 ? "sticky left-0 z-10 bg-card" : "",
                ].join(" ")}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)}>
              {columns.map((c, i) =>
                i === 0 ? (
                  <th key={c.key} scope="row" className="sticky left-0 z-10 border-b border-line-subtle bg-card px-2 py-2 text-left font-semibold text-fg">
                    {c.cell(r)}
                  </th>
                ) : (
                  <td key={c.key} className={["border-b border-line-subtle px-2 py-2 tabular-nums text-fg-secondary", c.numeric ? "text-right" : ""].join(" ")}>
                    {c.cell(r)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
