import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { AgentRunRow } from "@fouine/shared";
import { AgentChip, StatusPill } from "@/components/status";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

// Run lists below sm (Running now, Needs you). RunRow keeps its 6.5rem status cell, its time cell and
// an 80px action cell at every width, which leaves a 375px phone ~50px for the
// repo name. This stacks instead: status and identity on one line, title and
// error under it, time (over a 44px Retry, when there is one) on the right.
// ponytail: phone-only stand-in until RunRow grows a stacked layout below sm;
// then this file goes and the Inbox uses RunList at every width.

export function CompactRuns<T extends AgentRunRow>({
  runs,
  actionFor,
  className,
}: {
  runs: T[];
  actionFor?: (r: T) => ReactNode;
  /** Divider colour to match the panel's tone. */
  className?: string;
}) {
  return (
    <ul className={cn("divide-y sm:hidden", className)}>
      {runs.map((r) => {
        const errorLine = r.error?.split("\n")[0];
        return (
          <li key={r.id} className="flex items-center gap-3 py-row pr-gutter">
            <Link
              to="/runs/$id"
              params={{ id: String(r.id) }}
              className="min-w-0 flex-1 space-y-0.5 py-0.5 pl-gutter outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span className="flex min-w-0 items-center gap-2">
                <StatusPill status={r.status} size="sm" />
                <span className="flex min-w-0 items-baseline font-mono text-row text-zinc-200">
                  <span className="truncate">{r.repo_full_name}</span>
                  {r.pr_number > 0 && <span className="shrink-0 text-zinc-400">#{r.pr_number}</span>}
                </span>
              </span>
              <span className="flex min-w-0 items-center gap-2">
                <AgentChip agent={r.agent} />
                {r.title && <span className="truncate text-label text-zinc-500">{r.title}</span>}
              </span>
              {errorLine && <span className="block truncate font-mono text-label text-red-300/80">{errorLine}</span>}
            </Link>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <time
                dateTime={new Date(r.created_at * 1000).toISOString()}
                className="text-meta tabular-nums text-zinc-500"
              >
                {timeAgo(r.created_at)}
              </time>
              {actionFor?.(r)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
