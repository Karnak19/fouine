import * as React from "react";
import {
  createRootRoute,
  createRoute,
  lazyRouteComponent,
  Link,
  Outlet,
  redirect,
  useMatches,
  useRouterState,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useTitle } from "../lib/title";
import { Button } from "../components/ui/button";
import { validateStatsSearch } from "../lib/stats-search";
import { validateReviewsSearch } from "../lib/reviews-search";
import { CommandPalette } from "../components/command-palette";
import { ShortcutSheet } from "../components/shortcut-sheet";
import { InsightsLayout } from "../components/insights-tabs";
import {
  isFullHeightRoute,
  MobileHeader,
  MobileTabBar,
  Sidebar,
  useNavHotkeys,
  useShellCounts,
} from "../components/shell";

// `staticData.title` per route below, resolved with that match's params so
// detail pages can fold in the id/owner/name without a route file needing to
// know about <title>.
declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    title?: (params: Record<string, string>) => string;
  }
}

// Two layouts, deliberately kept apart rather than unified.
//
// Every page except chat is a plain content block: it grows with its content
// and <main> does the scrolling. Its bottom padding has to clear the fixed
// mobile tab bar, which only works because the padding sits at the end of the
// scrolled content.
//
// Chat (/chat, see FULL_HEIGHT_ROUTES in components/shell.tsx) is the
// opposite: the thread viewport scrolls internally and the composer sticks to
// its bottom, so this box must have a *bounded* height for `h-full` inside it
// to mean anything (`flex-1 min-h-0`). The tab-bar clearance then has to be
// exactly the bar's height — padding here shrinks the box rather than
// trailing the content, so the roomy `pb-24` would leave a dead gap above the
// bar instead of breathing room under the last message.
//
// Making every route `flex-1 min-h-0` would look tidier but quietly breaks the
// long pages: their overflow escapes the box, so `pb-24` would end up floating
// mid-page and content would run under the tab bar.
//
// Both cap at `max-w-content` and centre, so every screen shares one column.
function contentClass(fullHeight: boolean) {
  const base = "mx-auto w-full max-w-content px-4 py-6 md:px-8 md:py-8";
  return fullHeight
    ? `${base} flex min-h-0 flex-1 flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-8`
    : `${base} pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-8`;
}

function RootLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isFullHeight = isFullHeightRoute(pathname);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const counts = useShellCounts();
  useNavHotkeys();

  const matches = useMatches();
  const leaf = matches[matches.length - 1];
  useTitle(leaf?.staticData.title?.(leaf.params as Record<string, string>));

  const openPalette = React.useCallback(() => setPaletteOpen(true), []);

  return (
    <div className="flex h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus-ring rounded-md bg-zinc-900 px-3 py-2 text-sm"
      >
        Skip to content
      </a>
      <Sidebar pathname={pathname} counts={counts} onOpenPalette={openPalette} />
      <main id="main" className="flex flex-1 flex-col overflow-auto">
        <MobileHeader pathname={pathname} counts={counts} onOpenPalette={openPalette} />
        <div className={contentClass(isFullHeight)}>
          <Outlet />
        </div>
      </main>
      <MobileTabBar pathname={pathname} counts={counts} />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <ShortcutSheet />
    </div>
  );
}

// Skeleton shown while a lazy route chunk loads — same grey pulse blocks as
// the existing per-page skeletons (see reviews.tsx's ReviewSkeleton), kept
// generic since it has to fit under any route.
function RoutePending() {
  return (
    <div className="space-y-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="h-10 rounded-md bg-zinc-800/60 animate-pulse" />
      ))}
    </div>
  );
}

function RouteNotFound() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-24 text-center">
      <h1 className="text-lg font-semibold text-zinc-200">Page not found</h1>
      <p className="text-sm text-zinc-500">There's nothing here.</p>
      <Link
        to="/"
        className="mt-2 text-sm text-zinc-400 hover:text-zinc-100 focus-ring rounded"
      >
        ← Inbox
      </Link>
    </div>
  );
}

function RouteError({ error, reset }: ErrorComponentProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-24 text-center">
      <h1 className="text-lg font-semibold text-zinc-200">Something went wrong</h1>
      <p className="text-sm text-zinc-500">This page hit an unexpected error.</p>
      <pre className="mt-2 max-w-full overflow-auto text-xs text-zinc-500">{error.message}</pre>
      <div className="mt-2 flex items-center gap-3">
        <Button size="sm" onClick={reset}>
          Reload
        </Button>
        <Link to="/" className="text-sm text-zinc-400 hover:text-zinc-100 focus-ring rounded">
          ← Inbox
        </Link>
      </div>
    </div>
  );
}

const rootRoute = createRootRoute({
  component: RootLayout,
  pendingComponent: RoutePending,
  notFoundComponent: RouteNotFound,
  errorComponent: RouteError,
});

// Only the inbox (the initial landing route) is imported eagerly — every
// other route lazy-loads its component so the first load doesn't pull in
// chat's streamdown/shiki or stats' charts/day-picker.
import DashboardPage from "./dashboard";

// Retired URLs (issue #200 route map). Client-side only: the server keeps
// serving the SPA shell for every non-asset path (dotted repo names under
// /repos/ included), and these bounce to the new home with the search kept.
// `replace` so Back doesn't land on the old URL and bounce forward again.
type RawSearch = Record<string, unknown>;

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  // Lot 2 swaps this for the Inbox screen; same URL.
  component: DashboardPage,
  staticData: { title: () => "Inbox" },
});

// --- runs ---------------------------------------------------------------------
const runsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/runs",
  component: lazyRouteComponent(() => import("./reviews")),
  validateSearch: validateReviewsSearch,
  staticData: { title: () => "Runs" },
});
const runDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/runs/$id",
  component: lazyRouteComponent(() => import("./review-detail")),
  staticData: { title: (p) => `Run #${p.id}` },
});
const reviewsRedirect = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reviews",
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/runs", search: search as RawSearch, replace: true });
  },
});
const reviewDetailRedirect = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reviews/$id",
  beforeLoad: ({ params, search }) => {
    throw redirect({ to: "/runs/$id", params: { id: params.id }, search: search as RawSearch, replace: true });
  },
});

// --- repos --------------------------------------------------------------------
const reposRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/repos",
  component: lazyRouteComponent(() => import("./repos")),
  staticData: { title: () => "Repos" },
});
const repoRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/repos/$owner/$name",
  component: lazyRouteComponent(() => import("./repo-detail")),
  staticData: { title: (p) => `${p.owner}/${p.name}` },
});
const repoSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/repos/$owner/$name/settings",
  component: lazyRouteComponent(() => import("./repo-settings")),
  staticData: { title: (p) => `${p.owner}/${p.name} settings` },
});
// The PR page is folded into Runs, filtered to that PR.
const prRedirect = createRoute({
  getParentRoute: () => rootRoute,
  path: "/repos/$owner/$name/pr/$number",
  beforeLoad: ({ params }) => {
    const pr = Number(params.number);
    throw redirect({
      to: "/runs",
      search: { repo: `${params.owner}/${params.name}`, ...(Number.isSafeInteger(pr) && pr > 0 ? { pr } : {}) },
      replace: true,
    });
  },
});

// No validateSearch: this page is deliberately not filter-driven.
const agentsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/agents",
  component: lazyRouteComponent(() => import("./agents")),
  staticData: { title: () => "Agents" },
});

// --- insights -----------------------------------------------------------------
// A layout route: the Stats / Build tab bar, then the screen.
const insightsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/insights",
  component: InsightsLayout,
});
const insightsIndexRoute = createRoute({
  getParentRoute: () => insightsRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/insights/stats", replace: true });
  },
});
const statsRoute = createRoute({
  getParentRoute: () => insightsRoute,
  path: "stats",
  component: lazyRouteComponent(() => import("./stats")),
  validateSearch: validateStatsSearch,
  staticData: { title: () => "Stats" },
});
// Lazy like chat and stats, and for a sharper reason: json-render and the
// whole build registry must not land in the shell bundle for the majority of
// visits that never open this page.
const buildRoute = createRoute({
  getParentRoute: () => insightsRoute,
  path: "build",
  component: lazyRouteComponent(() => import("./build")),
  staticData: { title: () => "Build" },
});
const statsRedirect = createRoute({
  getParentRoute: () => rootRoute,
  path: "/stats",
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/insights/stats", search: search as RawSearch, replace: true });
  },
});
// Chat lived under Insights for a while; it has its own nav item again.
const insightsChatRedirect = createRoute({
  getParentRoute: () => insightsRoute,
  path: "chat",
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/chat", search: search as RawSearch, replace: true });
  },
});
const buildRedirect = createRoute({
  getParentRoute: () => rootRoute,
  path: "/build",
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/insights/build", search: search as RawSearch, replace: true });
  },
});

// --- ask (chat) ------------------------------------------------------------------
// Lazy: streamdown/shiki stay out of the shell bundle. The only search param is
// `q`, a question handed over by the palette ("Ask fouine: …"): the page sends
// it once on mount, then drops it from the URL so a reload doesn't resend.
const chatRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/chat",
  component: lazyRouteComponent(() => import("./chat")),
  validateSearch: (search: RawSearch): { q?: string } =>
    typeof search.q === "string" && search.q.trim() ? { q: search.q } : {},
  staticData: { title: () => "Ask" },
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: lazyRouteComponent(() => import("./settings")),
  staticData: { title: () => "Settings" },
});

export const routeTree = rootRoute.addChildren([
  indexRoute,
  runsRoute,
  runDetailRoute,
  reposRoute,
  repoRoute,
  repoSettingsRoute,
  agentsRoute,
  insightsRoute.addChildren([insightsIndexRoute, statsRoute, buildRoute, insightsChatRedirect]),
  chatRoute,
  settingsRoute,
  // Retired URLs, redirect-only.
  reviewsRedirect,
  reviewDetailRedirect,
  prRedirect,
  statsRedirect,
  buildRedirect,
]);
