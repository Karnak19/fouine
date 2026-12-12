import { Link } from "@tanstack/react-router";
import { ArrowUpRight, ScrollText } from "lucide-react";
import type { ProposalRow } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { EmptyState, ErrorState, RowSkeleton } from "@/components/empty-state";
import { Panel } from "@/components/panel";

// What the improver proposed for REVIEW.md: one row per proposal PR, newest
// first. Completed improver runs that proposed nothing are folded into a
// count under the list instead of padding it with empty rows.

export function Proposals({
  rows,
  isError,
  error,
  onRetry,
}: {
  rows: ProposalRow[] | undefined;
  isError: boolean;
  error: Error | null;
  onRetry: () => void;
}) {
  const proposed = rows?.filter((r) => r.output_number != null || r.summary) ?? [];
  const silent = (rows?.length ?? 0) - proposed.length;

  return (
    <Panel
      label="Improver proposals"
      count={rows ? proposed.length : undefined}
      actions={
        <Link
          to="/runs"
          search={{ agent: "improve" }}
          className="rounded-sm text-zinc-500 transition-colors hover:text-zinc-200 focus-ring"
        >
          Improver runs
        </Link>
      }
    >
      {isError && !rows ? (
        <ErrorState
          framed={false}
          title="Couldn't load proposals"
          cause={error ?? undefined}
          remedy="Check the server is running, then retry."
          onRetry={onRetry}
        />
      ) : !rows ? (
        <RowSkeleton rows={3} />
      ) : proposed.length === 0 ? (
        <EmptyState
          framed={false}
          compact
          icon={ScrollText}
          title="No proposals in this range"
          hint={
            silent > 0
              ? `The improver ran ${silent} time${silent === 1 ? "" : "s"} and found nothing worth changing in REVIEW.md.`
              : "The improver revisits each repo on its own schedule and opens a pull request when REVIEW.md should change."
          }
        />
      ) : (
        <>
          <ul className="divide-y divide-zinc-800/70">
            {proposed.map((p) => (
              <ProposalItem key={p.id} p={p} />
            ))}
          </ul>
          {silent > 0 && (
            <p className="border-t border-zinc-800/70 px-gutter py-2 text-label text-zinc-500 tabular-nums">
              {silent} more improver run{silent === 1 ? "" : "s"} proposed nothing.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

function ProposalItem({ p }: { p: ProposalRow }) {
  // The PR body opens with the improver's one-line gist; the rest is detail.
  const [first, ...rest] = (p.summary ?? "").trim().split("\n").filter((l) => l.trim());
  return (
    <li className="px-gutter py-row transition-colors hover:bg-zinc-800/40">
      <div className="flex min-w-0 items-baseline gap-3">
        <Link
          to="/runs/$id"
          params={{ id: String(p.id) }}
          className="min-w-0 flex-1 truncate rounded-sm font-mono text-row text-zinc-200 hover:text-zinc-50 focus-ring"
          title="Open the improver run"
        >
          {p.repo_full_name}
        </Link>
        {p.output_number != null && p.output_url ? (
          <a
            href={p.output_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-sm font-mono text-label text-ember-300 tabular-nums hover:text-ember-200 focus-ring"
            title="Open the proposal on GitHub"
          >
            #{p.output_number}
            <ArrowUpRight size={12} aria-hidden />
          </a>
        ) : (
          <span className="shrink-0 text-label text-zinc-700">—</span>
        )}
        <time
          dateTime={new Date(p.created_at * 1000).toISOString()}
          title={new Date(p.created_at * 1000).toLocaleString()}
          className="w-16 shrink-0 text-right text-label text-zinc-500 tabular-nums"
        >
          {timeAgo(p.created_at)}
        </time>
      </div>
      <p className="mt-0.5 line-clamp-2 max-w-[80ch] text-label text-zinc-400 text-pretty">
        {first ?? <span className="text-zinc-600">No summary recorded</span>}
        {rest.length > 0 && <span className="text-zinc-500"> {rest.join(" ")}</span>}
      </p>
    </li>
  );
}
