import { useState } from "react";
import { ChevronRight, ExternalLink, MessageSquareText } from "lucide-react";
import type { FindingRow } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Markdown } from "@/components/markdown";
import { Panel } from "@/components/panel";
import { SeverityTag, type Severity } from "@/components/status";
import { EmptyState, ErrorState } from "@/components/empty-state";

// A run's review output: the verdict and summary, then the inline findings
// grouped by severity (blocking first) and, inside each, by file. Rows, not
// cards — a review with twenty nits should scan like a compiler's output.

const ORDER: Severity[] = ["blocking", "question", "nit"];
const PLURAL: Record<Severity, string> = { blocking: "blocking", question: "questions", nit: "nits" };

// GitHub's review event, said in words.
const VERDICT: Record<string, { label: string; tone: string }> = {
  APPROVE: { label: "Approved", tone: "text-emerald-300" },
  REQUEST_CHANGES: { label: "Requested changes", tone: "text-red-300" },
  COMMENT: { label: "Commented", tone: "text-zinc-200" },
};

function severityOf(f: FindingRow): Severity {
  return f.severity === "blocking" || f.severity === "question" ? f.severity : "nit";
}

/** "path → findings" in path order, line order inside a path. */
function byFile(rows: FindingRow[]): [string, FindingRow[]][] {
  const files = new Map<string, FindingRow[]>();
  for (const f of [...rows].sort((a, b) => (a.line ?? 0) - (b.line ?? 0))) {
    const key = f.path ?? "";
    files.set(key, [...(files.get(key) ?? []), f]);
  }
  return [...files.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function RunFindings({
  findings,
  error,
  onRetry,
  prUrl,
  inProgress,
}: {
  findings: FindingRow[] | undefined;
  error: Error | null;
  onRetry: () => void;
  /** The PR on GitHub; comment anchors hang off it. */
  prUrl: string;
  inProgress: boolean;
}) {
  if (error)
    return (
      <Panel label="Findings">
        <ErrorState
          framed={false}
          title="Couldn't load findings"
          cause={error}
          remedy="The run itself is fine; check the server is reachable, then retry."
          onRetry={onRetry}
        />
      </Panel>
    );
  if (findings == null) return <FindingsSkeleton />;

  const summary = findings.find((f) => f.kind === "summary");
  const inline = findings.filter((f) => f.kind === "inline");
  const comments = findings.filter((f) => f.kind === "comment");

  if (!summary && inline.length === 0 && comments.length === 0)
    return (
      <Panel label="Findings">
        <EmptyState
          compact
          framed={false}
          icon={MessageSquareText}
          title={inProgress ? "No findings posted yet" : "This review posted no findings"}
          hint={inProgress ? "They appear here as the reviewer posts them." : undefined}
        />
      </Panel>
    );

  return (
    <div className="space-y-7">
      {summary && <Summary summary={summary} prUrl={prUrl} />}
      {inline.length > 0 && <InlineFindings rows={inline} prUrl={prUrl} />}
      {comments.length > 0 && (
        <Panel label="PR comments" count={comments.length} divided>
          {comments.map((f) => (
            <div key={f.id} className="px-gutter py-3">
              <Markdown>{f.body}</Markdown>
            </div>
          ))}
        </Panel>
      )}
    </div>
  );
}

function Summary({ summary, prUrl }: { summary: FindingRow; prUrl: string }) {
  const verdict = VERDICT[summary.event ?? "COMMENT"] ?? { label: summary.event ?? "Commented", tone: "text-zinc-200" };
  return (
    <Panel
      label="Review"
      actions={
        summary.github_review_id != null && (
          <a
            href={`${prUrl}#pullrequestreview-${summary.github_review_id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded text-zinc-500 transition-colors hover:text-zinc-200 focus-ring"
          >
            On GitHub <ExternalLink size={11} aria-hidden />
          </a>
        )
      }
    >
      <div className="border-b border-zinc-800/70 px-gutter py-2.5">
        <span className={cn("text-row font-medium", verdict.tone)}>{verdict.label}</span>
      </div>
      <div className="px-gutter py-3.5">
        <Markdown>{summary.body}</Markdown>
      </div>
    </Panel>
  );
}

function InlineFindings({ rows, prUrl }: { rows: FindingRow[]; prUrl: string }) {
  const groups = ORDER.map((s) => [s, rows.filter((f) => severityOf(f) === s)] as const).filter(([, r]) => r.length);
  // Nits start folded when there's anything more important above them.
  const onlyNits = groups.length === 1 && groups[0]![0] === "nit";
  const [open, setOpen] = useState<Record<Severity, boolean>>({ blocking: true, question: true, nit: onlyNits });

  return (
    <Panel
      label="Findings"
      count={rows.length}
      actions={
        <span className="flex items-center gap-3 tabular-nums text-zinc-500">
          {groups.map(([s, r]) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <SeverityDot severity={s} />
              {r.length} {r.length === 1 ? s : PLURAL[s]}
            </span>
          ))}
        </span>
      }
      divided
    >
      {groups.map(([s, r]) => (
        <section key={s}>
          <button
            type="button"
            aria-expanded={open[s]}
            onClick={() => setOpen((o) => ({ ...o, [s]: !o[s] }))}
            className="flex w-full items-center gap-2 bg-zinc-900/50 px-gutter py-2 text-left transition-colors hover:bg-zinc-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer"
          >
            <ChevronRight
              size={14}
              aria-hidden
              className={cn("shrink-0 text-zinc-500 transition-transform", open[s] && "rotate-90")}
            />
            <SeverityTag severity={s} />
            <span className="text-label tabular-nums text-zinc-500">{r.length}</span>
          </button>
          {open[s] && (
            <div className="divide-y divide-zinc-800/50">
              {byFile(r).map(([path, items]) => (
                <div key={path} className="py-1.5">
                  <div className="truncate px-gutter pt-1 pb-0.5 font-mono text-label text-zinc-400" title={path}>
                    {path || "(no file)"}
                  </div>
                  <ul>
                    {items.map((f) => (
                      <FindingLine key={f.id} f={f} prUrl={prUrl} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
    </Panel>
  );
}

function FindingLine({ f, prUrl }: { f: FindingRow; prUrl: string }) {
  const href = f.github_comment_id != null ? `${prUrl}#discussion_r${f.github_comment_id}` : `${prUrl}/files`;
  return (
    <li className="group flex gap-3 px-gutter py-1.5">
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        title={f.github_comment_id != null ? "Open the comment on GitHub" : "Open the diff on GitHub"}
        className="w-12 shrink-0 rounded pt-0.5 text-right font-mono text-label tabular-nums text-zinc-500 transition-colors hover:text-ember-300 focus-ring"
      >
        {f.line != null ? `L${f.line}` : "—"}
      </a>
      <div className="min-w-0 flex-1 [&_p]:my-0 [&_p+p]:mt-2">
        <Markdown>{f.body}</Markdown>
      </div>
    </li>
  );
}

const DOT: Record<Severity, string> = {
  blocking: "bg-red-400",
  question: "bg-amber-400",
  nit: "bg-zinc-500",
};
function SeverityDot({ severity }: { severity: Severity }) {
  return <span aria-hidden className={cn("size-1.5 rounded-full", DOT[severity])} />;
}

function FindingsSkeleton() {
  const bar = "rounded bg-zinc-800/70 animate-pulse motion-reduce:animate-none";
  return (
    <Panel label="Findings">
      <div aria-busy="true" aria-label="Loading findings" className="space-y-3 px-gutter py-3.5">
        <div className={cn(bar, "h-3.5 w-28")} />
        <div className={cn(bar, "h-3 w-3/4")} />
        <div className={cn(bar, "h-3 w-2/3")} />
        <div className={cn(bar, "h-3 w-1/2")} />
      </div>
    </Panel>
  );
}
