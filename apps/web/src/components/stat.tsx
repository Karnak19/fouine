import { Children, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// One cell of a KPI strip: uppercase label over a big tabular-nums value.
// null value renders a skeleton; accent/pulse mark a live/running stat.
export function Stat({
  label,
  value,
  sub,
  accent,
  pulse,
  danger,
  title,
}: {
  label: string;
  value: string | null;
  sub?: string;
  accent?: boolean;
  pulse?: boolean;
  // Same red the failed badge uses — for a KPI that reads as a problem
  // (e.g. success rate dropping), not just a running/idle state.
  danger?: boolean;
  title?: string;
}) {
  return (
    <div className="px-gutter py-3.5" title={title}>
      {/* Fixed label height: a pulse dot or a wrapped label can't push one
          value lower than its neighbours. */}
      <div className="flex h-4 items-center gap-1.5 truncate text-meta font-medium uppercase tracking-wide text-zinc-500">
        {pulse && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-status-running pulse-running" />}
        {label}
      </div>
      {value == null ? (
        <div className="mt-1.5 h-7 w-12 rounded bg-zinc-800/70 animate-pulse motion-reduce:animate-none" />
      ) : (
        <div
          className={cn(
            "mt-1 text-headline font-semibold tabular-nums",
            danger ? "text-red-300" : accent ? "text-ember-300" : "text-zinc-100",
          )}
        >
          {value}
        </div>
      )}
      {sub && <div className="truncate text-label text-zinc-500 tabular-nums">{sub}</div>}
    </div>
  );
}

const COLS: Record<number, string> = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-4",
  5: "sm:grid-cols-3 lg:grid-cols-5",
  6: "sm:grid-cols-3 lg:grid-cols-6",
};

/**
 * Sibling stats in ONE divided container (the One Container Rule), never a row
 * of cards. Two columns on a phone, `cols` from sm up. Each cell draws a
 * hairline on its right and bottom edge (a 1px offset box-shadow, not
 * elevation); the container clips the ones that land on its own border, so the
 * grid reads as divided however the cells wrap, and a short last row leaves
 * plain surface rather than a grey hole. A lone last cell spans the row on a
 * phone.
 */
export function StatStrip({ children, cols, className }: { children: ReactNode; cols?: 2 | 3 | 4 | 5 | 6; className?: string }) {
  const n = cols ?? Math.min(6, Math.max(2, Children.toArray(children).length));
  return (
    <div
      className={cn(
        "grid grid-cols-2 overflow-hidden rounded-lg border border-zinc-800 bg-surface",
        "[&>*]:shadow-[1px_0_0_var(--color-zinc-800),0_1px_0_var(--color-zinc-800)]",
        "[&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1",
        COLS[n],
        className,
      )}
    >
      {children}
    </div>
  );
}
