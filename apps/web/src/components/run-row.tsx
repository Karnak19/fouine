import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { duration, formatCost, timeAgo } from "@/lib/format";
import { useListNavigation, type ListItemProps } from "@/lib/hotkeys";
import { AgentChip, StatusDot, StatusPill } from "@/components/status";

// One run row for every list of runs: dashboard activity, needs-you, agents,
// a PR's timeline, the reviews page. Fixed-width cells in a fixed order, so
// every row on a page shares the same column edges:
//
//   status · repo#PR / title · agent · model · cost · duration · time · action
//
// Columns drop by breakpoint (model < lg, cost and duration < md). Below sm the
// row stacks instead of squeezing: a status dot and the title on one line,
// then repo#PR · agent · time as a meta line, and the action column goes
// (phones retry from the run page). A missing model or duration renders a
// quiet dash in its cell instead of collapsing it, which is what keeps the
// edges aligned; a missing cost leaves its cell empty.

/** What a row needs. A `ReviewRow` from @fouine/shared satisfies it as-is. */
export interface RunRowData {
  id: number;
  repo_full_name: string;
  pr_number: number;
  title: string | null;
  status: string;
  trigger: string | null;
  model: string | null;
  /** Set when a fallback model finished the run; shown instead of `model`. */
  finished_model?: string | null;
  cost: number | null;
  error?: string | null;
  created_at: number;
  completed_at: number | null;
}

export type RunColumn = "agent" | "model" | "cost" | "duration";

/** Search params for the run link, e.g. `{ from: "/" }` so the run page's Back returns here. */
export type RunLinkSearch = Record<string, string | number | undefined>;

/** Width of the status cell; other lists (Produced) use it to line up with run lists. */
export const STATUS_COL = "w-[6rem]";

const CELL = "shrink-0 text-label tabular-nums text-zinc-500";
const DASH = <span className="text-zinc-700">—</span>;

export function RunRow({
  run,
  href,
  search,
  action,
  active,
  hide,
  showError,
  itemProps,
}: {
  run: RunRowData;
  /** Where the row goes, e.g. `/runs/${run.id}`. */
  href: string;
  /** Search params on that link — `{ from: "/repos/o/n" }` gives the run page its Back target. */
  search?: RunLinkSearch;
  /** Inline action, right edge, outside the link (a Retry or Stop button). Hidden below sm. */
  action?: ReactNode;
  /** Keyboard selection highlight (RunList sets it). */
  active?: boolean;
  /** Columns to leave out entirely, e.g. ["agent"] on a per-agent page. */
  hide?: RunColumn[];
  /** Put the first line of `error` under the title (needs-you lists). */
  showError?: boolean;
  /** From useListNavigation's getItemProps; RunList passes it. */
  itemProps?: ListItemProps;
}) {
  const shown = (c: RunColumn) => !hide?.includes(c);
  const model = run.finished_model ?? run.model;
  const cost = formatCost(run.cost);
  const errorLine = showError ? run.error?.split("\n")[0] : null;
  const created = new Date(run.created_at * 1000);

  const identity = (
    // Repo truncates first; the #number always stays.
    <span className="flex min-w-0 items-baseline font-mono">
      <span className="truncate">{run.repo_full_name}</span>
      {run.pr_number > 0 && <span className="shrink-0 text-zinc-400">#{run.pr_number}</span>}
    </span>
  );
  const time = (
    <time dateTime={created.toISOString()} title={created.toLocaleString()} className="shrink-0 whitespace-nowrap tabular-nums">
      {timeAgo(run.created_at)}
    </time>
  );

  return (
    <li
      {...itemProps}
      className={cn(
        "group flex items-center transition-colors hover:bg-zinc-800/40",
        "has-[a:focus-visible]:bg-zinc-800/60 data-[active]:bg-zinc-800/60",
        active && "bg-zinc-800/60",
      )}
    >
      <Link
        to={href}
        search={search}
        // The row itself is the focus target; the highlight is the fill, and the
        // inset ring keeps it visible without overflowing the panel's clip.
        className="flex min-w-0 flex-1 items-center gap-3 px-gutter py-row outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {/* Phone: dot + title, then repo#PR · agent · time. */}
        <span className="min-w-0 flex-1 space-y-0.5 sm:hidden">
          <span className="flex min-w-0 items-center gap-2 text-row text-zinc-200">
            <StatusDot status={run.status} />
            {run.title ? <span className="truncate">{run.title}</span> : identity}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 pl-3.5 text-label text-zinc-500">
            {run.title && <span className="min-w-0 text-zinc-400">{identity}</span>}
            {shown("agent") && <AgentChip trigger={run.trigger} className="shrink-0" />}
            <span className="ml-auto pl-1.5">{time}</span>
          </span>
          {errorLine && <span className="block truncate pl-3.5 font-mono text-label text-red-300/80">{errorLine}</span>}
        </span>

        {/* sm and up: one line of fixed cells. */}
        <span className={cn(STATUS_COL, "hidden shrink-0 sm:block")}>
          <StatusPill status={run.status} />
        </span>

        <span className="hidden min-w-0 flex-1 sm:block">
          <span className="block text-row text-zinc-200">{identity}</span>
          {run.title && <span className="block truncate text-label text-zinc-500">{run.title}</span>}
          {errorLine && <span className="block truncate font-mono text-label text-red-300/80">{errorLine}</span>}
        </span>

        {shown("agent") && (
          <span className="hidden w-24 shrink-0 sm:block">
            <AgentChip trigger={run.trigger} />
          </span>
        )}
        {shown("model") && (
          <span className={cn(CELL, "hidden w-40 truncate lg:block")} title={model ?? undefined}>
            {model ?? DASH}
          </span>
        )}
        {shown("cost") && <span className={cn(CELL, "hidden w-16 text-right md:block")}>{cost}</span>}
        {shown("duration") && (
          <span className={cn(CELL, "hidden w-14 text-right whitespace-nowrap md:block")}>
            {run.status === "pending" || run.status === "skipped" ? DASH : <RunDuration start={run.created_at} end={run.completed_at} />}
          </span>
        )}
        <span className={cn(CELL, "hidden w-16 text-right sm:block")}>{time}</span>
      </Link>
      {action !== undefined && <div className="hidden w-20 shrink-0 justify-end pr-gutter sm:flex">{action}</div>}
    </li>
  );
}

/** Elapsed time; ticks every second while the run has no end. */
function RunDuration({ start, end }: { start: number; end: number | null }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (end != null) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [end]);
  return <>{duration(start, end)}</>;
}

/**
 * A keyboard-navigable list of RunRows: j/k or ↓/↑ to select, Enter to open,
 * `r` to retry the selected run (only if `onRetry` is given and the run
 * failed). Wrap it in a <Panel> — it draws rows and dividers, not the border.
 */
export function RunList<T extends RunRowData>({
  runs,
  hrefFor = (r) => `/runs/${r.id}`,
  search,
  actionFor,
  onRetry,
  canRetry = (r) => r.status === "failed",
  hide,
  showError,
  keyboard = true,
  className,
}: {
  runs: T[];
  hrefFor?: (run: T) => string;
  /** Search params on every row's link (and on Enter), e.g. `{ from: "/" }` for the run page's Back. */
  search?: RunLinkSearch;
  /** Per-row inline action. Return null for rows without one — the column stays reserved (sm and up; phones have none). */
  actionFor?: (run: T) => ReactNode;
  onRetry?: (run: T) => void;
  canRetry?: (run: T) => boolean;
  hide?: RunColumn[];
  showError?: boolean;
  /** Off when another list on the same page owns j/k. Only one list should listen. */
  keyboard?: boolean;
  className?: string;
}) {
  const navigate = useNavigate();
  const nav = useListNavigation(runs, {
    enabled: keyboard,
    getKey: (r) => r.id,
    onOpen: (r) => void navigate({ to: hrefFor(r), search }),
    onRetry: onRetry
      ? (r) => {
          if (canRetry(r)) onRetry(r);
        }
      : undefined,
  });

  return (
    <ul className={cn("divide-y divide-zinc-800/70", className)}>
      {runs.map((r, i) => (
        <RunRow
          key={r.id}
          run={r}
          href={hrefFor(r)}
          search={search}
          hide={hide}
          showError={showError}
          action={actionFor ? (actionFor(r) ?? null) : undefined}
          itemProps={nav.getItemProps(i)}
        />
      ))}
    </ul>
  );
}
