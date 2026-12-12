import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { NeedsYouRow } from "@fouine/shared";
import { api, queryKeys, type InboxResponse } from "@/lib/api";
import { useLiveEvents } from "@/lib/live";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { RunList } from "@/components/run-row";
import { EmptyState, ErrorState, RowSkeleton } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { StatusSentence } from "@/components/inbox/status-sentence";
import { ProducedList } from "@/components/inbox/produced-list";
import { CompactRuns } from "@/components/inbox/compact-runs";
import { cn } from "@/lib/utils";

// The Inbox: status first. The header is one sentence (what's running, what
// needs you, the last 24h); then the runs in flight, then the runs waiting on
// a person with an inline Retry, then what the agents shipped this week. Cost
// and trends live in Insights — nothing on this page is a chart.
//
// Running now and Needs you only render while they hold something; the
// sentence already says "nothing running" / "nothing needs you", so an empty
// panel would only repeat it.

// The query the sentence's "Last run 12m ago" reads. Under the ["reviews"]
// prefix, so the live-event invalidation below (and everyone else's) reaches it.
// A few rows rather than one: skipped runs are bookkeeping, not runs.
const LAST_RUN_QUERY = { limit: 10 } as const;

export default function DashboardPage() {
  const queryClient = useQueryClient();

  // The shell already refreshes the inbox on review:created/updated. Findings
  // land after the run row is final and move the "blocking" counts, and the
  // last-run query sits outside the inbox key, so the page adds those two.
  const { resync } = useLiveEvents(null, (e) => {
    if (e.type === "review:created" || e.type === "review:updated" || e.type === "review:findings") {
      void queryClient.invalidateQueries({ queryKey: queryKeys.inbox() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.runs(LAST_RUN_QUERY) });
    }
  });
  useEffect(() => {
    if (resync > 0) void queryClient.invalidateQueries({ queryKey: ["reviews"] });
  }, [resync, queryClient]);

  const inbox = useQuery({
    queryKey: queryKeys.inbox(),
    queryFn: () => api.inbox.get(),
    // "Stuck" is a matter of time, not of an event: while something is in
    // flight, look again every minute so a hung run moves to Needs you.
    refetchInterval: (q) => ((q.state.data?.active.length ?? 0) > 0 ? 60_000 : false),
  });
  const lastRun = useQuery({
    queryKey: queryKeys.runs(LAST_RUN_QUERY),
    queryFn: () => api.reviews.query(LAST_RUN_QUERY),
  });
  const lastRunAt = lastRun.data?.find((r) => r.status !== "skipped")?.created_at ?? null;

  return (
    <div className="space-y-7">
      <PageHeader
        title="Inbox"
        meta={
          inbox.data ? (
            <StatusSentence inbox={inbox.data} lastRunAt={lastRunAt} />
          ) : inbox.isPending ? (
            <SentenceSkeleton />
          ) : null
        }
      />

      {inbox.isPending ? (
        <InboxSkeleton />
      ) : inbox.isError ? (
        <ErrorState
          title="Couldn't load the inbox"
          cause={inbox.error}
          remedy="Check the fouine server is running, then retry."
          onRetry={() => void inbox.refetch()}
          retrying={inbox.isFetching}
        />
      ) : (
        <InboxBody data={inbox.data} />
      )}

      <Link
        to="/insights/stats"
        className="group inline-flex items-center gap-1.5 rounded text-row text-zinc-500 transition-colors hover:text-zinc-200 focus-ring"
      >
        Cost and trends in Insights
        <ArrowRight size={14} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
      </Link>
    </div>
  );
}

function InboxBody({ data }: { data: InboxResponse }) {
  const retry = useRetry();

  // A stuck run has no error yet; say what's happening instead, and draw it as
  // "stuck" (the pill falls back to the quiet pending look for an unknown status).
  const needsYou = useMemo(
    () =>
      data.needsYou.map((r) =>
        r.reason === "stuck"
          ? { ...r, status: "stuck", error: "No progress past the run timeout. It will be marked failed." }
          : r,
      ),
    [data.needsYou],
  );

  const retryAction = (r: NeedsYouRow) =>
    r.status === "failed" ? <RetryButton pending={retry.pending.has(r.id)} onClick={() => retry.run(r.id)} /> : null;

  return (
    <>
      {data.active.length > 0 && (
        <Panel label="Running now" count={data.active.length} tone="running">
          <RunList runs={data.active} keyboard={false} hrefFor={(r) => `/runs/${r.id}`} className="hidden sm:block" />
          <CompactRuns runs={data.active} className="divide-ember-900/50" />
        </Panel>
      )}

      {needsYou.length > 0 && (
        <Panel label="Needs you" count={needsYou.length} tone="alarm">
          <RunList<NeedsYouRow>
            runs={needsYou}
            hrefFor={(r) => `/runs/${r.id}`}
            showError
            onRetry={(r) => retry.run(r.id)}
            actionFor={retryAction}
            className="hidden sm:block"
          />
          <CompactRuns runs={needsYou} actionFor={retryAction} className="divide-red-950/70" />
        </Panel>
      )}

      <Panel
        label="Produced · 7d"
        count={data.produced.length || undefined}
        actions={
          data.produced.length > 0 && (
            <Link
              to="/runs"
              search={{ status: "completed", range: "7d" }}
              className="rounded text-zinc-500 transition-colors hover:text-zinc-200 focus-ring"
            >
              All runs
            </Link>
          )
        }
      >
        {data.produced.length > 0 ? (
          <ProducedList rows={data.produced} />
        ) : (
          <EmptyState
            framed={false}
            compact
            title="Nothing shipped in the last 7 days."
            hint="Implementer PRs, refined issues, improver proposals and reviews with blocking findings land here."
          />
        )}
      </Panel>
    </>
  );
}

/**
 * Retry, shared by the inline buttons and the `r` key. Pending ids keep the
 * button busy until the refetch drops the row (a retried run is superseded and
 * leaves Needs you; its new run shows up under Running now).
 */
function useRetry() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<ReadonlySet<number>>(new Set());
  const done = (id: number) =>
    setPending((s) => {
      const next = new Set(s);
      next.delete(id);
      return next;
    });
  const mut = useMutation({
    mutationFn: (id: number) => api.reviews.retry(id),
    onMutate: (id) => setPending((s) => new Set(s).add(id)),
    onSuccess: async (_d, id) => {
      await queryClient.invalidateQueries({ queryKey: ["reviews"] });
      done(id);
    },
    onError: (e: Error, id) => {
      done(id);
      toast.error("Couldn't retry the run", { description: e.message });
    },
  });
  return {
    pending,
    run: (id: number) => {
      if (!pending.has(id)) mut.mutate(id);
    },
  };
}

function RetryButton({ pending, onClick }: { pending: boolean; onClick: () => void }) {
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={onClick}
      // 44px tall on a phone, the compact 32px row button from sm up.
      className="h-11 w-16 sm:h-8"
    >
      {pending ? (
        <>
          <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" />
          <span className="sr-only">Retrying</span>
        </>
      ) : (
        "Retry"
      )}
    </Button>
  );
}

// --- loading ---------------------------------------------------------------

const BAR = "rounded bg-zinc-800/70 animate-pulse motion-reduce:animate-none";

/** The sentence's shape: two clauses on one line, two lines on a phone. */
function SentenceSkeleton() {
  return (
    <span aria-hidden className="flex flex-wrap items-center gap-x-4 gap-y-2 py-0.5">
      <span className={cn(BAR, "h-5 w-40")} />
      <span className={cn(BAR, "h-5 w-72 max-w-full")} />
    </span>
  );
}

/** Needs you, then Produced: the sections most often on screen. */
function InboxSkeleton() {
  return (
    <>
      <Panel label="Needs you">
        <RowSkeleton rows={2} />
      </Panel>
      <Panel label="Produced · 7d">
        <RowSkeleton rows={5} />
      </Panel>
    </>
  );
}
