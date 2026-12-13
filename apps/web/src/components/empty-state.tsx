import type { ReactNode } from "react";
import { CircleAlert, Inbox, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

// The three non-content states, each with its designed shape. Dashed borders
// mark them as "not content" when they stand alone; inside a Panel pass
// framed={false} and let the panel's border do it.

/** Nothing here yet — and what to do about it. Teach, don't shrug. */
export function EmptyState({
  title,
  hint,
  icon: Icon = Inbox,
  action,
  framed = true,
  compact,
  className,
}: {
  title: ReactNode;
  /** The exact next step: "Comment /fouine on a PR to start one." */
  hint?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  framed?: boolean;
  /** Tighter vertical padding, for a list section rather than a page. */
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-1.5 px-gutter text-center",
        compact ? "py-6" : "py-12",
        framed && "rounded-lg border border-dashed border-zinc-800",
        className,
      )}
    >
      <Icon size={18} className="mb-1 text-zinc-600" aria-hidden />
      <p className="text-body text-zinc-300">{title}</p>
      {hint && <p className="max-w-sm text-label text-zinc-500 text-pretty">{hint}</p>}
      {action && <div className="mt-2.5">{action}</div>}
    </div>
  );
}

/** Something broke: say what, say how to fix it, offer Retry. Never a bare message. */
export function ErrorState({
  title = "Couldn't load this",
  cause,
  remedy,
  onRetry,
  retrying,
  framed = true,
  className,
}: {
  title?: ReactNode;
  /** What went wrong. An Error shows its message. */
  cause?: ReactNode | Error;
  /** What the user can do: "Check the server is running, then retry." */
  remedy?: ReactNode;
  onRetry?: () => void;
  retrying?: boolean;
  framed?: boolean;
  className?: string;
}) {
  const causeText = cause instanceof Error ? cause.message : cause;
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-start gap-3 px-gutter py-4 sm:flex-row sm:items-center",
        framed && "rounded-lg border border-dashed border-red-900/60",
        className,
      )}
    >
      <CircleAlert size={16} className="mt-0.5 shrink-0 text-red-400 sm:mt-0" aria-hidden />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-body text-zinc-200">{title}</p>
        {causeText && <p className="break-words font-mono text-label text-red-300/80">{causeText}</p>}
        {remedy && <p className="text-label text-zinc-500">{remedy}</p>}
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} disabled={retrying} className="shrink-0">
          Retry
        </Button>
      )}
    </div>
  );
}

const BAR = "rounded bg-zinc-800/70 animate-pulse motion-reduce:animate-none";

/**
 * Loading rows shaped like RunRow (pill, two text lines, right-hand meta), so
 * loading → loaded doesn't jump. Wrap in a Panel like the real list.
 */
export function RowSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <ul aria-busy="true" aria-label="Loading" className={cn("divide-y divide-zinc-800/70", className)}>
      {Array.from({ length: rows }).map((_, i) => (
        <li key={i} className="flex items-center gap-3 px-gutter py-row">
          <div className={cn(BAR, "h-5 w-20 shrink-0 rounded-full")} />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className={cn(BAR, "h-3.5 max-w-56")} style={{ width: `${70 - ((i * 13) % 30)}%` }} />
            <div className={cn(BAR, "h-3 max-w-80")} style={{ width: `${85 - ((i * 17) % 35)}%` }} />
          </div>
          <div className={cn(BAR, "hidden h-3.5 w-14 shrink-0 md:block")} />
          <div className={cn(BAR, "h-3.5 w-12 shrink-0")} />
        </li>
      ))}
    </ul>
  );
}
