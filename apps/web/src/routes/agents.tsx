import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { Bot } from "lucide-react";
import { toast } from "sonner";
import { api, queryKeys, type ReviewRow, type StatsQuery } from "@/lib/api";
import { AGENTS, type AgentKind } from "@/lib/agents";
import { useLiveEvents } from "@/lib/live";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { EmptyState, ErrorState, RowSkeleton } from "@/components/empty-state";
import { RunList } from "@/components/run-row";
import { LoopStrip, type LoopRange } from "@/components/agents/loop-strip";
import { AGENT_ORDER, AgentTable, summarize } from "@/components/agents/agent-table";
import { Proposals } from "@/components/agents/proposals";
import { AgentConfig } from "@/components/agents/agent-config";
import { Segmented } from "@/components/agents/segmented";
import { UnsavedGuard, useDirtyRegistry } from "@/components/settings/section-form";

// Agents: the closed loop (status), the four agents side by side, what the
// improver proposed, recent runs, then each agent's global configuration.

const RANGES: { value: LoopRange; label: string }[] = [
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d" },
  { value: "all", label: "All" },
];

const RECENT_LIMIT = 15;

type Filter = AgentKind | "all";

export default function AgentsPage() {
  const queryClient = useQueryClient();
  const [range, setRange] = useState<LoopRange>("30d");
  const [filter, setFilter] = useState<Filter>("all");
  const q: StatsQuery = { range };

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["agents"] });
    void queryClient.invalidateQueries({ queryKey: ["reviews"] });
  };
  const { resync } = useLiveEvents(null, (e) => {
    if (e.type === "review:created" || e.type === "review:updated") invalidate();
  });
  useEffect(() => {
    if (resync > 0) invalidate();
  }, [resync]); // invalidate is stable in effect: it only touches queryClient

  const loop = useQuery({ queryKey: queryKeys.loop(q), queryFn: () => api.agents.loop(q) });

  const agents = useQuery({
    queryKey: ["agents", q],
    queryFn: () => api.agents.query(q),
    // Counts go stale fast while anything runs; poll until it settles.
    refetchInterval: (query) =>
      query.state.data?.agents.some((a) => a.running > 0 || a.pending > 0) ? 5000 : false,
  });
  const summaries = useMemo(() => summarize(agents.data?.agents), [agents.data]);

  // Each agent's newest run, whatever the range: drives "idle / failed / running".
  const last = useQueries({
    queries: AGENT_ORDER.map((agent) => ({
      queryKey: queryKeys.runs({ agent, limit: 1 }),
      queryFn: () => api.reviews.query({ agent, limit: 1 }),
    })),
  });
  const lastRuns: Partial<Record<AgentKind, ReviewRow | null>> = {};
  AGENT_ORDER.forEach((a, i) => {
    const d = last[i]?.data;
    if (d) lastRuns[a] = d[0] ?? null;
  });

  const proposals = useQuery({
    queryKey: queryKeys.proposals({ ...q, limit: 50 }),
    queryFn: () => api.agents.proposals({ ...q, limit: 50 }),
  });

  const recentQuery = { agent: filter === "all" ? undefined : filter, limit: RECENT_LIMIT };
  const recent = useQuery({
    queryKey: queryKeys.runs(recentQuery),
    queryFn: () => api.reviews.query(recentQuery),
  });

  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings.get });

  const retry = useMutation({
    mutationFn: (r: ReviewRow) => api.reviews.retry(r.id),
    onSuccess: (_, r) => {
      toast.success(`Retrying run #${r.id}`);
      invalidate();
    },
    onError: (e: Error) => toast.error("Couldn't retry", { description: e.message }),
  });

  const { dirty, track } = useDirtyRegistry();

  // /agents#configuration (linked from Settings): jump once the editors exist.
  const hash = useRouterState({ select: (s) => s.location.hash });
  const configReady = settings.data != null;
  useEffect(() => {
    if (hash === "configuration" && configReady) {
      document.getElementById("configuration")?.scrollIntoView({ block: "start" });
    }
  }, [hash, configReady]);

  const running = summaries.reduce((n, s) => n + s.running, 0);

  return (
    <div className="space-y-7">
      <UnsavedGuard dirty={dirty} />
      <PageHeader
        title="Agents"
        meta={
          running > 0
            ? `${running} run${running === 1 ? "" : "s"} in flight. Findings travel from review to merged fix.`
            : "Findings travel from review to merged fix. Every number opens the runs behind it."
        }
        actions={<Segmented label="Range" value={range} onChange={setRange} options={RANGES} />}
      />

      <LoopStrip
        data={loop.data}
        range={range}
        isError={loop.isError}
        error={loop.error}
        onRetry={() => void loop.refetch()}
      />

      <Panel label="Agents">
        {agents.isError && !agents.data ? (
          <ErrorState
            framed={false}
            title="Couldn't load agents"
            cause={agents.error}
            remedy="Check the server is running, then retry."
            onRetry={() => void agents.refetch()}
          />
        ) : !agents.data ? (
          <RowSkeleton rows={4} />
        ) : (
          <AgentTable summaries={summaries} lastRuns={lastRuns} settings={settings.data} />
        )}
      </Panel>

      <Proposals
        rows={proposals.data}
        isError={proposals.isError}
        error={proposals.error}
        onRetry={() => void proposals.refetch()}
      />

      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="text-label font-medium tracking-wide text-zinc-500 uppercase">Recent runs</h2>
          <Segmented
            label="Agent"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All" },
              ...AGENT_ORDER.map((a) => ({ value: a, label: AGENTS[a].name })),
            ]}
          />
          <Link
            to="/runs"
            search={{ agent: filter === "all" ? undefined : filter }}
            className="ml-auto rounded-sm text-label text-zinc-500 transition-colors hover:text-zinc-200 focus-ring"
          >
            All runs
          </Link>
        </div>
        <Panel>
          {recent.isError && !recent.data ? (
            <ErrorState
              framed={false}
              title="Couldn't load runs"
              cause={recent.error}
              remedy="Check the server is running, then retry."
              onRetry={() => void recent.refetch()}
            />
          ) : !recent.data ? (
            <RowSkeleton rows={6} />
          ) : recent.data.length === 0 ? (
            <EmptyState
              framed={false}
              icon={Bot}
              title={filter === "all" ? "No runs yet" : `No ${AGENTS[filter].name.toLowerCase()} runs yet`}
              hint={
                <>
                  Open a pull request or comment <span className="font-mono">/fouine</span> on one to start the first
                  run.
                </>
              }
            />
          ) : (
            <RunList
              runs={recent.data}
              search={{ from: "/agents" }}
              hide={filter === "all" ? undefined : ["agent"]}
              onRetry={(r) => retry.mutate(r)}
            />
          )}
        </Panel>
      </section>

      <section id="configuration" className="scroll-mt-6 space-y-2.5">
        <div className="space-y-0.5">
          <h2 className="text-label font-medium tracking-wide text-zinc-500 uppercase">Configuration</h2>
          <p className="text-row text-zinc-500">
            Global model and instructions per agent. A repo can override the reviewer, refiner and implementer in its
            Settings tab.
          </p>
        </div>
        {settings.isError && !settings.data ? (
          <ErrorState
            title="Couldn't load agent settings"
            cause={settings.error}
            remedy="Check the server is running, then retry."
            onRetry={() => void settings.refetch()}
          />
        ) : !settings.data ? (
          <RowSkeleton rows={5} className="rounded-lg border border-zinc-800" />
        ) : (
          <AgentConfig settings={settings.data} track={track} />
        )}
      </section>
    </div>
  );
}
