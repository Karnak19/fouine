import { cn } from "@/lib/utils";

// A small view switch (range, agent filter): same shape as the Insights tabs,
// neutral when selected — it filters a view, it isn't navigation.
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  /** Accessible name for the group. */
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/40 p-0.5 [scrollbar-width:none]",
        className,
      )}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex h-7 shrink-0 items-center rounded-md px-2.5 text-row font-medium whitespace-nowrap transition-colors focus-ring",
              active ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-200",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
