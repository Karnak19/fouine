import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink, FolderX } from "lucide-react";
import type { RepoRow } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatCost, timeAgo } from "@/lib/format";
import { automationLevel, type AutomationLevel } from "@/lib/automation";
import { PageHeader } from "@/components/page-header";
import { StatusDot } from "@/components/status";
import { Switch } from "@/components/form";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { useAutoReviewToggle, useGlobalFlags, useRepo, useRepoHealth } from "./use-repo";

// The repo page is one page with two tabs (Runs, Settings) at two URLs. Both
// routes render this shell, so switching tabs keeps the header still and only
// the body changes.

export type RepoTab = "runs" | "settings";

/** What each automation level does, in words. Shared with the repos list. */
export const LEVEL_WORDS: Record<AutomationLevel, string> = {
  off: "Off",
  review: "Reviews PRs",
  "review+merge": "Reviews and merges PRs",
  autonomous: "Autonomous",
  custom: "Custom automation",
};

export function RepoShell({
  owner,
  name,
  tab,
  children,
}: {
  owner: string;
  name: string;
  tab: RepoTab;
  children: (repo: RepoRow) => ReactNode;
}) {
  const { data: repo, isError, error, refetch, isFetching } = useRepo(owner, name);

  // A repo:removed refetch 404s, so tell "gone" apart from "still loading" —
  // otherwise a deleted repo shimmers forever.
  if (isError) {
    const gone = /not found|404/i.test(error.message);
    return (
      <div className="space-y-6">
        <PageHeader title={`${owner}/${name}`} mono back={{ to: "/repos", label: "Repos" }} />
        {gone ? (
          <EmptyState
            icon={FolderX}
            title={`${owner}/${name} isn't registered`}
            hint="It was removed, or the URL has a typo. Register it again from the repos list."
            action={
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
                  Retry
                </Button>
                <Link
                  to="/repos"
                  className="inline-flex h-8 items-center rounded-md px-3 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800 focus-ring"
                >
                  All repos
                </Link>
              </div>
            }
          />
        ) : (
          <EmptyState
            icon={FolderX}
            title="Couldn't load this repository"
            hint={`${error.message}. Check the server is running, then retry.`}
            action={
              <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
                Retry
              </Button>
            }
          />
        )}
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      <RepoHeader owner={owner} name={name} repo={repo} />
      <RepoTabs owner={owner} name={name} tab={tab} />
      {repo ? children(repo) : <BodySkeleton />}
    </div>
  );
}

function RepoHeader({ owner, name, repo }: { owner: string; name: string; repo: RepoRow | undefined }) {
  const { globals } = useGlobalFlags();
  const { data: health } = useRepoHealth();
  const toggle = useAutoReviewToggle(repo);
  const h = health?.find((r) => r.repo_full_name === `${owner}/${name}`);
  const level = repo ? automationLevel(repo, globals) : null;
  const on = repo?.enabled === 1;

  const meta = repo ? (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className={on ? "text-zinc-300" : "text-zinc-500"}>
        {on ? (level === "review" ? "Auto-review on" : LEVEL_WORDS[level!]) : "Auto-review off"}
      </span>
      {h?.last_run_at != null && (
        <>
          <Dot />
          <span className="inline-flex items-center gap-1.5">
            <StatusDot status={h.last_status ?? "pending"} />
            Last run {h.last_status ?? ""} {timeAgo(h.last_run_at)}
          </span>
        </>
      )}
      {h && (
        <>
          <Dot />
          <span>
            7d: {h.runs_7d} {h.runs_7d === 1 ? "run" : "runs"}
            {", "}
            <span className={h.failed_7d > 0 ? "text-red-300" : undefined}>{h.failed_7d} failed</span>
            {", "}
            {formatCost(h.cost_7d) ?? "$0"}
          </span>
        </>
      )}
      <Dot />
      <span title="GitHub App installation id">Installation {repo.installation_id}</span>
    </span>
  ) : (
    <span className="inline-block h-3.5 w-72 max-w-full animate-pulse rounded bg-zinc-800/70 motion-reduce:animate-none" />
  );

  return (
    <PageHeader
      title={`${owner}/${name}`}
      mono
      back={{ to: "/repos", label: "Repos" }}
      meta={meta}
      actions={
        <>
          <label className="inline-flex h-8 cursor-pointer items-center gap-2.5 rounded-md px-2 text-sm text-zinc-300 has-[:disabled]:cursor-not-allowed">
            Auto-review
            <Switch
              checked={on}
              disabled={!repo || toggle.isPending}
              onCheckedChange={(v) => toggle.mutate(v)}
            />
          </label>
          <a
            href={`https://github.com/${owner}/${name}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-2 rounded-md border border-zinc-700 px-3 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800 focus-ring"
          >
            <ExternalLink size={14} aria-hidden />
            GitHub
          </a>
        </>
      }
    />
  );
}

function Dot() {
  return (
    <span aria-hidden className="text-zinc-700">
      ·
    </span>
  );
}

// Same segmented control as the Insights tabs: the selected tab is neutral,
// since the sidebar's Repos item already carries the ember.
function RepoTabs({ owner, name, tab }: { owner: string; name: string; tab: RepoTab }) {
  const base = "flex h-7 items-center rounded-md px-3 text-row font-medium transition-colors focus-ring";
  const cls = (t: RepoTab) => cn(base, tab === t ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-200");
  return (
    <nav aria-label="Repository">
      <ul className="inline-flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-900/40 p-0.5">
        <li>
          <Link
            to="/repos/$owner/$name"
            params={{ owner, name }}
            aria-current={tab === "runs" ? "page" : undefined}
            className={cls("runs")}
          >
            Runs
          </Link>
        </li>
        <li>
          <Link
            to="/repos/$owner/$name/settings"
            params={{ owner, name }}
            aria-current={tab === "settings" ? "page" : undefined}
            className={cls("settings")}
          >
            Settings
          </Link>
        </li>
      </ul>
    </nav>
  );
}

function BodySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-3">
      <div className="h-4 w-24 animate-pulse rounded bg-zinc-800/70 motion-reduce:animate-none" />
      <div className="h-64 animate-pulse rounded-lg border border-zinc-800 bg-zinc-900/40 motion-reduce:animate-none" />
    </div>
  );
}
