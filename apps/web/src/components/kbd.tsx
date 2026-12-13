import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const GLYPH: Record<string, string> = {
  mod: typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl",
  shift: "⇧",
  alt: "⌥",
  enter: "↵",
  escape: "Esc",
  arrowup: "↑",
  arrowdown: "↓",
};

/**
 * A key cap. `<Kbd>j</Kbd>`, or `<Kbd keys="g i" />` / `<Kbd keys="mod+k" />`
 * using the same spec strings as useHotkey — chords render as two caps with a
 * quiet "then" between them.
 */
export function Kbd({ keys, children, className }: { keys?: string; children?: ReactNode; className?: string }) {
  const cap = (k: ReactNode, key?: string) => (
    <kbd
      key={key}
      className={cn(
        "inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded border border-zinc-700/80 bg-zinc-900 px-1 font-sans text-meta leading-none text-zinc-400",
        className,
      )}
    >
      {k}
    </kbd>
  );
  if (keys == null) return cap(children);
  const steps = keys.trim().split(/\s+/);
  return (
    <span className="inline-flex items-center gap-1">
      {steps.map((step, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="text-meta text-zinc-600">then</span>}
          <span className="inline-flex items-center gap-0.5">
            {step.split("+").map((k, j) => cap(GLYPH[k.toLowerCase()] ?? (k.length === 1 ? k.toUpperCase() : k), String(j)))}
          </span>
        </Fragment>
      ))}
    </span>
  );
}
