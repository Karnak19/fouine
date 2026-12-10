import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// The one bordered container. Replaces every hand-rolled
// `rounded-lg border border-zinc-800 bg-zinc-900/40`. Flat (no shadow — the
// Flat Field Rule), and never nested: a Panel inside a Panel is always wrong.
//
// Tone tints the whole container instead of lifting it:
//   running  ember border on an ember wash — live work is here
//   alarm    red border on a red wash — something needs you
// Use a tone only while the state holds; an idle panel goes back to default.

export type PanelTone = "default" | "running" | "alarm";

const TONE: Record<PanelTone, string> = {
  default: "border-zinc-800 bg-zinc-900/40",
  running: "border-ember-800/50 bg-ember-950/25",
  alarm: "border-red-900/50 bg-red-950/20",
};

const DIVIDE: Record<PanelTone, string> = {
  default: "divide-zinc-800/70",
  running: "divide-ember-900/50",
  alarm: "divide-red-950/70",
};

export function Panel({
  label,
  count,
  actions,
  tone = "default",
  padded,
  divided,
  as: As = "section",
  className,
  bodyClassName,
  children,
}: {
  /** Small-caps label above the body. Omit for a bare container. */
  label?: ReactNode;
  /** Tabular count after the label. */
  count?: number;
  /** Right side of the label row: a link or small ghost button. */
  actions?: ReactNode;
  tone?: PanelTone;
  /** px-4 py-3.5 body padding. Off by default: lists and tables run edge to edge. */
  padded?: boolean;
  /** Hairline dividers between direct children (rows, stacked sections). */
  divided?: boolean;
  as?: "section" | "div";
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    // min-w-0: as a grid/flex child the panel must shrink, so a wide table
    // scrolls inside it instead of pushing the page sideways on a phone.
    <As className={cn("min-w-0 space-y-2.5", className)}>
      {(label || actions) && (
        <SectionLabel count={count} actions={actions}>
          {label}
        </SectionLabel>
      )}
      <div
        className={cn(
          "overflow-hidden rounded-lg border",
          TONE[tone],
          padded && "px-gutter py-3.5",
          divided && ["divide-y", DIVIDE[tone]],
          bodyClassName,
        )}
      >
        {children}
      </div>
    </As>
  );
}

/** Quiet small-caps label: section headings, stat names, column groups. */
export function SectionLabel({
  children,
  count,
  actions,
  as: As = "h2",
  className,
}: {
  children: ReactNode;
  count?: number;
  actions?: ReactNode;
  as?: "h2" | "h3" | "div";
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-5 items-center gap-3", className)}>
      <As className="flex items-baseline gap-1.5 text-label font-medium uppercase tracking-wide text-zinc-500">
        {children}
        {count != null && <span className="tabular-nums text-zinc-600">{count}</span>}
      </As>
      {actions && <div className="ml-auto flex items-center gap-2 text-label">{actions}</div>}
    </div>
  );
}
