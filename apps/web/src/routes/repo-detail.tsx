import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useParams } from "@tanstack/react-router";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Play, RotateCw } from "lucide-react";
import { api, type AgentKind, type ReviewRow } from "@/lib/api";
import { AGENTS } from "@/lib/agents";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/panel";
import { RunList } from "@/components/run-row";
import { EmptyState, ErrorState, RowSkeleton } from "@/components/empty-state";
import { RepoShell } from "@/components/repo/repo-header";

// The repo page's Runs tab: every run on this repo, newest first, whatever the
// agent. Improver/refiner/implementer runs are just runs with their agent chip.

const PAGE = 50;
// How long "Improver queued" stays up before the button is usable again.
const IMPROVER_QUEUED_MS = 5000;

const FILTERS: { value: AgentKind | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "review", label: AGENTS.review.name },
  { value: "improve", label: AGENTS.improve.name },
  { value: "refine", label: AGENTS.refine.name },
  { value: "implement", label: AGENTS.implement.name },
];

export default function RepoDetailPage() {
  const { owner, name } = useParams({ from: "/repos/$owner/$name" });
  return (
    <RepoShell owner={owner} name={name} tab="runs">
      {() => <RepoRuns owner={owner} name={name} />}
    </RepoShell>
  );
}

function RepoRuns({ owner, name }: { owner: string; name: string }) {
  const repo = `${owner}/${name}`;
  const queryClient = useQueryClient();
  const [agent, setAgent] = useState<AgentKind | "all">("all");

  // Under ["reviews"] so the live stream's invalidation refreshes it; its own
  // "repo-runs" segment because an infinite query can't share a cache entry
  // with the plain queryKeys.runs() lists other screens keep.
  const runs = useInfiniteQuery({
    queryKey: ["reviews", "repo-runs", { repo, agent }],
    queryFn: ({ pageParam }) =>
      api.reviews.query({
        repo,
        agent: agent === "all" ? undefined : agent,
        before: pageParam,
        limit: PAGE,
      }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.length < PAGE ? undefined : last[last.length - 1].id),
    // Fallback polling while something runs, in case the event stream is down.
    refetchInterval: (q) =>
      q.state.data?.pages[0]?.some((r) => r.status === "running" || r.status === "pending") ? 5000 : false,
  });
  const rows = useMemo(() => runs.data?.pages.flat() ?? [], [runs.data]);

  const retry = useMutation({
    mutationFn: (id: number) => api.reviews.retry(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["reviews"] }),
    onError: (e: Error) =>
      toast.error("Couldn't retry the run", { description: `${e.message}. Check the server log, then try again.` }),
  });

  const improve = useMutation({
    mutationFn: () => api.repos.improve(owner, name),
    onError: (e: Error) =>
      toast.error("Couldn't queue the improver", { description: `${e.message}. Check the server log, then try again.` }),
  });
  const resetImprove = improve.reset;
  // Clear "queued" after a few seconds, or as soon as a new improver run shows up.
  const newestImprover = rows.find((r) => r.trigger === "improve")?.id;
  useEffect(() => {
    if (!improve.isSuccess) return;
    const t = setTimeout(resetImprove, IMPROVER_QUEUED_MS);
    return () => clearTimeout(t);
  }, [improve.isSuccess, resetImprove]);
  useEffect(() => {
    resetImprove();
  }, [newestImprover, resetImprove]);

  const wide = useWide();
  const hasFailed = wide && rows.some((r) => r.status === "failed");
  const running = rows.filter((r) => r.status === "running" || r.status === "pending").length;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        {/* One line on a phone too: the chips scroll sideways rather than wrap. */}
        <div
          role="group"
          aria-label="Agent"
          className="-mx-1 -my-1 flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-1 py-1 [scrollbar-width:none]"
        >
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={agent === f.value}
              onClick={() => setAgent(f.value)}
              className={cn(
                "h-7 shrink-0 rounded-md px-2.5 text-row transition-colors focus-ring",
                agent === f.value ? "bg-zinc-800/80 text-zinc-100" : "text-zinc-500 hover:bg-zinc-800/40 hover:text-zinc-200",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {running > 0 && (
            <span className="hidden text-label tabular-nums text-ember-300 sm:inline">{running} in flight</span>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={improve.isPending || improve.isSuccess}
            onClick={() => improve.mutate()}
            title="Read human feedback on this repo's review threads and open a REVIEW.md PR"
          >
            <Play size={13} aria-hidden />
            {improve.isSuccess ? "Improver queued" : "Run improver"}
          </Button>
        </div>
      </div>

      <Panel>
        {runs.isPending ? (
          <RowSkeleton rows={6} />
        ) : runs.isError && rows.length === 0 ? (
          <ErrorState
            framed={false}
            title="Couldn't load runs"
            cause={runs.error}
            remedy="Check the server is running, then retry."
            onRetry={() => runs.refetch()}
            retrying={runs.isFetching}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            framed={false}
            title={agent === "all" ? "No runs on this repo yet" : `No ${AGENTS[agent].name.toLowerCase()} runs yet`}
            hint={
              agent === "all" ? (
                <>
                  Reviews start when a PR is opened, pushed to, reopened or marked ready, and on a{" "}
                  <span className="font-mono text-zinc-400">/fouine</span> comment.
                </>
              ) : (
                AGENTS[agent].description
              )
            }
          />
        ) : (
          <>
            <RunList<ReviewRow>
              runs={rows}
              hrefFor={(r) => `/runs/${r.id}`}
              onRetry={(r) => retry.mutate(r.id)}
              // The action column is reserved on every row once it exists, and on
              // a phone it eats the title, so it only appears on wider screens
              // with a failed row in view. Phones retry from the run page.
              actionFor={hasFailed ? (r) =>
                r.status === "failed" ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={retry.isPending && retry.variables === r.id}
                    onClick={() => retry.mutate(r.id)}
                    aria-label={`Retry run #${r.id}`}
                  >
                    <RotateCw size={12} aria-hidden />
                    <span className="hidden sm:inline">Retry</span>
                  </Button>
                ) : null
              : undefined}
            />
            {(runs.hasNextPage || runs.isFetchNextPageError) && (
              <div className="flex items-center justify-center gap-3 border-t border-zinc-800/70 px-gutter py-2.5">
                {runs.isFetchNextPageError && (
                  <span className="text-label text-red-300">Couldn't load older runs. Try again.</span>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-zinc-400"
                  disabled={runs.isFetchingNextPage}
                  onClick={() => runs.fetchNextPage()}
                >
                  {runs.isFetchingNextPage ? "Loading…" : "Load older"}
                </Button>
              </div>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}

// sm and up. Local on purpose: the shared RunRow reserves its action column at
// every width, which a phone can't afford.
const SM = "(min-width: 40rem)";
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(SM);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(SM).matches,
  );
}
