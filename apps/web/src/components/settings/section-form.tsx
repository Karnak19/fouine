import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// Inline save for one block of global settings (a settings section, one
// agent's editor). Each block owns its fields and PUTs only those — the
// /settings PUT leaves absent keys alone — so saving the provider keys can't
// clobber an unsaved prompt two sections down.
//
// Blocks are mounted once the settings are loaded and seed their state from
// that first value, so a background refetch never overwrites what the user is
// typing. `save` returns the value to treat as the new baseline (secrets come
// back blank, the fallback list comes back normalised).

export function useSectionForm<T>(
  initial: T,
  save: (value: T, baseline: T) => Promise<T>,
  opts: { onDirtyChange?: (dirty: boolean) => void } = {},
) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(initial);
  const [baseline, setBaseline] = useState(initial);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const dirty = JSON.stringify(value) !== JSON.stringify(baseline);

  const mut = useMutation({
    mutationFn: () => save(value, baseline),
    onSuccess: (next) => {
      setValue(next);
      setBaseline(next);
      setSavedAt(Date.now());
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
  });

  // Report dirtiness up for the page-level unsaved-changes guard.
  const onDirty = useRef(opts.onDirtyChange);
  onDirty.current = opts.onDirtyChange;
  useEffect(() => {
    onDirty.current?.(dirty);
  }, [dirty]);
  useEffect(() => () => onDirty.current?.(false), []);

  // Editing again after a save drops the "Saved" mark and any stale error.
  useEffect(() => {
    if (dirty) {
      setSavedAt(null);
    }
  }, [dirty]);

  const set = <K extends keyof T>(key: K, v: T[K]) => {
    if (mut.isError) mut.reset();
    setValue((prev) => ({ ...prev, [key]: v }));
  };

  return {
    value,
    baseline,
    set,
    dirty,
    reset: () => {
      mut.reset();
      setValue(baseline);
    },
    submit: () => mut.mutate(),
    pending: mut.isPending,
    error: mut.error as Error | null,
    savedAt,
  };
}

export type SectionForm = Pick<
  ReturnType<typeof useSectionForm<unknown>>,
  "dirty" | "reset" | "submit" | "pending" | "error" | "savedAt"
>;

/**
 * Reset / Save for one block, plus its outcome: a quiet "Saved" after a save,
 * the server's reason in red if it failed. Save is the block's one primary
 * action and only appears while there is something to save.
 */
export function SaveActions({ form, className }: { form: SectionForm; className?: string }) {
  const { dirty, pending, error, savedAt } = form;
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center justify-end gap-2", className)} aria-live="polite">
      {error ? (
        <span className="min-w-0 max-w-72 truncate text-label text-red-300" title={error.message}>
          Not saved: {error.message}
        </span>
      ) : savedAt && !dirty ? (
        <span className="inline-flex items-center gap-1 text-label text-zinc-400">
          <Check size={13} className="text-emerald-400" aria-hidden />
          Saved
        </span>
      ) : null}
      {dirty && (
        <>
          <Button type="button" variant="ghost" size="sm" onClick={form.reset} disabled={pending}>
            Reset
          </Button>
          <Button type="button" size="sm" onClick={form.submit} disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </>
      )}
    </div>
  );
}

/**
 * Tracks which blocks on a page hold unsaved edits. Pass `track(id)` as each
 * block's onDirtyChange; `dirty` is true while any of them does.
 */
export function useDirtyRegistry() {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const track = (id: string) => (dirty: boolean) =>
    setIds((prev) => {
      if (prev.has(id) === dirty) return prev;
      const next = new Set(prev);
      if (dirty) next.add(id);
      else next.delete(id);
      return next;
    });
  return { dirty: ids.size > 0, track };
}

/**
 * Asks before leaving the page (in-app navigation or closing the tab) while
 * any block has unsaved edits. Rendered once per page.
 */
export function UnsavedGuard({ dirty }: { dirty: boolean }) {
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const { proceed, reset, status } = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: false,
    withResolver: true,
  });

  return (
    <Dialog open={status === "blocked"} onOpenChange={(open) => !open && reset?.()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Discard unsaved changes?</DialogTitle>
          <DialogDescription>Some settings on this page aren't saved. Leaving now discards them.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => reset?.()}>
            Keep editing
          </Button>
          <Button variant="ghost" className="text-red-300 hover:text-red-200" onClick={() => proceed?.()}>
            Discard
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
