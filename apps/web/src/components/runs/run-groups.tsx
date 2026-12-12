import { useMemo, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { ReviewRow } from "@/lib/api";
import { agentOf, AGENTS } from "@/lib/agents";
import { formatCost } from "@/lib/format";
import { useListNavigation } from "@/lib/hotkeys";
import { Panel } from "@/components/panel";
import { RunRow } from "@/components/run-row";
import { StatusPill } from "@/components/status";

// Runs folded under one heading per PR (or issue; improver runs, which have
// no number, fold per repo). The heading carries what the retired PR page
// led with: identity, title, the latest run's status, run count, total cost.
// One keyboard list runs through every group, so j/k crosses headings.

interface Group {
  key: string;
  repo: string;
  number: number;
  /** Agent of the newest run — picks "PR" vs "issue" wording and links. */
  kind: ReturnType<typeof agentOf>;
  title: string | null;
  runs: ReviewRow[];
  cost: number | null;
}

function groupRuns(runs: ReviewRow[]): Group[] {
  const groups = new Map<string, Group>();
  // Runs arrive newest first, so a group's first run is its latest and Map
  // insertion order is "most recently active PR first".
  for (const r of runs) {
    const key = r.pr_number > 0 ? `${r.repo_full_name}#${r.pr_number}` : `${r.repo_full_name}@${agentOf(r.trigger)}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, repo: r.repo_full_name, number: r.pr_number, kind: agentOf(r.trigger), title: null, runs: [], cost: null };
      groups.set(key, g);
    }
    g.runs.push(r);
    g.title ??= r.title;
    if (r.cost != null) g.cost = (g.cost ?? 0) + r.cost;
  }
  return [...groups.values()];
}

export function RunGroups({
  runs,
  actionFor,
  onRetry,
  hideAgent,
}: {
  runs: ReviewRow[];
  /** Per-row inline action (sm and up; RunRow hides the column on phones). */
  actionFor?: (run: ReviewRow) => ReactNode;
  onRetry: (run: ReviewRow) => void;
  hideAgent?: boolean;
}) {
  const navigate = useNavigate();
  const groups = useMemo(() => groupRuns(runs), [runs]);
  // Keyboard order = visual order: group by group.
  const flat = useMemo(() => groups.flatMap((g) => g.runs), [groups]);
  const nav = useListNavigation(flat, {
    getKey: (r) => r.id,
    onOpen: (r) => void navigate({ to: "/runs/$id", params: { id: String(r.id) } }),
    onRetry: (r) => {
      if (r.status === "failed") onRetry(r);
    },
  });

  let index = 0;
  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <Panel key={g.key} as="div">
          <GroupHeading group={g} />
          <ul className="divide-y divide-zinc-800/70 border-t border-zinc-800/70">
            {g.runs.map((r) => {
              const i = index++;
              return (
                <RunRow
                  key={r.id}
                  run={r}
                  href={`/runs/${r.id}`}
                  action={actionFor ? (actionFor(r) ?? null) : undefined}
                  hide={hideAgent ? ["agent"] : undefined}
                  showError
                  itemProps={nav.getItemProps(i)}
                />
              );
            })}
          </ul>
        </Panel>
      ))}
    </div>
  );
}

function GroupHeading({ group: g }: { group: Group }) {
  const latest = g.runs[0]!;
  const cost = formatCost(g.cost);
  const identity = (
    <span className="flex min-w-0 items-baseline font-mono text-row text-zinc-100">
      <span className="truncate">{g.repo}</span>
      {g.number > 0 ? (
        <span className="shrink-0 text-zinc-300">#{g.number}</span>
      ) : (
        <span className="shrink-0 pl-2 font-sans text-zinc-400">{AGENTS[g.kind].name}</span>
      )}
    </span>
  );
  const body = (
    <>
      <span className="min-w-0 flex-1">
        {identity}
        {g.title && <span className="block truncate text-label text-zinc-400">{g.title}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-3 text-label tabular-nums text-zinc-500">
        <span className="hidden sm:inline">
          {g.runs.length} run{g.runs.length === 1 ? "" : "s"}
        </span>
        {cost && <span className="hidden w-16 text-right md:inline">{cost}</span>}
        <StatusPill status={latest.status} size="sm" />
      </span>
    </>
  );
  const cls = "flex items-center gap-3 bg-zinc-900/70 px-gutter py-2.5";
  // A PR heading opens Runs filtered to that PR; improver groups have no PR.
  if (g.number <= 0) return <div className={cls}>{body}</div>;
  return (
    <Link
      to="/runs"
      search={{ repo: g.repo, pr: g.number }}
      title={`Only runs on ${g.repo}#${g.number}`}
      className={`${cls} transition-colors hover:bg-zinc-800/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}
    >
      {body}
    </Link>
  );
}
