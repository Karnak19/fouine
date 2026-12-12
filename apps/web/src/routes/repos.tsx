import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { FolderGit2, Plus, X } from "lucide-react";
import { api, queryKeys, type RepoHealthRow, type RepoRow } from "@/lib/api";
import { useLiveEvents } from "@/lib/live";
import { formatCost, timeAgo } from "@/lib/format";
import { automationLevel, AUTOMATION_LEVELS, type AutomationLevel } from "@/lib/automation";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { DataTable, type DataColumn } from "@/components/data-table";
import { EmptyState, ErrorState } from "@/components/empty-state";
import { Field, Switch } from "@/components/form";
import { StatusDot } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LEVEL_WORDS } from "@/components/repo/repo-header";
import { useAutoReviewToggle, useGlobalFlags, useRepoHealth } from "@/components/repo/use-repo";

type Row = RepoRow & { health: RepoHealthRow | undefined; level: AutomationLevel };

const DASH = <span className="text-zinc-700">—</span>;

export default function ReposPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const repos = useQuery({ queryKey: ["repos"], queryFn: api.repos.list });
  const health = useRepoHealth();
  const { globals } = useGlobalFlags();
  const [registering, setRegistering] = useState(false);

  // Global scope: repo CRUD can happen for any repo, and any run moves health.
  const { resync } = useLiveEvents(null, (e) => {
    if (e.type === "repo:updated" || e.type === "repo:removed") {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
    }
    if (e.type === "review:created" || e.type === "review:updated") {
      queryClient.invalidateQueries({ queryKey: queryKeys.repoHealth() });
    }
  });
  useEffect(() => {
    if (resync > 0) queryClient.invalidateQueries({ queryKey: ["repos"] });
  }, [resync, queryClient]);

  // Failing repos first (most failures on top), then by most recent run;
  // repos that never ran sink to the bottom, alphabetically.
  const rows = useMemo<Row[]>(() => {
    const byName = new Map(health.data?.map((h) => [h.repo_full_name, h]));
    return (repos.data ?? [])
      .map((r) => ({ ...r, health: byName.get(r.full_name), level: automationLevel(r, globals) }))
      .sort((a, b) => {
        const fa = a.health?.failed_7d ?? 0;
        const fb = b.health?.failed_7d ?? 0;
        if ((fa > 0) !== (fb > 0)) return fa > 0 ? -1 : 1;
        if (fa !== fb) return fb - fa;
        const la = a.health?.last_run_at ?? 0;
        const lb = b.health?.last_run_at ?? 0;
        return lb - la || a.full_name.localeCompare(b.full_name);
      });
  }, [repos.data, health.data, globals]);

  const failing = rows.filter((r) => (r.health?.failed_7d ?? 0) > 0).length;
  const paused = rows.filter((r) => r.enabled !== 1).length;

  const columns: DataColumn<Row>[] = [
    {
      key: "repo",
      header: "Repository",
      primary: true,
      cell: (r) => <RepoCell row={r} />,
    },
    {
      key: "last",
      header: "Last run",
      className: "w-36",
      cell: (r) => <LastRun row={r} />,
    },
    {
      key: "runs",
      header: "Runs 7d",
      numeric: true,
      className: "w-24",
      cell: (r) => <Quiet off={r.enabled !== 1}>{r.health ? r.health.runs_7d : DASH}</Quiet>,
    },
    {
      key: "failed",
      header: "Failed 7d",
      numeric: true,
      className: "w-24",
      cell: (r) =>
        !r.health ? (
          DASH
        ) : r.health.failed_7d > 0 ? (
          <span className="font-medium text-red-300">{r.health.failed_7d}</span>
        ) : (
          <Quiet off={r.enabled !== 1}>
            <span className="text-zinc-500">0</span>
          </Quiet>
        ),
    },
    {
      key: "cost",
      header: "Cost 7d",
      numeric: true,
      hideBelow: "md",
      className: "w-28",
      cell: (r) => <Quiet off={r.enabled !== 1}>{r.health ? (formatCost(r.health.cost_7d) ?? DASH) : DASH}</Quiet>,
    },
    {
      key: "auto",
      header: "Auto-review",
      className: "w-44",
      cell: (r) => <AutoReviewCell row={r} />,
    },
  ];

  const loading = repos.isPending;
  const error = repos.isError;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Repos"
        meta={
          repos.data && repos.data.length > 0 ? (
            <>
              {repos.data.length} watched
              {failing > 0 && (
                <>
                  {" · "}
                  <span className="text-red-300">{failing} with failures this week</span>
                </>
              )}
              {paused > 0 && ` · ${paused} paused`}
            </>
          ) : (
            "Repositories fouine watches for pull requests."
          )
        }
        actions={
          !registering && (
            <Button variant="outline" size="sm" onClick={() => setRegistering(true)}>
              <Plus size={14} aria-hidden />
              Register repository
            </Button>
          )
        }
      />

      {registering && <RegisterForm onClose={() => setRegistering(false)} />}

      {loading ? (
        <Panel>
          <TableSkeleton />
        </Panel>
      ) : error ? (
        <ErrorState
          title="Couldn't load repositories"
          cause={repos.error}
          remedy="Check the server is running, then retry."
          onRetry={() => repos.refetch()}
          retrying={repos.isFetching}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={FolderGit2}
          title="No repositories yet"
          hint="Install the GitHub App on a repo and fouine registers it. To add one by hand, you need its installation id."
          action={
            !registering && (
              <Button variant="outline" size="sm" onClick={() => setRegistering(true)}>
                <Plus size={14} aria-hidden />
                Register repository
              </Button>
            )
          }
        />
      ) : (
        <Panel>
          {health.isError && (
            <p className="border-b border-zinc-800/70 px-gutter py-2 text-label text-zinc-500">
              Run health didn't load ({health.error.message}).{" "}
              <button
                type="button"
                onClick={() => health.refetch()}
                className="rounded-sm text-zinc-300 underline-offset-2 hover:underline focus-ring"
              >
                Retry
              </button>
            </p>
          )}
          <DataTable
            caption="Registered repositories with 7-day run health"
            columns={columns}
            rows={rows}
            rowKey={(r) => r.full_name}
            onRowClick={(r) => {
              const [owner, name] = r.full_name.split("/");
              void navigate({ to: "/repos/$owner/$name", params: { owner, name } });
            }}
          />
        </Panel>
      )}
    </div>
  );
}

const stop = (e: MouseEvent) => e.stopPropagation();

function Quiet({ off, children }: { off: boolean; children: ReactNode }) {
  return <span className={cn(off && "opacity-50")}>{children}</span>;
}

function RepoCell({ row }: { row: Row }) {
  const [owner, name] = row.full_name.split("/");
  const off = row.enabled !== 1;
  const markers = [
    row.prompt && { label: "custom prompt", title: "This repo overrides the review prompt. See its Settings tab." },
    row.model && { label: "custom model", title: `Reviews run on ${row.model} instead of the global default.` },
  ].filter((m): m is { label: string; title: string } => !!m);

  return (
    <div className="flex min-w-0 items-center gap-2">
      {/* Phone only: the stacked row has no Last run column in view. */}
      <span className="sm:hidden">
        <StatusDot status={row.health?.last_status ?? "pending"} />
      </span>
      <Link
        to="/repos/$owner/$name"
        params={{ owner, name }}
        onClick={stop}
        className={cn(
          "min-w-0 truncate rounded-sm font-mono transition-colors focus-ring",
          off ? "text-zinc-500 hover:text-zinc-300" : "text-zinc-100 hover:text-white",
        )}
      >
        {row.full_name}
      </Link>
      {markers.map((m) => (
        <span
          key={m.label}
          title={m.title}
          className="hidden shrink-0 cursor-help rounded border border-zinc-800 px-1.5 text-meta text-zinc-500 lg:inline"
        >
          {m.label}
        </span>
      ))}
    </div>
  );
}

function LastRun({ row }: { row: Row }) {
  const h = row.health;
  if (!h?.last_run_at) return <span className="text-zinc-600">Never</span>;
  // ponytail: RepoHealthRow carries no run id, so this opens the repo's runs
  // instead of the run itself. Upgrade: add last_run_id to the health query.
  return (
    <Link
      to="/runs"
      search={{ repo: row.full_name }}
      onClick={stop}
      title={`${h.last_status ?? "unknown"}, ${new Date(h.last_run_at * 1000).toLocaleString()}`}
      className={cn(
        "inline-flex items-center gap-2 rounded-sm tabular-nums transition-colors hover:text-zinc-100 focus-ring",
        row.enabled !== 1 && "opacity-50",
      )}
    >
      <StatusDot status={h.last_status ?? "pending"} />
      {timeAgo(h.last_run_at)}
    </Link>
  );
}

function AutoReviewCell({ row }: { row: Row }) {
  const toggle = useAutoReviewToggle(row);
  const on = row.enabled === 1;
  const hint = on
    ? row.level === "custom"
      ? "Agents set individually in this repo's Settings tab."
      : AUTOMATION_LEVELS.find((l) => l.value === row.level)?.hint
    : "Paused: no automatic runs. /fouine commands still work.";
  return (
    // stopPropagation on the wrapper: the switch sits inside a clickable row.
    <div className="flex items-center gap-2.5 sm:justify-start justify-end" onClick={stop}>
      <Switch
        checked={on}
        disabled={toggle.isPending}
        onCheckedChange={(v) => toggle.mutate(v)}
        aria-label={`Auto-review ${row.full_name}`}
      />
      <span title={hint} className={cn("cursor-help truncate text-label", on ? "text-zinc-400" : "text-zinc-600")}>
        {on ? LEVEL_WORDS[row.level] : "Paused"}
      </span>
    </div>
  );
}

function RegisterForm({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState("");
  const [installId, setInstallId] = useState("");
  const [touched, setTouched] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);

  const nameError =
    touched && !/^[\w.-]+\/[\w.-]+$/.test(fullName.trim())
      ? "Use owner/name, as in the GitHub URL."
      : undefined;
  const idError =
    touched && !/^\d+$/.test(installId.trim())
      ? "Digits only, e.g. 12345678."
      : undefined;

  const create = useMutation({
    mutationFn: () =>
      api.repos.create({ full_name: fullName.trim(), installation_id: Number(installId.trim()) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      onClose();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!/^[\w.-]+\/[\w.-]+$/.test(fullName.trim()) || !/^\d+$/.test(installId.trim())) return;
    create.mutate();
  };

  return (
    <Panel
      padded
      label="Register repository"
      actions={
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-sm p-0.5 text-zinc-500 transition-colors hover:text-zinc-200 focus-ring"
        >
          <X size={14} />
        </button>
      }
    >
      <form noValidate onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && onClose()} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_18rem]">
          <Field label="Repository" hint="owner/name, as on GitHub." error={nameError}>
            <Input
              ref={first}
              placeholder="acme/widgets"
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </Field>
          <Field
            label="Installation id"
            hint="The number ending the app's installation URL on GitHub."
            error={idError}
          >
            <Input
              inputMode="numeric"
              placeholder="12345678"
              autoComplete="off"
              className="tabular-nums"
              value={installId}
              onChange={(e) => setInstallId(e.target.value)}
            />
          </Field>
        </div>
        {create.isError && (
          <p role="alert" className="text-row text-red-300">
            Couldn't register: {create.error.message}. Check the installation id belongs to an install that
            can see this repo, then try again.
          </p>
        )}
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={create.isPending}>
            {create.isPending ? "Registering…" : "Register"}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function TableSkeleton() {
  const bar = "rounded bg-zinc-800/70 animate-pulse motion-reduce:animate-none";
  return (
    <ul aria-busy="true" aria-label="Loading" className="divide-y divide-zinc-800/70">
      <li className="h-9" />
      {Array.from({ length: 4 }).map((_, i) => (
        <li key={i} className="flex items-center gap-6 px-gutter py-row">
          <div className={cn(bar, "h-3.5")} style={{ width: `${30 - ((i * 7) % 12)}%` }} />
          <div className={cn(bar, "ml-auto h-3.5 w-16")} />
          <div className={cn(bar, "hidden h-3.5 w-10 sm:block")} />
          <div className={cn(bar, "hidden h-3.5 w-10 sm:block")} />
          <div className={cn(bar, "h-5 w-9 rounded-full")} />
        </li>
      ))}
    </ul>
  );
}
