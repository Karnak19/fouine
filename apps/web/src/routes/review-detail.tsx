import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearch } from "@tanstack/react-router";
import { toast } from "sonner";
import { ChevronRight, ExternalLink, GitPullRequestArrow, RotateCw, Square } from "lucide-react";
import { api, type ReviewRow, type ReviewsQuery } from "@/lib/api";
import { useLiveEvents } from "@/lib/live";
import { agentOf, AGENTS } from "@/lib/agents";
import { duration, formatCost, formatTokens, timeAgo, triggerLabel } from "@/lib/format";
import { useHotkey } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { StatusPill } from "@/components/status";
import { RunList } from "@/components/run-row";
import { EmptyState, ErrorState, RowSkeleton } from "@/components/empty-state";
import { RunFindings } from "@/components/runs/findings";
import { mergeDelta, Transcript, type Session } from "@/components/runs/transcript";

// One run: who ran what on which PR, how it ended, what it said, and the
// other runs on the same PR/issue (which is all the old PR page was).

export default function ReviewDetailPage() {
  const { id } = useParams({ from: "/runs/$id" });
  const numId = Number(id);
  const queryClient = useQueryClient();

  // SSE: the instant the row, its findings, or its transcript change, react.
  // The polls below remain as the fallback when the stream is down.
  //
  // The hub has no replay, so anything published before this subscription
  // existed is simply gone. Reconciliation is therefore mandatory, and it has
  // three legs: the REST snapshot on mount, a refetch on `resync` (reconnect),
  // and a refetch whenever a part delta arrives for a message the snapshot has
  // never seen — that "unknown message" is exactly the shape a missed window
  // takes, and rendering a hole instead would be worse than one extra fetch.
  const refetchGuard = useRef(0);
  const { status: liveStatus, resync } = useLiveEvents(null, (e) => {
    if (e.type === "review:created") {
      // A retry (or a new push) lands as a sibling row.
      queryClient.invalidateQueries({ queryKey: ["reviews", "siblings"] });
    }
    if (e.type === "review:updated" && e.review.id !== numId) {
      queryClient.invalidateQueries({ queryKey: ["reviews", "siblings"] });
    }
    if (e.type === "review:updated" && e.review.id === numId) {
      queryClient.invalidateQueries({ queryKey: ["reviews", numId] });
      // A failed run's error/idle rows only exist once runReview's outcome
      // check has run (see review/opencode.ts's assessTurnOutcome) — after the
      // session already ended, so no further transcript delta announces them.
      // Refetch the snapshot on every terminal transition so the error line
      // shows up without a manual reload.
      queryClient.invalidateQueries({ queryKey: ["reviews", numId, "session"] });
    }
    if (e.type === "review:findings" && e.reviewId === numId) {
      queryClient.invalidateQueries({ queryKey: ["reviews", numId, "findings"] });
    }
    if (e.type === "review:transcript" && e.reviewId === numId) {
      const key = ["reviews", numId, "session"];
      const current = queryClient.getQueryData<Session>(key);
      // No snapshot yet — the mount fetch is still in flight and will land
      // ahead of us. Dropping the delta is safe; the snapshot supersedes it.
      if (!current) return;
      const merged = mergeDelta(current, e.delta);
      if (merged) {
        queryClient.setQueryData(key, merged);
        return;
      }
      // Unknown message id: we missed frames. Refetch the snapshot, at most
      // once every 5s so a burst of orphan deltas can't become a fetch storm.
      const now = Date.now();
      if (now - refetchGuard.current < 5000) return;
      refetchGuard.current = now;
      queryClient.invalidateQueries({ queryKey: key });
    }
  });
  const streaming = liveStatus === "live";

  const {
    data: review,
    error: reviewError,
    refetch: refetchReview,
    isRefetching: reviewRefetching,
  } = useQuery({
    queryKey: ["reviews", numId],
    queryFn: () => api.reviews.get(numId),
    // One retry, not three: a missing run should say so in seconds.
    retry: 1,
    // No refetchOnWindowFocus opt-out: the global default (true) is what makes
    // this page converge when a tab wakes from sleep. A terminal review:updated
    // published while the tab was frozen never arrives, and the socket can
    // reconnect without bumping `resync`, so focus refetch is the backstop (#133).
    // Every write to this row publishes review:updated, so poll only while the
    // stream is down, and only while there's still something to wait for.
    refetchInterval: (q) => {
      if (streaming) return false;
      const s = q.state.data?.status;
      return s === "running" || s === "pending" ? 2000 : false;
    },
  });
  const inProgress = review?.status === "running" || review?.status === "pending";
  const kind = agentOf(review?.trigger ?? null);
  const isReviewer = kind === "review";

  // The transcript starts open when it's the whole story (not a reviewer, or
  // still running, or failed); a click overrides that for the rest of the visit.
  const [transcriptToggle, setTranscriptToggle] = useState<boolean | null>(null);
  const transcriptOpen =
    transcriptToggle ?? (!isReviewer || inProgress || review?.status === "failed");

  const {
    data: session,
    error: sessionError,
    refetch: refetchSession,
    isFetching: sessionFetching,
  } = useQuery({
    queryKey: ["reviews", numId, "session"],
    // The server answers 503 when the session can't be read; retry:false keeps
    // react-query showing the last good transcript instead of flashing empty.
    queryFn: () => api.reviews.session(numId) as Promise<Session>,
    retry: false,
    // Only fetched when someone looks: it's the heavy payload, read live from
    // opencode. No session_id yet (pending) → nothing to read, don't 404.
    enabled: !!review?.session_id && transcriptOpen,
    refetchOnWindowFocus: false,
    // Kept current by review:transcript deltas; this is the dead-stream fallback.
    refetchInterval: inProgress && !streaming ? 20000 : false,
  });

  const {
    data: findings,
    error: findingsError,
    refetch: refetchFindings,
  } = useQuery({
    queryKey: ["reviews", numId, "findings"],
    queryFn: () => api.reviews.findings(numId),
    enabled: isReviewer && review != null,
    refetchOnWindowFocus: false,
    // review:findings pushes every write; poll only as the dead-stream fallback.
    refetchInterval: inProgress && !streaming ? 2000 : false,
  });

  // Other runs on the same PR/issue — or, for the improver (no PR), its other
  // runs on the repo. Keyed under "reviews" so every live nudge refreshes it.
  const siblingsQuery: ReviewsQuery | null = review
    ? review.pr_number > 0
      ? { repo: review.repo_full_name, pr: review.pr_number, limit: 50 }
      : { repo: review.repo_full_name, agent: kind, limit: 20 }
    : null;
  const siblings = useQuery({
    queryKey: ["reviews", "siblings", siblingsQuery],
    queryFn: () => api.reviews.query(siblingsQuery!),
    enabled: siblingsQuery != null,
  });

  useEffect(() => {
    if (resync > 0) {
      queryClient.invalidateQueries({ queryKey: ["reviews", numId] });
      queryClient.invalidateQueries({ queryKey: ["reviews", "siblings"] });
    }
  }, [resync, numId, queryClient]);

  // On running → done, refetch session/findings once: their polls stop when
  // we observe "completed", which can predate the runner's final writes.
  const wasInProgress = useRef(false);
  useEffect(() => {
    if (!review) return;
    if (wasInProgress.current && !inProgress) {
      queryClient.invalidateQueries({ queryKey: ["reviews", numId, "session"] });
      queryClient.invalidateQueries({ queryKey: ["reviews", numId, "findings"] });
    }
    wasInProgress.current = inProgress;
  }, [inProgress, review?.id]);

  const retryMut = useMutation({
    // The retry route is agent-aware (reviewer, refiner, implementer,
    // improver) and fire-and-forget: it queues a new run and doesn't hand back
    // its id, so stay here — the new run shows up under "Other runs".
    mutationFn: () => api.reviews.retry(numId),
    onSuccess: () => {
      toast.success("Retry queued", { description: "The new run appears below as soon as it starts." });
      queryClient.invalidateQueries({ queryKey: ["reviews"] });
    },
    onError: (e: Error) => toast.error("Couldn't retry the run", { description: e.message }),
  });
  const stopMut = useMutation({
    mutationFn: () => api.reviews.stop(numId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["reviews", numId] }),
    onError: (e: Error) => toast.error("Couldn't stop the run", { description: e.message }),
  });

  const failed = review?.status === "failed";
  useHotkey("r", () => retryMut.mutate(), {
    enabled: failed && !retryMut.isPending,
    label: "Retry this run",
    group: "Run",
  });

  const back = useBack();

  if (reviewError) {
    return (
      <div className="space-y-7">
        <PageHeader back={back} title={`Run #${id}`} />
        <ErrorState
          title="Couldn't load this run"
          cause={reviewError}
          remedy="If the link is old, the run may no longer exist. Otherwise check the server is running, then retry."
          onRetry={() => refetchReview()}
          retrying={reviewRefetching}
        />
      </div>
    );
  }
  if (!review) return <DetailSkeleton back={back} />;

  const [owner, name] = review.repo_full_name.split("/") as [string, string];
  const isIssue = kind === "refine" || kind === "implement";
  const githubUrl =
    review.pr_number > 0
      ? `https://github.com/${owner}/${name}/${isIssue ? "issues" : "pull"}/${review.pr_number}`
      : `https://github.com/${owner}/${name}`;
  const prUrl = `https://github.com/${owner}/${name}/pull/${review.pr_number}`;
  const others = (siblings.data ?? []).filter((r) => r.id !== review.id);
  const ref = review.pr_number > 0 ? `#${review.pr_number}` : null;

  return (
    <div className="space-y-7">
      <PageHeader
        back={back}
        title={review.title ?? `${AGENTS[kind].name} run on ${name}`}
        status={<StatusPill status={review.status} />}
        meta={<RunMeta review={review} owner={owner} name={name} />}
        actions={
          <>
            {review.output_url && (
              <LinkButton href={review.output_url} icon={<GitPullRequestArrow size={14} aria-hidden />}>
                Opened PR{review.output_number != null ? ` #${review.output_number}` : ""}
              </LinkButton>
            )}
            <LinkButton href={githubUrl} icon={<ExternalLink size={14} aria-hidden />}>
              Open on GitHub
            </LinkButton>
            {inProgress && (
              <Button variant="destructive" size="sm" disabled={stopMut.isPending} onClick={() => stopMut.mutate()}>
                <Square size={13} aria-hidden />
                Stop
              </Button>
            )}
            {failed && (
              <Button variant="outline" size="sm" disabled={retryMut.isPending} onClick={() => retryMut.mutate()}>
                <RotateCw size={14} aria-hidden />
                Retry
              </Button>
            )}
          </>
        }
      />

      {failed && (
        <ErrorState
          title="This run failed"
          cause={
            review.error ? (
              <span className="block max-h-48 overflow-auto whitespace-pre-wrap">{review.error}</span>
            ) : (
              "No error was recorded."
            )
          }
          remedy={remedyFor(review.error)}
        />
      )}

      {/* A failed review usually posted nothing; don't add an empty panel to the error. */}
      {isReviewer && !(failed && findings?.length === 0) && (
        <RunFindings
          findings={findings}
          error={findingsError}
          onRetry={() => refetchFindings()}
          prUrl={prUrl}
          inProgress={inProgress}
        />
      )}

      <Panel
        label="Transcript"
        actions={
          <>
            {review.tokens != null && (
              <span className="tabular-nums text-zinc-500">{formatTokens(review.tokens)} tokens</span>
            )}
            <button
              type="button"
              aria-expanded={transcriptOpen}
              onClick={() => setTranscriptToggle(!transcriptOpen)}
              className="inline-flex items-center gap-1 rounded px-1 text-zinc-400 transition-colors hover:text-zinc-100 focus-ring cursor-pointer"
            >
              <ChevronRight
                size={13}
                aria-hidden
                className={cn("transition-transform", transcriptOpen && "rotate-90")}
              />
              {transcriptOpen ? "Hide" : "Show"}
            </button>
          </>
        }
      >
        {transcriptOpen ? (
          <Transcript
            hasSession={!!review.session_id}
            status={review.status}
            session={session}
            error={sessionError}
            onRetry={() => refetchSession()}
            retrying={sessionFetching}
          />
        ) : (
          <button
            type="button"
            onClick={() => setTranscriptToggle(true)}
            className="block w-full px-gutter py-3 text-left text-row text-zinc-500 transition-colors hover:bg-zinc-800/30 hover:text-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer"
          >
            Every prompt, tool call and reply the agent made. Show it.
          </button>
        )}
      </Panel>

      <Panel
        label={ref ? `Other runs on ${ref}` : `Other ${AGENTS[kind].name.toLowerCase()} runs`}
        count={siblings.data ? others.length : undefined}
        actions={
          ref && (
            <Link
              to="/runs"
              search={{ repo: review.repo_full_name, pr: review.pr_number }}
              className="rounded text-zinc-500 transition-colors hover:text-zinc-200 focus-ring"
            >
              All runs on {ref}
            </Link>
          )
        }
      >
        {siblings.isLoading ? (
          <RowSkeleton rows={2} />
        ) : siblings.error ? (
          <ErrorState
            framed={false}
            title="Couldn't load the other runs"
            cause={siblings.error}
            onRetry={() => siblings.refetch()}
            retrying={siblings.isRefetching}
          />
        ) : others.length === 0 ? (
          <EmptyState compact framed={false} title="This is the only run" hint={ref ? `Nothing else has run on ${ref}.` : undefined} />
        ) : (
          <RunList runs={others} keyboard={false} />
        )}
      </Panel>
    </div>
  );
}

/** repo#n · agent · trigger · model · cost · duration · started, mono, wrapping. */
function RunMeta({ review, owner, name }: { review: ReviewRow; owner: string; name: string }) {
  const kind = agentOf(review.trigger);
  // Refine/implement/improve triggers *are* the agent name; only the
  // reviewer's trigger (opened, push, /fouine, retry) says something new.
  const trigger = kind === "review" ? triggerLabel(review.trigger) : null;
  const model = review.finished_model ?? review.model;
  const cost = formatCost(review.cost);
  const items: ReactNode[] = [
    <span key="id" className="text-zinc-300">
      <Link
        to="/repos/$owner/$name"
        params={{ owner, name }}
        className="rounded transition-colors hover:text-zinc-100 focus-ring"
      >
        {review.repo_full_name}
      </Link>
      {review.pr_number > 0 && `#${review.pr_number}`}
    </span>,
    <span key="agent">{AGENTS[kind].name.toLowerCase()}</span>,
    trigger && <span key="trigger">{trigger}</span>,
    model && (
      <span
        key="model"
        title={review.finished_model && review.model ? `Started on ${review.model}, finished on a fallback` : undefined}
      >
        {model}
        {review.finished_model && <span className="text-amber-300/80"> (fallback)</span>}
      </span>
    ),
    cost && <span key="cost">{cost}</span>,
    review.status !== "pending" && review.status !== "skipped" && (
      <Elapsed key="dur" start={review.created_at} end={review.completed_at} />
    ),
    <time
      key="at"
      dateTime={new Date(review.created_at * 1000).toISOString()}
      title={new Date(review.created_at * 1000).toLocaleString()}
    >
      started {timeAgo(review.created_at)}
    </time>,
    review.attempt > 0 && <span key="attempt">auto-retry</span>,
  ].filter(Boolean);

  // Separators sit before each item; the wrapper clips the one that lands at
  // the start of a wrapped line, so a narrow screen never starts a line with "·".
  return (
    <span className="block overflow-hidden">
      <span className="-ml-4 flex flex-wrap items-baseline gap-y-0.5 font-mono text-label">
        {items.map((it, i) => (
          <span
            key={i}
            className="relative pl-4 before:absolute before:left-0 before:w-4 before:text-center before:text-zinc-700 before:content-['·']"
          >
            {it}
          </span>
        ))}
      </span>
    </span>
  );
}

/** Run duration; ticks every second while the run has no end. */
function Elapsed({ start, end }: { start: number; end: number | null }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (end != null) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [end]);
  return <span>{duration(start, end)}</span>;
}

/** An outline button that's really a link off-site. */
function LinkButton({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex h-8 items-center justify-center gap-2 rounded-md border border-zinc-700 px-3 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800 focus-ring"
    >
      {icon}
      {children}
    </a>
  );
}

// The next step for the common failure causes. Matches the error text loosely;
// anything unrecognised gets the generic "read the transcript" line.
function remedyFor(error: string | null): string {
  const e = (error ?? "").toLowerCase();
  if (/server restart/.test(e)) return "fouine restarted while this was running. Retry to start it again.";
  if (/idle|watchdog/.test(e))
    return "The agent went quiet for too long and was stopped. Retry; if it stalls again, check the provider's status or switch model.";
  if (/rate.?limit|429|quota|insufficient|credit/.test(e))
    return "The provider refused for rate or quota. Wait, add a fallback model in Settings, or top up the account, then retry.";
  if (/401|403|unauthori[sz]ed|api.?key|auth/.test(e))
    return "The provider rejected the credentials. Check the API key in Settings, then retry.";
  if (/no.?route|model.*not found|unknown model|provider/.test(e))
    return "The model couldn't be reached. Check the model name in the repo or global settings, then retry.";
  if (/timed? ?out|timeout|deadline/.test(e)) return "The run took too long. Retry; if it keeps timing out, try a faster model.";
  if (/abort|stopp?ed|cancel/.test(e)) return "The run was stopped. Retry to start it again.";
  if (/opencode|econnrefused|fetch failed|socket/.test(e))
    return "fouine couldn't talk to the opencode server. Check it's running, then retry.";
  return "The transcript below shows the last step the agent took. Fix the cause, then retry.";
}

const BACK_LABELS: Record<string, string> = { "/": "Inbox", "/agents": "Agents", "/runs": "Runs" };

/**
 * Where "back" goes. Defaults to Runs; a page can send people here with
 * `?from=/repos/owner/name` (or `/`, `/agents`) to get its own back link.
 */
function useBack(): { to: string; label: string } {
  const search = useSearch({ strict: false }) as { from?: unknown };
  const from = typeof search.from === "string" ? search.from : "";
  const repo = /^\/repos\/([^/]+)\/([^/]+)$/.exec(from);
  if (repo) return { to: from, label: `${repo[1]}/${repo[2]}` };
  if (BACK_LABELS[from]) return { to: from, label: BACK_LABELS[from]! };
  return { to: "/runs", label: "Runs" };
}

function DetailSkeleton({ back }: { back: { to: string; label: string } }) {
  const bar = "rounded bg-zinc-800/70 animate-pulse motion-reduce:animate-none";
  return (
    <div aria-busy="true" aria-label="Loading run" className="space-y-7">
      <div className="space-y-2">
        <Link to={back.to} className="text-label text-zinc-500">
          {back.label}
        </Link>
        <div className={cn(bar, "h-7 w-2/3 max-w-xl")} />
        <div className={cn(bar, "h-3.5 w-1/2 max-w-md")} />
      </div>
      <Panel>
        <RowSkeleton rows={3} />
      </Panel>
    </div>
  );
}
