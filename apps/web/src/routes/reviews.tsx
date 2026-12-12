import { useEffect, useMemo } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { toast } from "sonner";
import { ExternalLink, ListFilter, RotateCw, X } from "lucide-react";
import { api, type ReviewRow, type ReviewsQuery } from "@/lib/api";
import { useLiveEvents } from "@/lib/live";
import { agentOf, AGENTS } from "@/lib/agents";
import { REVIEW_STATUSES, AGENT_KINDS, validateReviewsSearch, type ReviewsSearch } from "@/lib/reviews-search";
import { RANGES } from "@/lib/stats-search";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { RunList } from "@/components/run-row";
import { Select, Switch } from "@/components/form";
import { EmptyState, ErrorState, RowSkeleton } from "@/components/empty-state";
import { RunGroups } from "@/components/runs/run-groups";
import { useMediaQuery } from "@/components/runs/use-media-query";

// Every run fouine has started, newest first, filterable in the URL. "Group by
// PR" folds the same rows under one heading per PR/issue, which is what the
// retired PR page was; that page's links land here as ?repo=…&pr=….

// Keyset pages: "Load older" asks for rows with id < the last one loaded.
// Grouping wants more rows per page so a PR's runs land under one heading.
const PAGE = 50;
const GROUPED_PAGE = 200;

const RANGE_LABELS: Record<(typeof RANGES)[number], string> = {
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

export default function ReviewsPage() {
  const search = useSearch({ strict: false }) as ReviewsSearch;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const grouped = search.group === "pr";

  // Live: any run created or changed refreshes the loaded pages. The shell
  // shows connection health; this page only listens.
  const { resync } = useLiveEvents(null, (e) => {
    if (e.type === "review:created" || e.type === "review:updated") {
      queryClient.invalidateQueries({ queryKey: ["reviews"] });
    }
  });
  useEffect(() => {
    if (resync > 0) queryClient.invalidateQueries({ queryKey: ["reviews"] });
  }, [resync, queryClient]);

  const pageSize = grouped ? GROUPED_PAGE : PAGE;
  const filters: ReviewsQuery = {
    status: search.status,
    repo: search.repo,
    range: search.range === "all" ? undefined : search.range,
    agent: search.agent,
    pr: search.pr,
    limit: pageSize,
  };
  const filtered = Boolean(search.status || search.repo || search.range || search.agent || search.pr);

  const setFilters = (patch: ReviewsSearch) =>
    navigate({
      to: "/runs",
      search: (prev: Record<string, unknown>) => validateReviewsSearch({ ...prev, ...patch }),
    });
  const clearFilters = () => navigate({ to: "/runs", search: grouped ? { group: "pr" } : {} });

  const runs = useInfiniteQuery({
    // Under "reviews" so the live handlers above (and every other screen's)
    // refresh it; "pages" keeps it apart from the plain ["reviews", q] lists.
    queryKey: ["reviews", "pages", filters],
    queryFn: ({ pageParam }) => api.reviews.query({ ...filters, before: pageParam }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.length === pageSize ? last[last.length - 1]!.id : undefined),
  });
  const rows = useMemo(() => runs.data?.pages.flat() ?? [], [runs.data]);
  const { data: repos } = useQuery({ queryKey: ["repos"], queryFn: api.repos.list });

  const retry = useMutation({
    mutationFn: (r: ReviewRow) => api.reviews.retry(r.id),
    onSuccess: (_, r) => {
      toast.success("Retry queued", { description: `${r.repo_full_name}${r.pr_number > 0 ? `#${r.pr_number}` : ""}` });
      queryClient.invalidateQueries({ queryKey: ["reviews"] });
    },
    onError: (e: Error) => toast.error("Couldn't retry the run", { description: e.message }),
  });
  // RunRow reserves an 80px action column on every row once actions are on,
  // which leaves a phone nothing for the repo/title. Below sm, failed rows
  // keep their error line and Retry moves to `r` and the run page.
  const wide = useMediaQuery("(min-width: 640px)");
  const retryAction = (r: ReviewRow) =>
    r.status === "failed" ? (
      <Button
        variant="outline"
        size="sm"
        className="h-7 px-2 text-label"
        disabled={retry.isPending && retry.variables?.id === r.id}
        onClick={() => retry.mutate(r)}
      >
        <RotateCw size={12} aria-hidden />
        Retry
      </Button>
    ) : null;

  // On a single PR, the header links out to it. The kind of thing it is (PR
  // or issue) comes from the runs themselves.
  const prKind = search.pr && rows[0] ? agentOf(rows[0].trigger) : null;
  const prUrl =
    search.pr && search.repo
      ? `https://github.com/${search.repo}/${prKind === "refine" || prKind === "implement" ? "issues" : "pull"}/${search.pr}`
      : null;
  const prNoun = prKind === "refine" || prKind === "implement" ? "Issue" : "PR";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Runs"
        meta={
          search.pr && search.repo ? (
            <span>
              Every run on <span className="font-mono text-zinc-300">{search.repo}#{search.pr}</span>, newest first.
            </span>
          ) : (
            "Every run fouine has started, newest first."
          )
        }
        actions={
          prUrl && (
            <a
              href={prUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-2 rounded-md border border-zinc-700 px-3 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800 focus-ring"
            >
              <ExternalLink size={14} aria-hidden />
              Open on GitHub
            </a>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <Select
            size="sm"
            aria-label="Status"
            value={search.status ?? ""}
            onValueChange={(v) => setFilters({ status: (v || undefined) as ReviewsSearch["status"] })}
            options={[
              { value: "", label: "Any status" },
              ...REVIEW_STATUSES.map((s) => ({ value: s, label: s[0]!.toUpperCase() + s.slice(1) })),
            ]}
            className="sm:min-w-32"
          />
          <Select
            size="sm"
            aria-label="Agent"
            value={search.agent ?? ""}
            onValueChange={(v) => setFilters({ agent: (v || undefined) as ReviewsSearch["agent"] })}
            options={[
              { value: "", label: "Any agent" },
              ...AGENT_KINDS.map((a) => ({ value: a, label: AGENTS[a].name })),
            ]}
            className="sm:min-w-32"
          />
          <Select
            size="sm"
            aria-label="Repository"
            value={search.repo ?? ""}
            onValueChange={(v) => setFilters({ repo: v || undefined, pr: v ? search.pr : undefined })}
            options={[
              { value: "", label: "All repos" },
              // Keep a repo from an old link selectable even if it's gone from the list.
              ...[...new Set([...(repos ?? []).map((r) => r.full_name), ...(search.repo ? [search.repo] : [])])]
                .sort()
                .map((n) => ({ value: n, label: <span className="font-mono">{n}</span> })),
            ]}
            className="sm:max-w-60"
          />
          <Select
            size="sm"
            aria-label="Time range"
            value={search.range ?? ""}
            onValueChange={(v) => setFilters({ range: (v || undefined) as ReviewsSearch["range"] })}
            options={[
              { value: "", label: "Any time" },
              ...RANGES.filter((r) => r !== "all").map((r) => ({ value: r, label: RANGE_LABELS[r] })),
            ]}
            className="sm:min-w-36"
          />
        </div>

        {search.pr && (
          <span className="inline-flex h-8 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800/60 pr-1 pl-2.5 text-row text-zinc-200">
            <span className="tabular-nums">
              {prNoun} #{search.pr}
            </span>
            <button
              type="button"
              aria-label={`Remove the ${prNoun} #${search.pr} filter`}
              onClick={() => setFilters({ pr: undefined })}
              className="grid size-6 place-items-center rounded text-zinc-400 transition-colors hover:bg-zinc-700/60 hover:text-zinc-100 focus-ring cursor-pointer"
            >
              <X size={13} aria-hidden />
            </button>
          </span>
        )}
        {filtered && (
          <Button variant="ghost" size="sm" className="h-8 px-2 text-zinc-400 hover:text-zinc-100" onClick={clearFilters}>
            Clear
          </Button>
        )}

        <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-row text-zinc-400 select-none">
          Group by PR
          <Switch
            checked={grouped}
            onCheckedChange={(on) => setFilters({ group: on ? "pr" : undefined })}
          />
        </label>
      </div>

      {runs.isLoading ? (
        <Panel>
          <RowSkeleton rows={8} />
        </Panel>
      ) : runs.error ? (
        <ErrorState
          title="Couldn't load runs"
          cause={runs.error}
          remedy="Check the fouine server is running, then retry."
          onRetry={() => runs.refetch()}
          retrying={runs.isRefetching}
        />
      ) : rows.length === 0 ? (
        filtered ? (
          <EmptyState
            icon={ListFilter}
            title="No runs match these filters"
            hint="Widen the time range or drop a filter."
            action={
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No runs yet"
            hint={
              <>
                Open a pull request on a connected repo, or comment{" "}
                <code className="font-mono text-zinc-300">/fouine</code> on one, to start a review.
              </>
            }
          />
        )
      ) : (
        <div className="space-y-3">
          {grouped ? (
            <RunGroups runs={rows} actionFor={wide ? retryAction : undefined} onRetry={(r) => retry.mutate(r)} hideAgent={!!search.agent} />
          ) : (
            <Panel>
              <RunList
                runs={rows}
                hrefFor={(r) => `/runs/${r.id}`}
                actionFor={wide ? retryAction : undefined}
                onRetry={(r) => retry.mutate(r)}
                hide={search.agent ? ["agent"] : undefined}
                showError
              />
            </Panel>
          )}
          <div className="flex items-center justify-between gap-3 px-1">
            <p className="text-label tabular-nums text-zinc-500">
              {rows.length} run{rows.length === 1 ? "" : "s"}
              {runs.hasNextPage ? " loaded" : ""}
            </p>
            {runs.hasNextPage && (
              <Button
                variant="outline"
                size="sm"
                disabled={runs.isFetchingNextPage}
                onClick={() => runs.fetchNextPage()}
              >
                {runs.isFetchingNextPage ? "Loading…" : "Load older"}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
