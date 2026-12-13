import * as React from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Bot,
  ChartNoAxesColumn,
  Download,
  FolderGit2,
  Inbox,
  LogOut,
  MessageSquare,
  Search,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { api, queryKeys } from "@/lib/api";
import { useAuth, signOut } from "@/lib/auth";
import { useHotkey, useShortcutHint } from "@/lib/hotkeys";
import { useLiveEvents, type LiveStatus } from "@/lib/live";
import { Kbd } from "@/components/kbd";
import { LiveIndicator } from "@/components/live-badge";
import { cn } from "@/lib/utils";

// The app shell: desktop sidebar, mobile header + bottom tab bar, and the
// global `g` chords. Seven destinations, in this order, everywhere (sidebar,
// mobile bar, palette, ? sheet) — the keyboard contract in issue #200.

export interface NavItem {
  to: string;
  label: string;
  chord: string;
  icon: LucideIcon;
  /** Pathname test for "this section is current" (Insights spans two routes). */
  match: (pathname: string) => boolean;
}

const under = (prefix: string) => (p: string) => p === prefix || p.startsWith(`${prefix}/`);

export const NAV: NavItem[] = [
  { to: "/", label: "Inbox", chord: "g i", icon: Inbox, match: (p) => p === "/" },
  { to: "/runs", label: "Runs", chord: "g r", icon: Activity, match: under("/runs") },
  { to: "/repos", label: "Repos", chord: "g p", icon: FolderGit2, match: under("/repos") },
  { to: "/agents", label: "Agents", chord: "g a", icon: Bot, match: under("/agents") },
  { to: "/insights/stats", label: "Insights", chord: "g n", icon: ChartNoAxesColumn, match: under("/insights") },
  { to: "/chat", label: "Ask", chord: "g c", icon: MessageSquare, match: under("/chat") },
  { to: "/settings", label: "Settings", chord: "g s", icon: Settings, match: under("/settings") },
];

// Routes that want to own the vertical space themselves instead of being a
// block of content that grows and lets <main> scroll. Exact pathname match
// (trailing slash ignored). Build is deliberately NOT here: it is a long page
// that lets <main> scroll, and bounding it would push its tail under the bar.
const FULL_HEIGHT_ROUTES = ["/chat"];

export function isFullHeightRoute(pathname: string): boolean {
  return FULL_HEIGHT_ROUTES.includes(pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname);
}

// Ask and Settings live in the mobile header instead of the bar: five tabs is
// the most a 375px bar holds with 11px labels and 44px targets.
const MOBILE_TABS = NAV.filter((n) => n.to !== "/settings" && n.to !== "/chat");
const SETTINGS = NAV.find((n) => n.to === "/settings")!;
const ASK = NAV.find((n) => n.to === "/chat")!;

/** Binds the seven `g` chords. Mount once, in the shell. */
export function useNavHotkeys() {
  const navigate = useNavigate();
  const go = (to: string) => () => void navigate({ to });
  // One call per item, in a fixed order, so the hooks list is stable.
  useHotkey(NAV[0]!.chord, go(NAV[0]!.to), { label: NAV[0]!.label, group: "Go to" });
  useHotkey(NAV[1]!.chord, go(NAV[1]!.to), { label: NAV[1]!.label, group: "Go to" });
  useHotkey(NAV[2]!.chord, go(NAV[2]!.to), { label: NAV[2]!.label, group: "Go to" });
  useHotkey(NAV[3]!.chord, go(NAV[3]!.to), { label: NAV[3]!.label, group: "Go to" });
  useHotkey(NAV[4]!.chord, go(NAV[4]!.to), { label: NAV[4]!.label, group: "Go to" });
  useHotkey(NAV[5]!.chord, go(NAV[5]!.to), { label: NAV[5]!.label, group: "Go to" });
  useHotkey(NAV[6]!.chord, go(NAV[6]!.to), { label: NAV[6]!.label, group: "Go to" });
  useShortcutHint("mod+k", "Command palette", "General");
}

export interface ShellCounts {
  /** Runs pending or running right now. */
  inFlight: number;
  /** Runs that failed or got stuck and wait on a person. */
  needsYou: number;
  live: LiveStatus;
}

/**
 * The shell's own view of the world: in-flight and needs-you counts from the
 * inbox query (same key the Inbox screen uses, so one fetch feeds both), kept
 * fresh by the shared "*" event stream, whose health is the footer indicator.
 */
export function useShellCounts(): ShellCounts {
  const queryClient = useQueryClient();
  const { status, resync } = useLiveEvents(null, (e) => {
    if (e.type === "review:created" || e.type === "review:updated") {
      void queryClient.invalidateQueries({ queryKey: queryKeys.inbox() });
    }
  });
  React.useEffect(() => {
    if (resync > 0) void queryClient.invalidateQueries({ queryKey: queryKeys.inbox() });
  }, [resync, queryClient]);
  const { data } = useQuery({ queryKey: queryKeys.inbox(), queryFn: () => api.inbox.get() });
  return {
    inFlight: data?.active.length ?? 0,
    needsYou: data?.needsYou.length ?? 0,
    live: status,
  };
}

// --- brand -------------------------------------------------------------------

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      {/* The ember square is the brand mark — DESIGN.md's one recorded exemption. */}
      <span className="grid size-6 place-items-center rounded-md bg-ember-500 text-zinc-950">
        <Search size={13} strokeWidth={2.75} aria-hidden />
      </span>
      <span className="text-body font-semibold tracking-tight text-zinc-100">fouine</span>
    </span>
  );
}

// --- desktop sidebar -----------------------------------------------------------

function NavCount({ item, counts }: { item: NavItem; counts: ShellCounts }) {
  if (item.to === "/runs" && counts.inFlight > 0) {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-meta font-medium tabular-nums text-ember-300"
        title={`${counts.inFlight} in flight`}
      >
        <span aria-hidden className="size-1.5 rounded-full bg-status-running pulse-running" />
        {counts.inFlight}
        <span className="sr-only"> in flight</span>
      </span>
    );
  }
  if (item.to === "/" && counts.needsYou > 0) {
    return (
      <span
        className="rounded-full bg-red-500/10 px-1.5 text-meta font-medium tabular-nums text-red-300/90"
        title={`${counts.needsYou} need you`}
      >
        {counts.needsYou}
        <span className="sr-only"> need you</span>
      </span>
    );
  }
  return null;
}

function SidebarLink({ item, active, counts }: { item: NavItem; active: boolean; counts: ShellCounts }) {
  const Icon = item.icon;
  const count = <NavCount item={item} counts={counts} />;
  return (
    <Link
      to={item.to}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group/nav relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-row transition-colors focus-ring",
        active
          ? "bg-ember-950/40 font-medium text-ember-300"
          : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-100",
      )}
    >
      <Icon size={15} strokeWidth={active ? 2.25 : 2} aria-hidden className="shrink-0" />
      <span className="flex-1 truncate">{item.label}</span>
      {/* The count owns the slot at rest; hover/focus swaps in the chord. */}
      <span className="relative flex h-5 items-center justify-end">
        <span className="transition-opacity duration-150 group-hover/nav:opacity-0 group-focus-visible/nav:opacity-0">
          {count}
        </span>
        <span
          aria-hidden
          className="absolute right-0 opacity-0 transition-opacity duration-150 group-hover/nav:opacity-100 group-focus-visible/nav:opacity-100"
        >
          <Kbd keys={item.chord} className="h-4 min-w-4 border-zinc-800 bg-transparent text-zinc-500" />
        </span>
      </span>
    </Link>
  );
}

export function Sidebar({
  pathname,
  counts,
  onOpenPalette,
}: {
  pathname: string;
  counts: ShellCounts;
  onOpenPalette: () => void;
}) {
  return (
    <aside className="hidden w-56 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950 md:flex">
      <div className="flex h-14 shrink-0 items-center px-4">
        <Link to="/" className="rounded-md focus-ring" aria-label="fouine, go to Inbox">
          <Logo />
        </Link>
      </div>
      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={onOpenPalette}
          aria-keyshortcuts="Meta+K Control+K"
          className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900/50 px-2.5 text-row text-zinc-500 transition-colors hover:border-zinc-700 hover:text-zinc-300 focus-ring"
        >
          <Search size={13} aria-hidden />
          <span className="flex-1 text-left">Jump to…</span>
          <Kbd keys="mod+k" className="h-4 min-w-4 border-zinc-800 bg-transparent text-zinc-500" />
        </button>
      </div>
      <nav aria-label="Main" className="flex-1 space-y-px px-3">
        {NAV.map((n) => (
          <SidebarLink key={n.to} item={n} active={n.match(pathname)} counts={counts} />
        ))}
      </nav>
      <div className="space-y-1 border-t border-zinc-800/80 px-3 py-3">
        <InstallButton className="w-full" />
        <UserMenu />
        <div className="flex h-7 items-center justify-between px-2.5">
          <LiveIndicator status={counts.live} />
          <span className="flex items-center gap-1.5 text-meta text-zinc-600">
            <Kbd keys="?" className="h-4 min-w-4 border-zinc-800 bg-transparent text-zinc-500" />
            shortcuts
          </span>
        </div>
      </div>
    </aside>
  );
}

// --- mobile ------------------------------------------------------------------

export function MobileHeader({
  pathname,
  counts,
  onOpenPalette,
}: {
  pathname: string;
  counts: ShellCounts;
  onOpenPalette: () => void;
}) {
  const settingsActive = SETTINGS.match(pathname);
  const askActive = ASK.match(pathname);
  const icon = "grid size-11 place-items-center rounded-md transition-colors focus-ring";
  return (
    <header className="flex shrink-0 items-center justify-between border-b border-zinc-800/80 bg-zinc-950 pt-[env(safe-area-inset-top)] pr-[max(0.25rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] md:hidden">
      <div className="flex h-14 items-center gap-3">
        <Link to="/" className="rounded-md focus-ring" aria-label="fouine, go to Inbox">
          <Logo />
        </Link>
        <LiveIndicator status={counts.live} />
      </div>
      <div className="flex items-center">
        <InstallButton iconOnly />
        <button
          type="button"
          onClick={onOpenPalette}
          aria-label="Search and commands"
          className={cn(icon, "cursor-pointer text-zinc-400 hover:text-zinc-100")}
        >
          <Search size={18} aria-hidden />
        </button>
        <Link
          to={ASK.to}
          aria-label="Ask fouine"
          aria-current={askActive ? "page" : undefined}
          className={cn(icon, askActive ? "bg-ember-950/40 text-ember-300" : "text-zinc-400 hover:text-zinc-100")}
        >
          <MessageSquare size={18} aria-hidden />
        </Link>
        <Link
          to={SETTINGS.to}
          aria-label="Settings"
          aria-current={settingsActive ? "page" : undefined}
          className={cn(icon, settingsActive ? "bg-ember-950/40 text-ember-300" : "text-zinc-400 hover:text-zinc-100")}
        >
          <Settings size={18} aria-hidden />
        </Link>
      </div>
    </header>
  );
}

export function MobileTabBar({ pathname, counts }: { pathname: string; counts: ShellCounts }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-zinc-800/80 bg-zinc-950/95 pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] backdrop-blur md:hidden"
    >
      {MOBILE_TABS.map((item) => {
        const active = item.match(pathname);
        const Icon = item.icon;
        const dot =
          item.to === "/runs" && counts.inFlight > 0
            ? "bg-status-running pulse-running"
            : item.to === "/" && counts.needsYou > 0
              ? "bg-status-failed"
              : null;
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 text-meta font-medium transition-colors focus-ring",
              active ? "text-ember-300" : "text-zinc-500 active:text-zinc-300",
            )}
          >
            <span className="relative">
              <Icon size={20} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
              {dot && (
                <span
                  aria-hidden
                  className={cn("absolute -top-0.5 -right-1 size-2 rounded-full ring-2 ring-zinc-950", dot)}
                />
              )}
            </span>
            <span className="max-w-full truncate px-0.5">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

// --- footer bits ---------------------------------------------------------------

// Captured beforeinstallprompt event, so we can trigger the install from our own button.
type InstallPrompt = Event & { prompt: () => Promise<void> };

function InstallButton({ iconOnly, className }: { iconOnly?: boolean; className?: string }) {
  const [prompt, setPrompt] = React.useState<InstallPrompt | null>(null);
  React.useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setPrompt(null);
    addEventListener("beforeinstallprompt", onPrompt);
    addEventListener("appinstalled", onInstalled);
    return () => {
      removeEventListener("beforeinstallprompt", onPrompt);
      removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  if (!prompt) return null;
  const install = () => {
    void prompt.prompt();
    setPrompt(null);
  };
  if (iconOnly) {
    return (
      <button
        type="button"
        onClick={install}
        aria-label="Install app"
        className="grid size-11 cursor-pointer place-items-center rounded-md text-zinc-400 transition-colors hover:text-zinc-100 focus-ring"
      >
        <Download size={18} aria-hidden />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={install}
      className={cn(
        "flex h-8 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-row text-zinc-400 transition-colors hover:bg-zinc-800/50 hover:text-zinc-100 focus-ring",
        className,
      )}
    >
      <Download size={15} aria-hidden />
      Install app
    </button>
  );
}

function UserMenu() {
  const { enabled, user } = useAuth();
  if (!enabled || !user) return null;
  return (
    <button
      type="button"
      onClick={() => void signOut()}
      title={`Sign out${user.name ? ` (${user.name})` : ""}`}
      className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-row text-zinc-400 transition-colors hover:bg-zinc-800/50 hover:text-zinc-100 focus-ring"
    >
      {user.image ? (
        <img src={user.image} alt="" className="size-4 rounded-full" />
      ) : (
        <span className="size-4 rounded-full bg-zinc-800" aria-hidden />
      )}
      <span className="flex-1 truncate text-left">{user.name ?? "Sign out"}</span>
      <LogOut size={13} aria-hidden className="text-zinc-500" />
    </button>
  );
}
