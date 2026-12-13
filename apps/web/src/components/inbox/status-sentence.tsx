import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { InboxResponse } from "@/lib/api";
import type { ReviewsSearch } from "@/lib/reviews-search";
import type { StatsSearch } from "@/lib/stats-search";
import { formatSeconds, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

// The Inbox's page header: the state of the instance as one line of prose,
// read like CLI output instead of a grid of tiles.
//
//   3 running · 1 needs you
//   24h  6 runs · 83% ok · $0.70 · p95 8m 57s
//
// Every number links to the view that explains it. Colour is reserved: ember
// only on the running count (live work), red only on the needs-you count.
// When nothing is running and nothing waits, it says so in plain words.

type Tone = "running" | "alarm" | "plain";

const TONE: Record<Tone, string> = {
  running: "text-ember-300 decoration-ember-700",
  alarm: "text-red-300 decoration-red-800",
  plain: "text-zinc-100 decoration-zinc-600",
};

function Fragment({
  to,
  search,
  tone = "plain",
  children,
}: {
  to: "/runs" | "/insights/stats";
  search: ReviewsSearch | StatsSearch;
  tone?: Tone;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      search={search}
      className={cn(
        "rounded-sm font-medium tabular-nums underline-offset-[5px] transition-colors hover:underline focus-ring",
        TONE[tone],
      )}
    >
      {children}
    </Link>
  );
}

const Sep = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn("px-2 text-zinc-700", className)}>
    ·
  </span>
);

/** Sentence-case cost: two decimals, and never a misleading $0.00 for a real spend. */
function cost(n: number): string {
  if (n === 0) return "$0";
  if (n < 0.01) return "<$0.01";
  return `$${n.toFixed(2)}`;
}

export function StatusSentence({ inbox, lastRunAt }: { inbox: InboxResponse; lastRunAt: number | null }) {
  const running = inbox.active.filter((r) => r.status === "running").length;
  const queued = inbox.active.length - running;
  const needs = inbox.needsYou.length;
  const h = inbox.health;

  const now: ReactNode[] = [];
  if (running > 0)
    now.push(
      <span>
        <span aria-hidden className="mr-2 inline-block size-1.5 rounded-full bg-status-running pulse-running align-middle" />
        <Fragment to="/runs" search={{ status: "running" }} tone="running">
          {running} running
        </Fragment>
      </span>,
    );
  if (queued > 0)
    now.push(
      <Fragment to="/runs" search={{ status: "pending" }}>
        {queued} queued
      </Fragment>,
    );
  if (needs > 0)
    now.push(
      // Needs you holds failed and stuck runs; no Runs filter matches both,
      // so this jumps to the section below rather than to /runs?status=failed.
      <a
        href="#needs-you"
        className={cn(
          "rounded-sm font-medium tabular-nums underline-offset-[5px] transition-colors hover:underline focus-ring",
          TONE.alarm,
        )}
      >
        {needs} need{needs === 1 ? "s" : ""} you
      </a>,
    );

  const calm = now.length === 0;
  if (!calm && needs === 0) now.push(<span className="text-zinc-500">nothing needs you</span>);
  if (!calm && inbox.active.length === 0) now.unshift(<span className="text-zinc-500">Nothing running</span>);

  const day: ReactNode[] =
    h.runs === 0
      ? [<span className="text-zinc-500">no runs</span>]
      : [
          <Fragment to="/runs" search={{ range: "24h" }}>
            {h.runs} run{h.runs === 1 ? "" : "s"}
          </Fragment>,
          h.success_rate != null && (
            <span>
              <Fragment to="/runs" search={{ range: "24h", status: h.failed > 0 ? "failed" : "completed" }}>
                {Math.round(h.success_rate * 100)}%
              </Fragment>{" "}
              ok
            </span>
          ),
          <Fragment to="/insights/stats" search={{ range: "24h" }}>
            {cost(h.cost)}
          </Fragment>,
          h.p95_duration != null && (
            <span>
              p95{" "}
              <Fragment to="/insights/stats" search={{ range: "24h" }}>
                {formatSeconds(h.p95_duration)}
              </Fragment>
            </span>
          ),
        ].filter(Boolean);

  return (
    // One sentence, two clauses: what's happening now, then the last 24h.
    // On a phone the 24h clause takes its own line instead of wrapping mid-way.
    <p aria-live="polite" className="text-title font-normal tracking-tight text-zinc-400 text-pretty">
      <span>
        {calm ? (
          <span>
            <span className="text-zinc-100">All quiet.</span>{" "}
            {lastRunAt != null ? (
              <>
                Last run <span className="tabular-nums">{timeAgo(lastRunAt)}</span>.
              </>
            ) : (
              "No runs yet."
            )}
          </span>
        ) : (
          join(now)
        )}
      </span>
      <Sep className="hidden sm:inline" />
      <span className="mt-1 block text-body sm:mt-0 sm:inline sm:text-title">
        <span className="mr-2 text-zinc-500">24h</span>
        {join(day)}
      </span>
    </p>
  );
}

function join(parts: ReactNode[]): ReactNode {
  return parts.map((p, i) => (
    <span key={i} className="whitespace-nowrap">
      {i > 0 && <Sep />}
      {p}
    </span>
  ));
}
