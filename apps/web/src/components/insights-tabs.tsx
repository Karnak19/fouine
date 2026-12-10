import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { isFullHeightRoute } from "@/components/shell";

// Layout for /insights/*: a three-way tab bar over whichever screen is open.
// The screens (stats, chat, build) render exactly as they did standalone; this
// only adds the bar above them. Sub-routes, not `?tab=`, so each keeps its own
// URL state and the shell's FULL_HEIGHT_ROUTES can match /insights/chat.
//
// Selected tab is neutral, not ember: it is a view switch, like the settings
// section index, not nav (the sidebar's Insights item already carries ember).

const TABS = [
  { to: "/insights/stats", label: "Stats" },
  { to: "/insights/chat", label: "Chat" },
  { to: "/insights/build", label: "Build" },
] as const;

export function InsightsLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Chat owns its height (internal scroll, stuck composer); the chain of
  // flex-1/min-h-0 boxes has to continue through this layout to reach it.
  const fullHeight = isFullHeightRoute(pathname);
  return (
    <div className={fullHeight ? "flex min-h-0 flex-1 flex-col gap-6" : "space-y-6"}>
      <nav aria-label="Insights" className="shrink-0">
        <ul className="inline-flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-900/40 p-0.5">
          {TABS.map((t) => {
            const active = pathname === t.to || pathname.startsWith(`${t.to}/`);
            return (
              <li key={t.to}>
                <Link
                  to={t.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-7 items-center rounded-md px-3 text-row font-medium transition-colors focus-ring",
                    active ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-200",
                  )}
                >
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {fullHeight ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <Outlet />
        </div>
      ) : (
        <Outlet />
      )}
    </div>
  );
}
