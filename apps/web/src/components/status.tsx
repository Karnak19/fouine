import { cn } from "@/lib/utils";
import { agentOf, AGENTS, type AgentKind } from "@/lib/agents";
import { triggerLabel } from "@/lib/format";

// The run-status grammar, in one place. Every pill, dot and row reads from
// STATUS so "running" can only ever be drawn one way.
//   running  ember, breathing dot — the one live thing on the page
//   completed emerald
//   failed   red
//   skipped  sky, muted — nothing ran, nothing to see
//   pending  zinc
// Colour is never the only signal: the pill always carries its label, and the
// bare dot carries it as an accessible name.

export type RunStatus = "pending" | "running" | "completed" | "failed" | "skipped";

const STATUS: Record<RunStatus, { label: string; dot: string; pill: string }> = {
  running: {
    label: "running",
    dot: "bg-status-running pulse-running",
    pill: "bg-ember-950/60 text-ember-300 ring-ember-800/50",
  },
  completed: {
    label: "completed",
    dot: "bg-status-done",
    pill: "bg-emerald-950/40 text-emerald-300 ring-emerald-800/40",
  },
  failed: {
    label: "failed",
    dot: "bg-status-failed",
    pill: "bg-red-950/40 text-red-300 ring-red-800/45",
  },
  skipped: {
    label: "skipped",
    dot: "bg-status-skipped/70",
    pill: "bg-sky-950/30 text-sky-300/80 ring-sky-900/50",
  },
  pending: {
    label: "pending",
    dot: "bg-status-pending",
    pill: "bg-zinc-800/60 text-zinc-400 ring-zinc-700/50",
  },
};

export function isRunStatus(s: string): s is RunStatus {
  return s in STATUS;
}

function meta(status: string) {
  return isRunStatus(status) ? STATUS[status] : { ...STATUS.pending, label: status };
}

/** The 6px status dot on its own — for dense spots where the label sits elsewhere. */
export function StatusDot({ status, className }: { status: string; className?: string }) {
  const m = meta(status);
  return (
    <span
      role="img"
      aria-label={m.label}
      className={cn("inline-block size-1.5 shrink-0 rounded-full", m.dot, className)}
    />
  );
}

/** Dot + label pill. The single source of truth for how a run status looks. */
export function StatusPill({
  status,
  label,
  size = "md",
  className,
}: {
  status: string;
  /** Override the word, e.g. "retrying". The colour still follows `status`. */
  label?: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const m = meta(status);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium ring-1 ring-inset tabular-nums",
        size === "md" ? "px-2 py-0.5 text-label" : "px-1.5 py-px text-meta",
        m.pill,
        className,
      )}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", m.dot)} />
      {label ?? m.label}
    </span>
  );
}

export type Severity = "blocking" | "question" | "nit";

// The Severity Rule: blocking = red, question = amber, nit = muted zinc — the
// same mapping as SEVERITY_COLORS in the charts.
const SEVERITY: Record<Severity, string> = {
  blocking: "border-red-900/70 bg-red-950/40 text-red-300",
  question: "border-amber-900/60 bg-amber-950/30 text-amber-300",
  nit: "border-zinc-700/80 bg-zinc-900 text-zinc-400",
};

/** Finding severity. Same family as StatusPill but squared and dot-less. */
export function SeverityTag({ severity, className }: { severity: string; className?: string }) {
  const tone = SEVERITY[severity as Severity] ?? SEVERITY.nit;
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded border px-1.5 py-px text-meta font-medium",
        tone,
        className,
      )}
    >
      {severity}
    </span>
  );
}

const CHIP = "inline-flex items-center whitespace-nowrap rounded bg-zinc-800/80 px-1.5 py-px text-meta";

/** Which agent ran it. Pass the run's raw `trigger`, or the agent key directly. */
export function AgentChip({
  trigger,
  agent,
  className,
}: {
  trigger?: string | null;
  agent?: AgentKind;
  className?: string;
}) {
  const key = agent ?? agentOf(trigger);
  return <span className={cn(CHIP, "text-zinc-300", className)}>{AGENTS[key].name}</span>;
}

/** What started it: opened, push, /fouine, retry… Renders nothing without a trigger. */
export function TriggerChip({ trigger, className }: { trigger: string | null | undefined; className?: string }) {
  const label = triggerLabel(trigger ?? null);
  if (!label) return null;
  return <span className={cn(CHIP, "text-zinc-400", label.startsWith("/") && "font-mono", className)}>{label}</span>;
}
