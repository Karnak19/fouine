import type { LiveStatus } from "@/lib/live";
import { cn } from "@/lib/utils";

// Connection health for the live event stream (SSE). Green, not ember: this is
// the pipe being up, not work running (the Two Greens Rule in DESIGN.md — the
// live green is a different token from "completed" emerald).
//
// LiveIndicator is the one to use: small, meant for the shell footer, so pages
// stop each drawing their own. LiveBadge is the old page-header variant, kept
// so existing screens compile; it renders the same thing.

const META: Record<LiveStatus, { label: string; dot: string; text: string }> = {
  connecting: { label: "connecting", dot: "bg-zinc-500 pulse-running", text: "text-zinc-500" },
  live: { label: "live", dot: "bg-live", text: "text-zinc-500" },
  reconnecting: { label: "reconnecting…", dot: "bg-amber-400 pulse-running", text: "text-amber-300/90" },
  offline: { label: "offline", dot: "bg-zinc-600", text: "text-zinc-500" },
  error: { label: "connection error", dot: "bg-red-400", text: "text-red-300" },
};

export function LiveIndicator({ status, className }: { status: LiveStatus; className?: string }) {
  const m = META[status];
  return (
    <span
      role="status"
      className={cn("inline-flex items-center gap-1.5 text-meta tabular-nums", m.text, className)}
      title={`Live updates: ${m.label}`}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", m.dot)} />
      {m.label}
    </span>
  );
}

export function LiveBadge({ status }: { status: LiveStatus }) {
  return <LiveIndicator status={status} className="text-label" />;
}
