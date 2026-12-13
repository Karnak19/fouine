import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";

// Layout for /insights/*: ONE page header ("Insights") whose right side is the
// Stats / Build switch, then whichever screen is open. The screens draw
// no heading of their own — the meta line under the title says what the open
// tab is for, so the page reads as one page with two views, not two pages
// stacked under a tab bar. Sub-routes, not `?tab=`, so each view keeps its own
// URL state. Chat used to be a third tab; it is its own page (/chat) now.
//
// Selected tab is neutral, not ember: it is a view switch, like the settings
// section index, not nav (the sidebar's Insights item already carries ember).

const TABS = [
  { to: "/insights/stats", label: "Stats", meta: "Cost, speed and reliability, sliced by time, repo and model." },
  { to: "/insights/build", label: "Build", meta: "Describe a dashboard in a sentence. The next sentence edits it." },
] as const;

export function InsightsLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const active = TABS.find((t) => pathname === t.to || pathname.startsWith(`${t.to}/`));

  return (
    <div className="space-y-7">
      <PageHeader
        className="shrink-0"
        title="Insights"
        meta={active?.meta}
        actions={
          <nav aria-label="Insights">
            <ul className="inline-flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-900/40 p-0.5">
              {TABS.map((t) => {
                const on = t === active;
                return (
                  <li key={t.to}>
                    <Link
                      to={t.to}
                      aria-current={on ? "page" : undefined}
                      className={cn(
                        "flex h-7 items-center rounded-md px-3 text-row font-medium transition-colors focus-ring",
                        on ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-200",
                      )}
                    >
                      {t.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        }
      />
      <Outlet />
    </div>
  );
}
