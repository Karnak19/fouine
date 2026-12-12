import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import type { ProducedRow } from "@fouine/shared";
import { AgentChip } from "@/components/status";
import { STATUS_COL } from "@/components/run-row";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

// What the agents shipped: one row per thing produced, not per run. Cells in a
// fixed order so the edges line up down the list:
//
//   agent · repo#n / title · output ↗ · blocking · time
//
// The row links to the run; the output cell links out to GitHub (a separate
// anchor, never nested). Below sm the agent chip moves under the identity, the
// blocking count under the time, and the output shrinks to a 44px icon target.

const CELL = "shrink-0 text-label tabular-nums text-zinc-500";
const DASH = <span className="text-zinc-700">—</span>;

/** The thing a run produced, as a noun with its number, and where it lives. */
function outputOf(r: ProducedRow): { label: string; href: string } | null {
  const gh = `https://github.com/${r.repo_full_name}`;
  switch (r.agent) {
    case "implement":
      return r.output_number != null && r.output_url ? { label: `PR #${r.output_number}`, href: r.output_url } : null;
    case "improve":
      return r.output_number != null && r.output_url
        ? { label: `Proposal #${r.output_number}`, href: r.output_url }
        : null;
    case "refine":
      return r.pr_number > 0 ? { label: `Issue #${r.pr_number}`, href: `${gh}/issues/${r.pr_number}` } : null;
    case "review":
      return r.pr_number > 0 ? { label: "Review", href: `${gh}/pull/${r.pr_number}` } : null;
  }
}

function firstLine(s: string | null): string | null {
  const line = s?.split("\n").find((l) => l.trim())?.replace(/^#+\s*/, "");
  return line?.trim() || null;
}

export function ProducedList({ rows }: { rows: ProducedRow[] }) {
  return (
    <ul className="divide-y divide-zinc-800/70">
      {rows.map((r) => (
        <ProducedItem key={r.id} r={r} />
      ))}
    </ul>
  );
}

function ProducedItem({ r }: { r: ProducedRow }) {
  const out = outputOf(r);
  const title = r.title ?? firstLine(r.summary);
  const at = r.completed_at ?? r.created_at;

  return (
    <li className="group flex items-center transition-colors hover:bg-zinc-800/40 has-[a:focus-visible]:bg-zinc-800/60">
      <Link
        to="/runs/$id"
        params={{ id: String(r.id) }}
        className="flex min-w-0 flex-1 items-center gap-3 py-row pl-gutter outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {/* RunRow's status cell width, so identities line up with the panels above. */}
        <span className={cn(STATUS_COL, "hidden shrink-0 sm:block")}>
          <AgentChip agent={r.agent} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-baseline font-mono text-row text-zinc-200">
            <span className="truncate">{r.repo_full_name}</span>
            {r.pr_number > 0 && <span className="shrink-0 text-zinc-400">#{r.pr_number}</span>}
          </span>
          <span className="flex min-w-0 items-center gap-2">
            <AgentChip agent={r.agent} className="sm:hidden" />
            {title && <span className="truncate text-label text-zinc-500">{title}</span>}
          </span>
        </span>
      </Link>

      <span className="flex shrink-0 items-center gap-3 pr-gutter pl-3">
        {out ? (
          <a
            href={out.href}
            target="_blank"
            rel="noreferrer"
            aria-label={`${out.label} on GitHub`}
            className={cn(
              "inline-flex items-center justify-center gap-1 rounded text-label tabular-nums text-zinc-300 transition-colors hover:text-ember-300 focus-ring",
              "size-11 -my-2 sm:my-0 sm:size-auto sm:w-28 sm:justify-start",
            )}
          >
            <span className="hidden truncate sm:inline">{out.label}</span>
            <ArrowUpRight size={13} aria-hidden className="shrink-0 text-zinc-500 group-hover:text-zinc-400" />
          </a>
        ) : (
          // Same footprint as the link, so the time column stays aligned.
          <span className={cn(CELL, "size-11 -my-2 sm:my-0 sm:size-auto sm:w-28")}>
            <span className="hidden sm:inline">{DASH}</span>
          </span>
        )}
        <span className={cn(CELL, "hidden w-20 text-right sm:block")}>
          {r.blocking > 0 ? <span className="text-red-300/90">{r.blocking} blocking</span> : DASH}
        </span>
        <span className="flex w-14 shrink-0 flex-col items-end">
          <time
            dateTime={new Date(at * 1000).toISOString()}
            title={new Date(at * 1000).toLocaleString()}
            className={cn(CELL, "text-right")}
          >
            {timeAgo(at)}
          </time>
          {r.blocking > 0 && (
            <span className="text-meta tabular-nums whitespace-nowrap text-red-300/90 sm:hidden">{r.blocking} blocking</span>
          )}
        </span>
      </span>
    </li>
  );
}
