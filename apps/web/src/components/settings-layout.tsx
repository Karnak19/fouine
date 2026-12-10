import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Settings-shaped pages (global settings, a repo's settings): a sticky section
// index on the left that follows the scroll, and the sections themselves in
// one 720px form column. On a phone the index becomes a sticky, horizontally
// scrolling strip of section links above the content.
//
//   <SettingsLayout sections={[{ id: "provider", label: "Provider" }, …]}>
//     <SettingsSection id="provider" title="Provider" description="…">…</SettingsSection>
//   </SettingsLayout>
//
// Section ids double as URL hashes, so /settings#prompts deep-links.

export interface SettingsNavItem {
  id: string;
  label: string;
}

export function SettingsLayout({
  sections,
  children,
  className,
}: {
  sections: SettingsNavItem[];
  children: ReactNode;
  className?: string;
}) {
  const active = useScrollSpy(sections.map((s) => s.id));

  const go = (id: string) => (e: MouseEvent) => {
    const el = document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    history.replaceState(null, "", `#${id}`);
  };

  const link = (s: SettingsNavItem, mobile: boolean) => (
    <a
      key={s.id}
      href={`#${s.id}`}
      onClick={go(s.id)}
      aria-current={active === s.id ? "location" : undefined}
      className={cn(
        "rounded-md text-row transition-colors focus-ring",
        mobile ? "shrink-0 px-2.5 py-1.5" : "block px-2.5 py-1.5",
        // Active is a quiet neutral fill: the shell's nav already owns the ember.
        active === s.id ? "bg-zinc-800/70 text-zinc-50" : "text-zinc-400 hover:bg-zinc-800/40 hover:text-zinc-200",
      )}
    >
      {s.label}
    </a>
  );

  return (
    <div className={cn("lg:grid lg:grid-cols-[10rem_minmax(0,var(--container-form))] lg:gap-12", className)}>
      <nav aria-label="Sections" className="hidden lg:block">
        <div className="sticky top-6 space-y-0.5">{sections.map((s) => link(s, false))}</div>
      </nav>
      {/* -mx/px match the shell's content padding (px-4, md:px-8) so the strip runs edge to edge. */}
      <nav
        aria-label="Sections"
        className="sticky top-0 z-10 -mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-zinc-800/80 bg-zinc-950/95 px-4 py-2 md:-mx-8 md:px-8 backdrop-blur lg:hidden [scrollbar-width:none]"
      >
        {sections.map((s) => link(s, true))}
      </nav>
      <div className="min-w-0 max-w-form space-y-12">{children}</div>
    </div>
  );
}

/** One settings section: title + one-line description, then its fields. */
export function SettingsSection({
  id,
  title,
  description,
  actions,
  children,
}: {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  /** Right of the title: a Save button scoped to this section, a reset link. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    // scroll-mt clears the sticky mobile strip when jumping to a hash.
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-16 lg:scroll-mt-6">
      <div className="mb-5 flex items-start gap-4 border-b border-zinc-800/80 pb-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <h2 id={`${id}-title`} className="text-title font-semibold text-zinc-100">
            {title}
          </h2>
          {description && <p className="text-row text-zinc-500 text-pretty">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      <div className="space-y-6">{children}</div>
    </section>
  );
}

/**
 * The id of the section currently being read: the last one whose top has
 * crossed the upper third of the viewport. Works with any scroll container
 * (the shell scrolls <main>, not the window), since it observes intersection
 * with the viewport rather than listening to a particular element's scroll.
 */
function useScrollSpy(ids: string[]): string | undefined {
  const [active, setActive] = useState<string | undefined>(ids[0]);
  const key = ids.join("|");
  useEffect(() => {
    const els = key
      .split("|")
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el != null);
    if (els.length === 0) return;
    const visible = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visible.set(e.target.id, e.isIntersecting);
        // First section (in document order) inside the reading band wins;
        // if none is, keep the previous answer — we're mid-section.
        const hit = els.find((el) => visible.get(el.id));
        if (hit) setActive(hit.id);
      },
      { rootMargin: "-15% 0px -60% 0px" },
    );
    for (const el of els) io.observe(el);
    return () => io.disconnect();
  }, [key]);
  return active;
}
