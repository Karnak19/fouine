import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// A thin, opinionated layer over ui/table for every tabular screen (repos,
// stats breakdowns, top costs). What it settles once:
//   - numeric columns are right-aligned and tabular, header included;
//   - row rhythm is px-gutter py-row, text-row, same as RunRow;
//   - below `sm` the table becomes stacked rows (primary column as the
//     heading, the rest as label/value pairs) instead of a sideways scroll;
//   - a sticky header is opt-in (it needs an opaque background, so it's off
//     inside panels that don't scroll).
// Put it inside a <Panel>; it draws no outer border.

export interface DataColumn<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Right-aligned, tabular-nums. Costs, counts, durations, percentages. */
  numeric?: boolean;
  /** The row's identity — heads the stacked mobile row. Default: the first column. */
  primary?: boolean;
  /** Hide from this breakpoint down in the table (the stacked view keeps it). */
  hideBelow?: "md" | "lg";
  /** Width/truncation for the cell, e.g. "w-24" or "max-w-64 truncate". */
  className?: string;
}

const HIDE = { md: "hidden md:table-cell", lg: "hidden lg:table-cell" } as const;

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  stickyHeader,
  caption,
  className,
}: {
  columns: DataColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  /** Whole-row click. Keep a real link in the primary cell too, for keyboard and middle-click. */
  onRowClick?: (row: T) => void;
  stickyHeader?: boolean;
  /** Screen-reader caption. */
  caption?: string;
  className?: string;
}) {
  const primary = columns.find((c) => c.primary) ?? columns[0];
  const rest = columns.filter((c) => c !== primary);

  return (
    <div className={cn("min-w-0", className)}>
      <Table className="hidden text-row sm:table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <TableHeader className={cn(stickyHeader ? "bg-surface backdrop-blur-none" : "static bg-transparent backdrop-blur-none")}>
          <TableRow className="border-zinc-800 hover:bg-transparent">
            {columns.map((c) => (
              <TableHead
                key={c.key}
                className={cn(
                  "h-9 px-gutter text-meta font-medium uppercase tracking-wide whitespace-nowrap text-zinc-500",
                  c.numeric && "text-right",
                  c.hideBelow && HIDE[c.hideBelow],
                )}
              >
                {c.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow
              key={rowKey(r)}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={cn("border-zinc-800/70 hover:bg-zinc-800/40", onRowClick && "cursor-pointer")}
            >
              {columns.map((c) => (
                <TableCell
                  key={c.key}
                  className={cn(
                    "px-gutter py-row",
                    c === primary ? "text-zinc-200" : "text-zinc-400",
                    c.numeric && "text-right tabular-nums",
                    c.hideBelow && HIDE[c.hideBelow],
                    c.className,
                  )}
                >
                  {c.cell(r)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {/* Phone: one stacked block per row. */}
      <ul className="divide-y divide-zinc-800/70 sm:hidden">
        {rows.map((r) => (
          <li
            key={rowKey(r)}
            onClick={onRowClick ? () => onRowClick(r) : undefined}
            className={cn("space-y-1.5 px-gutter py-row", onRowClick && "cursor-pointer")}
          >
            {primary && <div className="min-w-0 truncate text-row text-zinc-200">{primary.cell(r)}</div>}
            {rest.length > 0 && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-label">
                {rest.map((c) => (
                  <div key={c.key} className="contents">
                    <dt className="text-zinc-500">{c.header}</dt>
                    <dd className={cn("min-w-0 truncate text-right text-zinc-300", c.numeric && "tabular-nums")}>{c.cell(r)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
