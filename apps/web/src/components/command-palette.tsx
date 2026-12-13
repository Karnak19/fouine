import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Activity, Copy, FolderGit2, MessageSquare, RotateCcw, Settings, Square } from "lucide-react";
import { api, queryKeys, type ReviewRow } from "@/lib/api";
import { useSuspendHotkeys } from "@/lib/hotkeys";
import { NAV } from "@/components/shell";
import { Kbd } from "@/components/kbd";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

// ⌘K. Pages first (with their `g` chords, so the palette teaches them), then
// actions on live runs, then repos and runs by search, and last, for any typed
// text, "Ask fouine: …" which opens /chat?q=… and sends it. The run actions read the
// inbox query the shell already keeps warm, so opening the palette costs no
// request: in-flight runs offer Stop, runs that need you offer Retry.

const MAX_ACTION_ROWS = 6;

function runLabel(r: ReviewRow) {
  return `${r.repo_full_name}#${r.pr_number}`;
}

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [query, setQuery] = React.useState("");
  useSuspendHotkeys(open);

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  // A fresh palette every time: last session's half-typed query is noise.
  React.useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const { data: repos } = useQuery({ queryKey: ["repos"], queryFn: api.repos.list, enabled: open });
  const { data: inbox } = useQuery({
    queryKey: queryKeys.inbox(),
    queryFn: () => api.inbox.get(),
    enabled: open,
  });

  const q = query.trim();
  const isReviewId = /^\d+$/.test(q);
  const showRecentReviews = q.length >= 2;
  // Anything typed that isn't a run id can go to the chat as a question. Always
  // offered (forceMount, last), not only on zero matches: "which repo…" also
  // fuzzy-matches repo names, and that shouldn't hide the ask.
  const canAsk = q.length >= 2 && !isReviewId;
  const { data: reviews } = useQuery({
    queryKey: ["reviews", { limit: 200 }],
    queryFn: () => api.reviews.query({ limit: 200 }),
    enabled: open && showRecentReviews,
  });

  const matchingReviews = React.useMemo(() => {
    if (!reviews || !showRecentReviews) return [];
    const needle = q.toLowerCase();
    return reviews
      .filter(
        (r) => (r.title ?? "").toLowerCase().includes(needle) || r.repo_full_name.toLowerCase().includes(needle),
      )
      .slice(0, 8);
  }, [reviews, showRecentReviews, q]);

  const inFlight = (inbox?.active ?? []).slice(0, MAX_ACTION_ROWS);
  const failed = (inbox?.needsYou ?? []).filter((r) => r.reason === "failed");
  // Newest failure first: the one you most likely just watched go red.
  const lastFailed = failed.reduce<ReviewRow | null>((a, r) => (a == null || r.id > a.id ? r : a), null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["reviews"] });
  const retry = useMutation({
    mutationFn: (r: ReviewRow) => api.reviews.retry(r.id),
    onSuccess: (_d, r) => {
      toast.success(`Retrying ${runLabel(r)}`);
      void invalidate();
    },
    onError: (e: Error) => toast.error("Couldn't retry run", { description: e.message }),
  });
  const stop = useMutation({
    mutationFn: (r: ReviewRow) => api.reviews.stop(r.id),
    onSuccess: (_d, r) => {
      toast.success(`Stopping ${runLabel(r)}`);
      void invalidate();
    },
    onError: (e: Error) => toast.error("Couldn't stop run", { description: e.message }),
  });

  function go(to: string, params?: Record<string, string>) {
    onOpenChange(false);
    navigate({ to, params } as never);
  }
  function act(fn: () => void) {
    onOpenChange(false);
    fn();
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Jump to a page, repo or run id…" value={query} onValueChange={setQuery} />
      <CommandList>
        {!canAsk && <CommandEmpty>No results.</CommandEmpty>}
        <CommandGroup heading="Go to">
          {NAV.map((p) => (
            <CommandItem key={p.to} value={`go ${p.label}`} onSelect={() => go(p.to)}>
              <p.icon />
              <span className="flex-1">{p.label}</span>
              <Kbd keys={p.chord} />
            </CommandItem>
          ))}
        </CommandGroup>
        {isReviewId && (
          <CommandGroup heading="Run">
            <CommandItem value={`open run ${q}`} onSelect={() => go("/runs/$id", { id: q })}>
              <Activity />
              Open run #{q}
            </CommandItem>
          </CommandGroup>
        )}
        {(lastFailed || inFlight.length > 0) && (
          <CommandGroup heading="Actions">
            {lastFailed && (
              <CommandItem
                value={`retry last failed run ${runLabel(lastFailed)}`}
                onSelect={() => act(() => retry.mutate(lastFailed))}
              >
                <RotateCcw />
                <span className="flex-1 truncate">
                  Retry last failed run
                  <span className="ml-2 font-mono text-label text-zinc-500">{runLabel(lastFailed)}</span>
                </span>
              </CommandItem>
            )}
            {failed
              .filter((r) => r.id !== lastFailed?.id)
              .slice(0, MAX_ACTION_ROWS - 1)
              .map((r) => (
                <CommandItem
                  key={`retry-${r.id}`}
                  value={`retry ${r.id} ${runLabel(r)} ${r.title ?? ""}`}
                  onSelect={() => act(() => retry.mutate(r))}
                >
                  <RotateCcw />
                  <span className="flex-1 truncate">
                    Retry <span className="font-mono text-label text-zinc-400">{runLabel(r)}</span>
                    {r.title && <span className="ml-2 text-label text-zinc-500">{r.title}</span>}
                  </span>
                </CommandItem>
              ))}
            {inFlight.map((r) => (
              <CommandItem
                key={`stop-${r.id}`}
                value={`stop ${r.id} ${runLabel(r)} ${r.title ?? ""}`}
                onSelect={() => act(() => stop.mutate(r))}
              >
                <Square />
                <span className="flex-1 truncate">
                  Stop <span className="font-mono text-label text-zinc-400">{runLabel(r)}</span>
                  {r.title && <span className="ml-2 text-label text-zinc-500">{r.title}</span>}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading="Repos">
          {repos?.map((r) => {
            const [owner, name] = r.full_name.split("/");
            return (
              <CommandItem
                key={r.full_name}
                value={r.full_name}
                onSelect={() => go("/repos/$owner/$name", { owner: owner!, name: name! })}
              >
                <FolderGit2 />
                <span className="font-mono">{r.full_name}</span>
              </CommandItem>
            );
          })}
        </CommandGroup>
        <CommandGroup heading="Repo settings">
          {repos?.map((r) => {
            const [owner, name] = r.full_name.split("/");
            return (
              <CommandItem
                key={r.full_name}
                value={`${r.full_name} settings`}
                onSelect={() => go("/repos/$owner/$name/settings", { owner: owner!, name: name! })}
              >
                <Settings />
                <span className="font-mono">{r.full_name}</span>
                <span className="text-zinc-500">settings</span>
              </CommandItem>
            );
          })}
        </CommandGroup>
        {matchingReviews.length > 0 && (
          <CommandGroup heading="Runs">
            {matchingReviews.map((r) => (
              <CommandItem
                key={r.id}
                value={`run ${r.id} ${r.title ?? ""} ${r.repo_full_name}`}
                onSelect={() => go("/runs/$id", { id: String(r.id) })}
              >
                <Activity />
                <span className="truncate">
                  {r.title ?? `Run #${r.id}`}
                  <span className="ml-2 text-label text-muted-foreground">{r.repo_full_name}</span>
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading="General">
          <CommandItem
            value="copy current url"
            onSelect={() => {
              void navigator.clipboard.writeText(window.location.href);
              onOpenChange(false);
            }}
          >
            <Copy />
            Copy current URL
          </CommandItem>
        </CommandGroup>
        {canAsk && (
          <CommandGroup heading="Ask" forceMount>
            <CommandItem
              forceMount
              value={`ask fouine ${q}`}
              onSelect={() => {
                onOpenChange(false);
                void navigate({ to: "/chat", search: { q } });
              }}
            >
              <MessageSquare />
              <span className="flex-1 truncate">
                Ask fouine: <span className="text-zinc-300">{q}</span>
              </span>
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
