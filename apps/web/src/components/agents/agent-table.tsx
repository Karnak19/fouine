import { Link, useNavigate } from "@tanstack/react-router";
import type { AgentStatsRow, ReviewRow, Settings } from "@/lib/api";
import { AGENTS, agentOf, type AgentKind } from "@/lib/agents";
import { formatSeconds, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DataTable, type DataColumn } from "@/components/data-table";
import { StatusDot } from "@/components/status";

// The four agents as one aligned table: who they are, what they're doing now,
// the model they run on, and their numbers over the page's range — same
// columns for all four so the numbers line up and compare.

export const AGENT_ORDER: AgentKind[] = ["review", "refine", "implement", "improve"];

export interface AgentSummary {
  agent: AgentKind;
  runs: number;
  completed: number;
  failed: number;
  running: number;
  pending: number;
  cost: number;
  /** Mean of completed runs; the API has no per-agent median. */
  avgDuration: number | null;
}

/** Roll the per-trigger rows up into the four agents. */
export function summarize(rows: AgentStatsRow[] | undefined): AgentSummary[] {
  const acc = new Map<AgentKind, AgentSummary & { durSum: number; durN: number }>();
  for (const a of AGENT_ORDER) {
    acc.set(a, { agent: a, runs: 0, completed: 0, failed: 0, running: 0, pending: 0, cost: 0, avgDuration: null, durSum: 0, durN: 0 });
  }
  for (const r of rows ?? []) {
    const s = acc.get(agentOf(r.trigger))!;
    // Skipped runs never ran: they don't count as runs here.
    s.runs += r.count - r.skipped;
    s.completed += r.completed;
    s.failed += r.failed;
    s.running += r.running;
    s.pending += r.pending;
    s.cost += r.cost;
    // Weight each trigger's mean by its completed runs (exact for the three
    // single-trigger agents; the reviewer spans several triggers).
    if (r.avg_duration != null && r.completed > 0) {
      s.durSum += r.avg_duration * r.completed;
      s.durN += r.completed;
    }
  }
  return AGENT_ORDER.map((a) => {
    const { durSum, durN, ...s } = acc.get(a)!;
    return { ...s, avgDuration: durN > 0 ? durSum / durN : null };
  });
}

/** The globally configured model for an agent, "" when it inherits. */
export function configuredModel(agent: AgentKind, s: Settings | undefined): string {
  if (!s) return "";
  const review = s.opencode_model ?? "";
  if (agent === "review") return review;
  const own = agent === "refine" ? s.refine_model : agent === "implement" ? s.implement_model : s.improver_model;
  return own || review;
}

function usd(n: number): string {
  if (n === 0) return "$0";
  if (n < 0.01) return "<$0.01";
  return `$${n.toFixed(2)}`;
}

const DASH = <span className="text-zinc-700">—</span>;

export function AgentTable({
  summaries,
  lastRuns,
  settings,
}: {
  summaries: AgentSummary[];
  /** Each agent's newest run (any range), for the current-state cell. */
  lastRuns: Partial<Record<AgentKind, ReviewRow | null>>;
  settings: Settings | undefined;
}) {
  const navigate = useNavigate();

  const columns: DataColumn<AgentSummary>[] = [
    {
      key: "agent",
      header: "Agent",
      primary: true,
      className: "max-w-0 w-full",
      cell: (s) => (
        <Link
          to="/runs"
          search={{ agent: s.agent }}
          onClick={(e) => e.stopPropagation()}
          className="block min-w-0 rounded-sm focus-ring"
        >
          <span className="block text-row font-medium text-zinc-100">{AGENTS[s.agent].name}</span>
          <span className="block truncate text-label text-zinc-500" title={AGENTS[s.agent].description}>
            {AGENTS[s.agent].description}
          </span>
        </Link>
      ),
    },
    {
      key: "state",
      header: "Now",
      className: "w-40 whitespace-nowrap",
      cell: (s) => <AgentState summary={s} last={lastRuns[s.agent]} />,
    },
    {
      key: "model",
      header: "Model",
      hideBelow: "lg",
      className: "w-64 max-w-64 truncate",
      cell: (s) => {
        const configured = configuredModel(s.agent, settings);
        const last = lastRuns[s.agent];
        const model = configured || (last ? (last.finished_model ?? last.model) : null);
        if (!model) return <span className="text-zinc-600">default</span>;
        return (
          <span
            className="font-mono text-label text-zinc-300"
            title={configured ? model : `${model} (from the last run; no model set here)`}
          >
            {model}
          </span>
        );
      },
    },
    {
      key: "runs",
      header: "Runs",
      numeric: true,
      className: "w-16",
      cell: (s) => (s.runs > 0 ? s.runs.toLocaleString() : DASH),
    },
    {
      key: "success",
      header: "Success",
      numeric: true,
      className: "w-20",
      cell: (s) => {
        const settled = s.completed + s.failed;
        if (settled === 0) return DASH;
        const r = s.completed / settled;
        return (
          <span className={cn(r < 0.8 ? "text-red-300" : "text-zinc-200")} title={`${s.completed} of ${settled} settled runs`}>
            {Math.floor(r * 100)}%
          </span>
        );
      },
    },
    {
      key: "cost",
      header: "Cost",
      numeric: true,
      hideBelow: "md",
      className: "w-20",
      cell: (s) => (s.runs > 0 ? usd(s.cost) : DASH),
    },
    {
      key: "duration",
      header: "Avg time",
      numeric: true,
      hideBelow: "md",
      className: "w-24",
      cell: (s) => formatSeconds(s.avgDuration) ?? DASH,
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={summaries}
      rowKey={(s) => s.agent}
      onRowClick={(s) => void navigate({ to: "/runs", search: { agent: s.agent } })}
      caption="Agents"
    />
  );
}

function AgentState({ summary, last }: { summary: AgentSummary; last: ReviewRow | null | undefined }) {
  if (summary.running > 0) {
    return (
      <span className="inline-flex items-center gap-2 text-label text-ember-300 tabular-nums">
        <StatusDot status="running" />
        {summary.running} running
      </span>
    );
  }
  if (last === undefined) return <span className="inline-block h-3.5 w-20 animate-pulse rounded bg-zinc-800/70 motion-reduce:animate-none" />;
  if (last === null) return <span className="text-label text-zinc-600">never run</span>;
  const when = timeAgo(last.completed_at ?? last.created_at);
  if (last.status === "failed") {
    return (
      <Link
        to="/runs/$id"
        params={{ id: String(last.id) }}
        onClick={(e) => e.stopPropagation()}
        className="inline-flex items-center gap-2 rounded-sm text-label text-red-300 tabular-nums hover:text-red-200 focus-ring"
        title={last.error?.split("\n")[0] ?? "Last run failed"}
      >
        <StatusDot status="failed" />
        failed {when}
      </Link>
    );
  }
  if (summary.pending > 0 || last.status === "pending") {
    return (
      <span className="inline-flex items-center gap-2 text-label text-zinc-400">
        <StatusDot status="pending" />
        queued
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 text-label text-zinc-400 tabular-nums">
      <span aria-hidden className="size-1.5 shrink-0 rounded-full border border-zinc-600" />
      idle · {when}
    </span>
  );
}
