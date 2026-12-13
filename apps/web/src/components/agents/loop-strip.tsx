import { Fragment, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { LoopStats } from "@/lib/api";
import type { AgentKind } from "@/lib/agents";
import { AGENTS } from "@/lib/agents";
import type { ReviewStatus } from "@/lib/reviews-search";
import { cn } from "@/lib/utils";
import { ErrorState } from "@/components/empty-state";

// The closed loop as one typeset pipeline: the path a finding travels, from the
// reviewer's findings through refined issues and implementer PRs to a merge,
// with the improver's REVIEW.md proposals as a second lane on the same columns.
//
// Each stage is counted on its own over the range (see LoopStats) — it is a
// trail, not a funnel — so a percentage only sits on a connector where the
// next stage really is a subset of the previous one (blocking ⊂ findings,
// merged ⊂ opened). Between agents the connector is dashed and carries no rate.
//
// Wide screens: six aligned columns. Below lg: a vertical list, same order.

export type LoopRange = "7d" | "30d" | "all";
type StepKey = keyof LoopStats;

interface Step {
  key: StepKey;
  label: string;
  /** Unit under the number. */
  unit: string;
  /** Rate on the connector into this step: this / `of`. */
  of?: StepKey;
  /** The Runs view this step is made of, if there is one. */
  runs?: { agent: AgentKind; status?: ReviewStatus };
  /** Only recorded since 2.0 — a null here means "no history", never 0. */
  tracked?: boolean;
}

interface Group {
  agent: AgentKind;
  steps: Step[];
}

const MAIN: Group[] = [
  {
    agent: "review",
    steps: [
      { key: "findings", label: "Findings", unit: "inline comments", runs: { agent: "review" } },
      { key: "blocking", label: "Blocking", unit: "must fix", of: "findings", runs: { agent: "review" } },
    ],
  },
  {
    agent: "refine",
    steps: [{ key: "refined", label: "Refined", unit: "issues", runs: { agent: "refine", status: "completed" } }],
  },
  {
    agent: "implement",
    steps: [
      { key: "implement_started", label: "Started", unit: "issues", runs: { agent: "implement" } },
      {
        key: "prs_opened",
        label: "PRs opened",
        unit: "pull requests",
        of: "implement_started",
        tracked: true,
        runs: { agent: "implement", status: "completed" },
      },
      { key: "prs_merged", label: "Merged", unit: "pull requests", of: "prs_opened", tracked: true },
    ],
  },
];

const IMPROVER: Group = {
  agent: "improve",
  steps: [
    {
      key: "proposals",
      label: "Proposals",
      unit: "REVIEW.md PRs",
      tracked: true,
      runs: { agent: "improve", status: "completed" },
    },
    { key: "proposals_merged", label: "Merged", unit: "REVIEW.md PRs", of: "proposals", tracked: true },
  ],
};

// The API types these as numbers; a null still means "not recorded".
type Stats = { [K in StepKey]: number | null };

export function LoopStrip({
  data,
  range,
  isError,
  error,
  onRetry,
}: {
  data: LoopStats | undefined;
  range: LoopRange;
  isError: boolean;
  error: Error | null;
  onRetry: () => void;
}) {
  if (isError && !data) {
    return (
      <ErrorState
        title="Couldn't load the loop"
        cause={error ?? undefined}
        remedy="Check the server is running, then retry."
        onRetry={onRetry}
      />
    );
  }
  const stats = data as Stats | undefined;
  const runsRange = range === "all" ? undefined : range;

  return (
    <section aria-label="The loop" className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40">
      {/* Wide: one row of six columns, the improver lane under it on the same grid. */}
      <div className="hidden lg:block">
        <div className="grid grid-cols-6 gap-x-0 px-gutter pt-3.5 pb-4">
          {MAIN.map((g, gi) => (
            <GroupCaption key={g.agent} agent={g.agent} span={g.steps.length} lead={gi > 0} />
          ))}
          {MAIN.map((g, gi) =>
            g.steps.map((s, si) => (
              <StepCell
                key={s.key}
                step={s}
                stats={stats}
                range={runsRange}
                lead={gi > 0 || si > 0 ? (si === 0 ? "handoff" : "rate") : null}
              />
            )),
          )}
        </div>
        <div className="grid grid-cols-6 border-t border-zinc-800/70 px-gutter pt-3.5 pb-4">
          <GroupCaption agent="improve" span={2} lead={false} />
          <p className="col-span-4 row-span-2 self-center pl-10 text-row text-zinc-500 text-pretty">
            The improver turns what reviews taught it into a REVIEW.md pull request. A merged proposal changes every
            review after it.
          </p>
          {IMPROVER.steps.map((s, si) => (
            <StepCell key={s.key} step={s} stats={stats} range={runsRange} lead={si > 0 ? "rate" : null} />
          ))}
        </div>
      </div>

      {/* Narrow: the same stages, top to bottom. */}
      <div className="divide-y divide-zinc-800/70 lg:hidden">
        {[...MAIN, IMPROVER].map((g) => (
          <div key={g.agent} className="px-gutter py-3">
            <p className="mb-1.5 text-meta font-medium tracking-wide text-zinc-500 uppercase">{AGENTS[g.agent].name}</p>
            <ol>
              {g.steps.map((s, si) => (
                <Fragment key={s.key}>
                  {si > 0 && <VerticalConnector rate={rate(stats, s)} />}
                  <li>
                    <StepLink step={s} range={runsRange} className="-mx-2 flex items-baseline gap-3 px-2 py-1">
                      <span className="min-w-0 flex-1">
                        <span className="text-row text-zinc-200">{s.label}</span>{" "}
                        <span className="text-label text-zinc-500">{s.unit}</span>
                      </span>
                      <Value stats={stats} step={s} className="text-title" />
                    </StepLink>
                  </li>
                </Fragment>
              ))}
            </ol>
          </div>
        ))}
      </div>

      <p className="border-t border-zinc-800/70 px-gutter py-2.5 text-label text-zinc-500 text-pretty">
        Each stage is counted on its own over the range. Pull requests and proposals are tracked since fouine 2.0;
        earlier ones aren't counted.
      </p>
    </section>
  );
}

function rate(stats: Stats | undefined, s: Step): number | null {
  if (!stats || !s.of) return null;
  const num = stats[s.key];
  const den = stats[s.of];
  if (num == null || den == null || den === 0) return null;
  return num / den;
}

function pct(r: number): string {
  const p = r * 100;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
}

function GroupCaption({ agent, span, lead }: { agent: AgentKind; span: number; lead: boolean }) {
  return (
    <div
      className={cn("mb-2 flex items-center gap-2 pr-3 pl-1.5", lead && "pl-[2.875rem]")}
      style={{ gridColumn: `span ${span} / span ${span}` }}
    >
      <span className="text-meta font-medium tracking-wide text-zinc-500 uppercase">{AGENTS[agent].name}</span>
      <span aria-hidden className="h-px flex-1 bg-zinc-800" />
    </div>
  );
}

/**
 * One stage: connector on the left (except the first of a lane), then the
 * label, the number and its unit. `rate` connectors carry the step-to-step
 * conversion; `handoff` connectors (one agent to the next) are dashed and bare.
 */
function StepCell({
  step,
  stats,
  range,
  lead,
}: {
  step: Step;
  stats: Stats | undefined;
  range: LoopRange | undefined;
  lead: "rate" | "handoff" | null;
}) {
  const r = rate(stats, step);
  return (
    <div className="flex min-w-0">
      {lead && (
        <div aria-hidden className="flex w-10 shrink-0 flex-col pt-1.5">
          <span className="h-4 text-center text-meta text-zinc-400 tabular-nums">
            {lead === "rate" && r != null ? pct(r) : ""}
          </span>
          <span className="flex h-8 items-center pr-1.5 pl-1">
            <span
              className={cn(
                "h-0 flex-1 border-t",
                lead === "handoff" ? "border-dashed border-zinc-700" : "border-zinc-600",
              )}
            />
            <ChevronRight size={10} strokeWidth={2.5} className="-ml-1 shrink-0 text-zinc-600" />
          </span>
        </div>
      )}
      <StepLink step={step} range={range} className="min-w-0 flex-1 px-1.5 py-1.5">
        <span className="block h-4 truncate text-label text-zinc-400">{step.label}</span>
        <Value stats={stats} step={step} className="block h-8 text-headline" />
        <span className="block truncate text-label text-zinc-500">
          {stats && stats[step.key] == null ? "not recorded yet" : step.unit}
        </span>
      </StepLink>
    </div>
  );
}

function Value({ stats, step, className }: { stats: Stats | undefined; step: Step; className?: string }) {
  if (!stats) {
    return (
      <span className={cn("flex items-center", className)}>
        <span className="h-5 w-10 animate-pulse rounded bg-zinc-800/70 motion-reduce:animate-none" />
      </span>
    );
  }
  const v = stats[step.key];
  if (v == null) {
    return (
      <span className={cn("font-semibold text-zinc-600 tabular-nums", className)} title="Not recorded before fouine 2.0">
        —
      </span>
    );
  }
  return <span className={cn("font-semibold text-zinc-100 tabular-nums", className)}>{v.toLocaleString()}</span>;
}

function StepLink({
  step,
  range,
  className,
  children,
}: {
  step: Step;
  range: LoopRange | undefined;
  className?: string;
  children: ReactNode;
}) {
  if (!step.runs) return <div className={className}>{children}</div>;
  return (
    <Link
      to="/runs"
      search={{ agent: step.runs.agent, status: step.runs.status, range }}
      className={cn("group block rounded-md transition-colors hover:bg-zinc-800/40 focus-ring", className)}
      title={`Open the runs behind ${step.label.toLowerCase()}`}
    >
      {children}
    </Link>
  );
}

function VerticalConnector({ rate: r }: { rate: number | null }) {
  return (
    <li aria-hidden className="flex h-4 items-center gap-2 pl-[3px]">
      <span className="h-full w-px bg-zinc-700" />
      {r != null && <span className="text-meta text-zinc-400 tabular-nums">{pct(r)}</span>}
    </li>
  );
}
