import { useEffect, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowUpRight, BarChart3, Calendar as CalendarIcon, ListFilter, X } from "lucide-react";
import { type DateRange } from "react-day-picker";
import {
  api,
  type DailyStatsRow,
  type FindingsDailyRow,
  type LatencyDayRow,
  type ModelStatsRow,
  type ProjectStatsRow,
  type ReliabilityRow,
  type Stats,
  type StatsRange,
  type TopFileRow,
  type TriggerStatsRow,
} from "@/lib/api";
import { useLiveEvents } from "@/lib/live";
import { cn } from "@/lib/utils";
import { formatCost, formatSeconds, formatTokens, timeAgo, triggerLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Panel } from "@/components/panel";
import { Stat, StatStrip } from "@/components/stat";
import { DataTable, type DataColumn } from "@/components/data-table";
import { EmptyState, ErrorState } from "@/components/empty-state";
import { Select } from "@/components/form";
import { AgentChip } from "@/components/status";
import {
  BarChart,
  LegendDot,
  MixBar,
  PanelSkeleton,
  SEVERITY_COLORS,
  StackedBarChart,
  foldCategories,
} from "@/components/charts";

// The search-param schema and its validator live in lib/stats-search.ts (not
// here): __root.tsx needs validateSearch synchronously, and importing them
// from this module would statically drag stats' charts/day-picker into the
// eager bundle — defeating the point of lazy-loading this route's component.
import { RANGES, DEFAULT_RANGE, validateStatsSearch, type StatsSearch } from "../lib/stats-search";

// An analyst's page, in reading order: the filter bar (every control writes the
// URL), the numbers that answer "how much, how fast, how reliable" in one
// strip, then the trends that explain them, then the breakdown tables.
//
// Colour budget: bars are a warm neutral. Ember marks only today's bar and the
// bar under the pointer; green/red are run outcomes and red/amber/zinc finding
// severity — fixed grammars, not decoration. The run list that used to close
// this page is gone: /runs is that list, and the link above the strip opens it
// with the same repo and range.

const BAR = "bg-zinc-500";
const todayUTC = () => new Date().toISOString().slice(0, 10);

export default function StatsPage() {
  const search = useSearch({ strict: false }) as StatsSearch;
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // A custom window replaces the preset entirely — `custom` drives both the
  // request and whether any preset button renders as selected.
  const custom = Boolean(search.from || search.to);
  const range = search.range ?? DEFAULT_RANGE;
  const filters = custom
    ? { from: search.from, to: search.to, repo: search.repo, model: search.model }
    : { range, repo: search.repo, model: search.model };

  const setFilters = (patch: StatsSearch) =>
    navigate({
      to: "/insights/stats",
      search: (prev: Record<string, unknown>) => validateStatsSearch({ ...prev, ...patch }),
    });

  // The shell draws the one live indicator; this only keeps the numbers fresh.
  const { resync } = useLiveEvents(null, (e) => {
    if (e.type.startsWith("review:")) {
      void queryClient.invalidateQueries({ queryKey: ["stats"] });
      void queryClient.invalidateQueries({ queryKey: ["stats-charts"] });
    }
  });
  useEffect(() => {
    if (resync > 0) {
      void queryClient.invalidateQueries({ queryKey: ["stats"] });
      void queryClient.invalidateQueries({ queryKey: ["stats-charts"] });
    }
  }, [resync, queryClient]);

  const statsQ = useQuery({ queryKey: ["stats", filters], queryFn: () => api.stats.query(filters) });
  const chartsQ = useQuery({ queryKey: ["stats-charts", filters], queryFn: () => api.stats.charts(filters) });
  const { data: repos } = useQuery({ queryKey: ["repos"], queryFn: api.repos.list });
  const stats = statsQ.data;
  const charts = chartsQ.data;

  const totals = stats?.projects.reduce(
    (acc, p) => {
      acc.runs += p.reviews;
      acc.cost += p.cost;
      acc.tokens += p.tokens;
      return acc;
    },
    { runs: 0, cost: 0, tokens: 0 },
  );
  const outcome = charts ? outcomes(charts.reliability) : undefined;
  const avgCost = totals && stats?.latency.count ? totals.cost / stats.latency.count : null;
  const filtered = Boolean(search.repo || search.model || search.range || custom);
  const windowLabel = custom
    ? search.from && search.to
      ? `${search.from} → ${search.to}`
      : search.from
        ? `since ${search.from}`
        : `until ${search.to}`
    : RANGE_LABELS[range];
  const error = statsQ.error ?? chartsQ.error;

  return (
    <div className="min-w-0 space-y-7">
      {/* One filter row; every control writes to the URL. */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Time range"
          className="inline-flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-900/40 p-0.5"
        >
          {RANGES.map((r) => {
            // Deselected while a custom window is active: the presets must
            // never claim "30d" over a view that isn't 30 days.
            const on = !custom && r === range;
            return (
              <button
                key={r}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setFilters({ range: r === DEFAULT_RANGE ? undefined : r, from: undefined, to: undefined })
                }
                className={cn(
                  "flex h-7 cursor-pointer items-center rounded-md px-2.5 text-row font-medium tabular-nums transition-colors focus-ring",
                  on ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-200",
                )}
              >
                {r}
              </button>
            );
          })}
        </div>
        <RangePicker from={search.from} to={search.to} onChange={({ from, to }) => setFilters({ from, to })} />
        {/* Two equal halves on a phone, natural width from sm up. */}
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <Select
            size="sm"
            aria-label="Repository"
            value={search.repo ?? ""}
            onValueChange={(v) => setFilters({ repo: v || undefined })}
            options={[
              { value: "", label: "All repos" },
              ...(repos ?? []).map((r) => ({
                value: r.full_name,
                label: <span className="font-mono">{r.full_name}</span>,
              })),
            ]}
            className="min-w-0 sm:max-w-64 sm:min-w-44"
          />
          <Select
            size="sm"
            aria-label="Model"
            value={search.model ?? ""}
            onValueChange={(v) => setFilters({ model: v || undefined })}
            options={[
              { value: "", label: "All models" },
              ...(stats?.allModels ?? []).map((m) => ({ value: m, label: <span className="font-mono">{m}</span> })),
            ]}
            className="min-w-0 sm:max-w-64 sm:min-w-44"
          />
        </div>
        {filtered && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => navigate({ to: "/insights/stats", search: {} })}
            className="gap-1 px-2 text-zinc-400 hover:text-zinc-100"
          >
            <X size={13} aria-hidden />
            Clear
          </Button>
        )}
        {/* Runs has no custom window; with one active the link keeps only the repo. */}
        <Link
          to="/runs"
          search={{ repo: search.repo, range: custom ? undefined : range }}
          className="ml-auto inline-flex items-center gap-1 rounded px-1 text-row text-zinc-400 transition-colors hover:text-zinc-100 focus-ring"
        >
          These runs
          <ArrowUpRight size={13} aria-hidden />
        </Link>
      </div>

      {error ? (
        <ErrorState
          title="Couldn't load stats"
          cause={error}
          remedy="Check the server is running, then retry."
          onRetry={() => {
            void statsQ.refetch();
            void chartsQ.refetch();
          }}
          retrying={statsQ.isFetching || chartsQ.isFetching}
        />
      ) : (
        // A failed load hides the panels: skeletons that never resolve would
        // read as "still loading" next to an error that says otherwise.
        <>
          <StatStrip cols={6}>
            <Stat
              label="Runs"
              value={totals ? String(totals.runs) : null}
              sub={outcome?.inFlight ? `${outcome.inFlight} in flight` : windowLabel}
            />
            <Stat
              label="Success"
              value={outcome ? (outcome.rate == null ? "—" : `${outcome.rate.toFixed(1)}%`) : null}
              sub={
                outcome
                  ? outcome.settled === 0
                    ? "nothing settled"
                    : outcome.failed
                      ? `${outcome.failed} failed`
                      : "none failed"
                  : undefined
              }
              danger={outcome?.rate != null && outcome.rate < 90}
            />
            <Stat
              label="Avg time"
              value={stats ? (formatSeconds(stats.latency.avg) ?? "—") : null}
              sub={stats?.latency.count ? `${stats.latency.count} completed` : undefined}
            />
            <Stat label="p95 time" value={stats ? (formatSeconds(stats.latency.p95) ?? "—") : null} />
            <Stat
              label="Cost"
              value={totals ? (formatCost(totals.cost) ?? "—") : null}
              sub={totals ? `${formatTokens(totals.tokens) ?? "0"} tokens` : undefined}
            />
            <Stat label="Avg cost / run" value={stats ? (formatCost(avgCost) ?? "—") : null} />
          </StatStrip>

          <div className="grid items-start gap-7 lg:grid-cols-2">
            <CostTrend daily={stats?.daily} />
            <Outcomes rows={charts?.reliability} />
          </div>

          <div className="grid items-start gap-7 lg:grid-cols-2">
            <LatencyTrend rows={charts?.latency} truncated={charts?.latencyTruncated} />
            <FindingsTrend rows={charts?.findingsDaily} />
          </div>

          {/* One two-column grid for the whole page, so every panel edge lines up
          with the charts above it. */}
          <div className="grid items-start gap-7 lg:grid-cols-2">
            <ProjectStats projects={stats?.projects} active={search.repo} onFilter={(repo) => setFilters({ repo })} />
            <ModelStats models={stats?.models} active={search.model} onFilter={(model) => setFilters({ model })} />
          </div>

          {/* Full width: a run needs its repo#PR and title legible next to the
          agent, model and cost. */}
          <TopCost rows={stats?.topCost} />

          <div className="grid items-start gap-7 lg:grid-cols-2">
            <TriggerMix triggers={stats?.triggers} />
            <TopFiles rows={charts?.topFiles} />
          </div>
        </>
      )}
    </div>
  );
}

function outcomes(rows: ReliabilityRow[]) {
  const t = rows.reduce(
    (a, r) => {
      a.completed += r.completed;
      a.failed += r.failed;
      a.inFlight += r.in_flight;
      return a;
    },
    { completed: 0, failed: 0, inFlight: 0 },
  );
  // Only settled runs have an outcome. With none, the rate is undefined — a
  // dash, not 0%.
  const settled = t.completed + t.failed;
  return { ...t, settled, rate: settled === 0 ? null : (t.completed / settled) * 100 };
}

const RANGE_LABELS: Record<StatsRange, string> = {
  "24h": "last 24h",
  "7d": "last 7 days",
  "30d": "last 30 days",
  "90d": "last 90 days",
  all: "all time",
};

// The URL carries plain calendar days and the server reads them as UTC, but
// react-day-picker hands back a Date at LOCAL midnight. Convert through the
// local Y/M/D parts, never toISOString(): in Europe/Paris a local midnight is
// the previous day in UTC, so toISOString() would shift every picked date back
// by one. Going through the parts keeps the day the user clicked, the day in
// the URL and the day the SQL buckets all the same day.
function toDayString(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function fromDayString(s: string | undefined): Date | undefined {
  if (!s) return undefined;
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
}

function RangePicker({
  from,
  to,
  onChange,
}: {
  from?: string;
  to?: string;
  onChange: (r: { from?: string; to?: string }) => void;
}) {
  const selected: DateRange | undefined = from || to ? { from: fromDayString(from), to: fromDayString(to) } : undefined;
  const active = Boolean(from || to);
  const label = from && to ? `${from} → ${to}` : from ? `since ${from}` : to ? `until ${to}` : "Custom";

  return (
    <Popover>
      <PopoverTrigger asChild>
        {/* Selected is neutral like the presets beside it (DESIGN.md: selection
            is never ember). The presets deselect while this is active. */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={active ? `Custom range: ${label}` : "Custom date range"}
          aria-pressed={active}
          className={cn(
            "gap-1.5 px-2.5 text-row tabular-nums",
            active ? "border-zinc-600 bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:text-zinc-100",
          )}
        >
          <CalendarIcon size={13} aria-hidden />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          defaultMonth={fromDayString(from) ?? fromDayString(to)}
          selected={selected}
          onSelect={(r: DateRange | undefined) =>
            onChange({
              from: r?.from ? toDayString(r.from) : undefined,
              to: r?.to ? toDayString(r.to) : undefined,
            })
          }
          numberOfMonths={2}
        />
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------------------
// Shared pieces. Every panel renders one of three things: a skeleton while the
// data is undefined, an empty state when the window came back with no rows (a
// normal answer, not a broken chart), the content otherwise.
// ---------------------------------------------------------------------------

function Empty({ title }: { title: string }) {
  return (
    <EmptyState framed={false} compact icon={BarChart3} title={title} hint="Try a wider range or fewer filters." />
  );
}

/** Chart body: fixed padding, then a quiet footer line (legend left, scale right). */
function ChartBody({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="px-gutter pt-4 pb-3">
      {children}
      {footer && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-zinc-500 tabular-nums">
          {footer}
        </div>
      )}
    </div>
  );
}

/** Mono identity that truncates and shows the full string on hover. */
function Mono({ children, className }: { children: string; className?: string }) {
  return (
    <span className={cn("block min-w-0 truncate font-mono", className)} title={children}>
      {children}
    </span>
  );
}

// Small affordance next to a row that already links somewhere — clicking it
// applies the row as a filter instead of navigating away.
function FilterButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "shrink-0 cursor-pointer rounded p-1 transition-colors focus-ring",
        active ? "bg-zinc-800 text-zinc-100" : "text-zinc-600 hover:bg-zinc-800 hover:text-zinc-200",
      )}
    >
      <ListFilter size={13} aria-hidden />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Trends
// ---------------------------------------------------------------------------

function CostTrend({ daily }: { daily?: DailyStatsRow[] }) {
  const peak = daily && daily.length ? Math.max(...daily.map((d) => d.cost)) : 0;
  const today = todayUTC();
  return (
    <Panel label="Cost per day">
      {!daily ? (
        <PanelSkeleton rows={6} />
      ) : daily.length === 0 ? (
        <Empty title="No spend in this window." />
      ) : (
        <ChartBody
          footer={
            <>
              {daily.some((d) => d.day === today) && <LegendDot className="bg-ember-500" label="today" />}
              <span className="ml-auto">{formatCost(peak)} peak</span>
            </>
          }
        >
          {/* h-40, not flex-1 + min-h-40: Recharts fills its parent, and this
              row sits in an items-start grid that does not stretch the panel,
              so the height has to be definite. */}
          <BarChart
            height="h-40"
            layout="vertical"
            fill={BAR}
            highlight={today}
            bars={daily.map((d) => ({
              key: d.day,
              value: d.cost,
              title: `${d.day} · ${formatCost(d.cost)} · ${d.reviews} run${d.reviews === 1 ? "" : "s"}`,
            }))}
          />
        </ChartBody>
      )}
    </Panel>
  );
}

function Outcomes({ rows }: { rows?: ReliabilityRow[] }) {
  const t = rows ? outcomes(rows) : undefined;
  return (
    <Panel label="Outcomes per day">
      {!rows || !t ? (
        <PanelSkeleton rows={6} />
      ) : rows.length === 0 ? (
        <Empty title="No runs in this window." />
      ) : (
        <ChartBody
          footer={
            <>
              <LegendDot className="bg-emerald-500/60" label={`completed ${t.completed}`} />
              <LegendDot className="bg-red-400" label={`failed ${t.failed}`} />
              {t.inFlight > 0 && <LegendDot className="bg-zinc-600" label={`in flight ${t.inFlight}`} />}
            </>
          }
        >
          {/* Failed on top, so a bad day reads as a red cap rather than a
              hidden slice. */}
          <StackedBarChart
            height="h-40"
            bars={rows.map((r) => ({
              key: r.day,
              title: `${r.day} · ${r.completed} completed · ${r.failed} failed${
                r.in_flight ? ` · ${r.in_flight} in flight` : ""
              }`,
              segments: [
                { key: "in_flight", value: r.in_flight, className: "bg-zinc-600" },
                { key: "failed", value: r.failed, className: "bg-red-400" },
                { key: "completed", value: r.completed, className: "bg-emerald-500/60" },
              ],
            }))}
          />
        </ChartBody>
      )}
    </Panel>
  );
}

function LatencyTrend({ rows, truncated }: { rows?: LatencyDayRow[]; truncated?: boolean }) {
  // Drawn as a stack so it shares the axes, grid and tooltip of its
  // neighbours: p50 at the base, the stretch from p50 to p95 on top, so a
  // bar's full height is the p95. Minutes, because a seconds axis reads 540.
  const min = (s: number | null) => (s == null ? 0 : Math.round((s / 60) * 10) / 10);
  const peak = Math.max(0, ...(rows ?? []).map((r) => r.p95 ?? 0));
  return (
    <Panel label="Minutes per run">
      {!rows ? (
        <PanelSkeleton rows={6} />
      ) : rows.length === 0 ? (
        <Empty title="No completed runs in this window." />
      ) : (
        <ChartBody
          footer={
            <>
              <LegendDot className="bg-zinc-500" label="p50" />
              <LegendDot className="bg-zinc-700" label="p95" />
              <span className="ml-auto">{formatSeconds(peak)} peak p95</span>
              {truncated && (
                <span className="basis-full text-amber-300/80">
                  Capped at 5000 completed runs; the trend covers the oldest of them.
                </span>
              )}
            </>
          }
        >
          <StackedBarChart
            height="h-40"
            bars={rows.map((r) => ({
              key: r.day,
              title: `${r.day} · p50 ${formatSeconds(r.p50) ?? "—"} · p95 ${formatSeconds(r.p95) ?? "—"} · ${
                r.count
              } run${r.count === 1 ? "" : "s"}`,
              segments: [
                { key: "p95", value: Math.max(0, min(r.p95) - min(r.p50)), className: "bg-zinc-700" },
                { key: "p50", value: min(r.p50), className: "bg-zinc-500" },
              ],
            }))}
          />
        </ChartBody>
      )}
    </Panel>
  );
}

const SEVERITY_ORDER = ["blocking", "question", "nit"] as const;

// Replaces the old "Findings by severity" mix bar: the legend here carries the
// same per-severity totals, so a second panel would only repeat them.
function FindingsTrend({ rows }: { rows?: FindingsDailyRow[] }) {
  const byDay = new Map<string, Record<string, number>>();
  const totals: Record<string, number> = {};
  for (const r of rows ?? []) {
    const bucket = byDay.get(r.day) ?? {};
    bucket[r.severity] = (bucket[r.severity] ?? 0) + r.count;
    byDay.set(r.day, bucket);
    totals[r.severity] = (totals[r.severity] ?? 0) + r.count;
  }
  const days = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const grand = Object.values(totals).reduce((s, n) => s + n, 0);

  return (
    <Panel label="Findings per day">
      {!rows ? (
        <PanelSkeleton rows={6} />
      ) : days.length === 0 ? (
        <Empty title="No findings in this window." />
      ) : (
        <ChartBody
          footer={
            <>
              {SEVERITY_ORDER.map((s) => (
                <LegendDot key={s} className={SEVERITY_COLORS[s]!} label={`${s} ${totals[s] ?? 0}`} />
              ))}
              <span className="ml-auto">{grand} total</span>
            </>
          }
        >
          <StackedBarChart
            height="h-40"
            bars={days.map(([day, mix]) => ({
              key: day,
              title: `${day} · ${SEVERITY_ORDER.filter((s) => mix[s])
                .map((s) => `${mix[s]} ${s}`)
                .join(" · ")}`,
              segments: SEVERITY_ORDER.filter((s) => mix[s]).map((s) => ({
                key: s,
                value: mix[s]!,
                className: SEVERITY_COLORS[s]!,
              })),
            }))}
          />
        </ChartBody>
      )}
    </Panel>
  );
}

function TriggerMix({ triggers }: { triggers?: TriggerStatsRow[] }) {
  // foldCategories owns the hue order and the "N others" fold — never index the
  // palette by position here (#110).
  const items = foldCategories(
    (triggers ?? []).map((t) => ({ key: t.trigger, label: triggerLabel(t.trigger) ?? t.trigger, count: t.count })),
  );
  return (
    <Panel label="How runs start">
      {!triggers ? (
        <PanelSkeleton rows={2} />
      ) : items.length === 0 ? (
        <Empty title="No triggers recorded." />
      ) : (
        <MixBar items={items} />
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Breakdown tables
// ---------------------------------------------------------------------------

function ProjectStats({
  projects,
  active,
  onFilter,
  className,
}: {
  projects?: ProjectStatsRow[];
  active?: string;
  onFilter: (repo: string | undefined) => void;
  className?: string;
}) {
  const columns: DataColumn<ProjectStatsRow>[] = [
    {
      key: "repo",
      header: "Repo",
      primary: true,
      className: "max-w-0 w-full",
      cell: (p) => {
        const [owner, name] = p.repo_full_name.split("/");
        const on = active === p.repo_full_name;
        return (
          <div className="flex min-w-0 items-center gap-1">
            {owner && name ? (
              <Link
                to="/repos/$owner/$name"
                params={{ owner, name }}
                title={p.repo_full_name}
                className="min-w-0 truncate rounded font-mono text-zinc-200 transition-colors hover:text-ember-300 focus-ring"
              >
                {p.repo_full_name}
              </Link>
            ) : (
              <Mono className="text-zinc-200">{p.repo_full_name}</Mono>
            )}
            <FilterButton
              label={on ? `Clear repo filter ${p.repo_full_name}` : `Filter by ${p.repo_full_name}`}
              active={on}
              onClick={() => onFilter(on ? undefined : p.repo_full_name)}
            />
          </div>
        );
      },
    },
    { key: "runs", header: "Runs", numeric: true, cell: (p) => p.reviews },
    {
      key: "avg",
      header: "Avg time",
      numeric: true,
      hideBelow: "md",
      cell: (p) => formatSeconds(p.avg_duration) ?? "—",
    },
    { key: "tokens", header: "Tokens", numeric: true, hideBelow: "lg", cell: (p) => formatTokens(p.tokens) ?? "—" },
    {
      key: "cost",
      header: "Cost",
      numeric: true,
      cell: (p) => <span className="text-zinc-100">{formatCost(p.cost) ?? "—"}</span>,
    },
  ];
  return (
    <Panel label="Cost by repo" count={projects?.length} className={className}>
      {!projects ? (
        <PanelSkeleton />
      ) : projects.length === 0 ? (
        <Empty title="No runs for these filters." />
      ) : (
        <DataTable columns={columns} rows={projects} rowKey={(p) => p.repo_full_name} caption="Cost by repo" />
      )}
    </Panel>
  );
}

function ModelStats({
  models,
  active,
  onFilter,
  className,
}: {
  models?: ModelStatsRow[];
  active?: string;
  onFilter: (model: string | undefined) => void;
  className?: string;
}) {
  const columns: DataColumn<ModelStatsRow>[] = [
    {
      key: "model",
      header: "Model",
      primary: true,
      className: "max-w-0 w-full",
      // No detail page for a model, so the whole name is the filter.
      cell: (m) => {
        const on = active === m.model;
        return (
          <button
            type="button"
            aria-pressed={on}
            title={on ? `Clear model filter ${m.model}` : `Filter by ${m.model}`}
            onClick={() => onFilter(on ? undefined : m.model)}
            className={cn(
              "flex max-w-full min-w-0 cursor-pointer items-center gap-1.5 rounded text-left font-mono transition-colors focus-ring",
              on ? "text-zinc-50" : "text-zinc-200 hover:text-ember-300",
            )}
          >
            <span className="min-w-0 truncate">{m.model}</span>
            {on && <ListFilter size={12} aria-hidden className="shrink-0 text-zinc-400" />}
          </button>
        );
      },
    },
    { key: "runs", header: "Runs", numeric: true, cell: (m) => m.reviews },
    { key: "tokens", header: "Tokens", numeric: true, hideBelow: "lg", cell: (m) => formatTokens(m.tokens) ?? "—" },
    {
      key: "cost",
      header: "Cost",
      numeric: true,
      cell: (m) => <span className="text-zinc-100">{formatCost(m.cost) ?? "—"}</span>,
    },
  ];
  return (
    <Panel label="Cost by model" count={models?.length} className={className}>
      {!models ? (
        <PanelSkeleton />
      ) : models.length === 0 ? (
        <Empty title="No models for these filters." />
      ) : (
        <DataTable columns={columns} rows={models} rowKey={(m) => m.model} caption="Cost by model" />
      )}
    </Panel>
  );
}

type TopCostRow = Stats["topCost"][number];

function TopCost({ rows }: { rows?: TopCostRow[] }) {
  const columns: DataColumn<TopCostRow>[] = [
    {
      key: "run",
      header: "Run",
      primary: true,
      className: "max-w-0 w-full",
      cell: (r) => {
        const id = `${r.repo_full_name}${r.pr_number > 0 ? `#${r.pr_number}` : ""}`;
        return (
          <Link
            to="/runs/$id"
            params={{ id: String(r.id) }}
            className="block min-w-0 rounded focus-ring"
            title={r.title ? `${id} — ${r.title}` : id}
          >
            <span className="block truncate font-mono text-zinc-200 transition-colors hover:text-ember-300">{id}</span>
            {r.title && <span className="block truncate text-label text-zinc-500">{r.title}</span>}
          </Link>
        );
      },
    },
    { key: "agent", header: "Agent", hideBelow: "md", cell: (r) => <AgentChip trigger={r.trigger} /> },
    {
      key: "model",
      header: "Model",
      hideBelow: "lg",
      className: "max-w-56",
      cell: (r) => (r.model ? <Mono className="text-zinc-400">{r.model}</Mono> : "—"),
    },
    {
      key: "cost",
      header: "Cost",
      numeric: true,
      cell: (r) => <span className="text-zinc-100">{formatCost(r.cost)}</span>,
    },
    {
      key: "when",
      header: "When",
      numeric: true,
      cell: (r) => (
        <span className="whitespace-nowrap text-zinc-500" title={new Date(r.created_at * 1000).toLocaleString()}>
          {timeAgo(r.created_at)}
        </span>
      ),
    },
  ];
  return (
    <Panel label="Most expensive runs">
      {!rows ? (
        <PanelSkeleton rows={5} />
      ) : rows.length === 0 ? (
        <Empty title="Nothing costed in this window." />
      ) : (
        <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} caption="Most expensive runs" />
      )}
    </Panel>
  );
}

function TopFiles({ rows }: { rows?: TopFileRow[] }) {
  const columns: DataColumn<TopFileRow>[] = [
    {
      key: "path",
      header: "File",
      primary: true,
      className: "max-w-0 w-full",
      cell: (r) => <Mono className="text-zinc-300">{r.path}</Mono>,
    },
    { key: "count", header: "Findings", numeric: true, cell: (r) => r.count },
  ];
  return (
    <Panel label="Files with the most findings">
      {!rows ? (
        <PanelSkeleton rows={5} />
      ) : rows.length === 0 ? (
        <Empty title="No findings on a file in this window." />
      ) : (
        <DataTable columns={columns} rows={rows} rowKey={(r) => r.path} caption="Files with the most findings" />
      )}
    </Panel>
  );
}
