import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

// Every page opens with this. Two groups, never three: the left group is the
// identity (title, its status right beside it, the meta line under it), the
// right group is actions. On a narrow screen the actions wrap under the title
// instead of squeezing it, and nothing ever floats in the middle.

export function PageHeader({
  title,
  mono,
  back,
  meta,
  status,
  actions,
  className,
}: {
  title: ReactNode;
  /** Identity strings (owner/repo#12) read in mono; page names don't. */
  mono?: boolean;
  /** Parent page link shown above the title, e.g. { to: "/reviews", label: "Reviews" }. */
  back?: { to: string; label: string };
  /** One quiet line under the title: counts, timestamps, a description. */
  meta?: ReactNode;
  /** Sits right after the title, baseline-aligned: a StatusPill, LiveIndicator… */
  status?: ReactNode;
  /** Right-aligned buttons. Put the one primary action last. */
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("space-y-2", className)}>
      {back && (
        <Link
          to={back.to}
          className="-ml-1 inline-flex items-center gap-0.5 rounded px-1 text-label text-zinc-500 transition-colors hover:text-zinc-200 focus-ring"
        >
          <ChevronLeft size={14} aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex min-w-0 items-center gap-3">
            <h1
              className={cn(
                "min-w-0 truncate text-headline text-zinc-50",
                mono ? "font-mono font-semibold tracking-tight" : "font-bold",
              )}
              title={typeof title === "string" ? title : undefined}
            >
              {title}
            </h1>
            {status && <div className="flex shrink-0 items-center gap-2">{status}</div>}
          </div>
          {meta && <div className="mt-1 text-row text-zinc-500 tabular-nums">{meta}</div>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
