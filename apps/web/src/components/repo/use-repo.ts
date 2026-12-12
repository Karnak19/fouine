import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, queryKeys, type RepoRow } from "@/lib/api";
import { useLiveEvents } from "@/lib/live";

// Data shared by the repo pages (list, Runs tab, Settings tab). Query keys
// are the ones the rest of the app already uses — ["repos"], ["repos", o, n],
// ["settings"], queryKeys.repoHealth() — so live invalidations keep working.

/** The global settings, only to show which way "inherit" resolves. */
export function useGlobalFlags() {
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: api.settings.get });
  return {
    settings,
    globals: {
      auto_merge: settings?.auto_merge === "1",
      refine_enabled: settings?.refine_enabled === "1",
      implement_enabled: settings?.implement_enabled === "1",
      auto_ready: settings?.auto_ready === "1",
    },
  };
}

export function useRepoHealth() {
  return useQuery({ queryKey: queryKeys.repoHealth(), queryFn: api.repos.health });
}

/**
 * Flip auto-review (the `enabled` flag) for one repo, optimistically in both
 * the list and the repo's own query.
 */
export function useAutoReviewToggle(repo: RepoRow | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    // Resend prompt/model: the PUT treats an omitted prompt or model as null,
    // so a bare { enabled } would wipe them. Every other field is "absent =
    // unchanged".
    mutationFn: (next: boolean) => {
      if (!repo) throw new Error("Repository not loaded yet");
      const [owner, name] = repo.full_name.split("/");
      return api.repos.update(owner, name, {
        prompt: repo.prompt ?? undefined,
        model: repo.model ?? undefined,
        enabled: next ? 1 : 0,
      });
    },
    onMutate: async (next: boolean) => {
      if (!repo) return {};
      const [owner, name] = repo.full_name.split("/");
      const one = ["repos", owner, name];
      await queryClient.cancelQueries({ queryKey: ["repos"] });
      const prevList = queryClient.getQueryData<RepoRow[]>(["repos"]);
      const prevOne = queryClient.getQueryData<RepoRow>(one);
      const enabled = next ? 1 : 0;
      queryClient.setQueryData<RepoRow[]>(["repos"], (old) =>
        old?.map((r) => (r.full_name === repo.full_name ? { ...r, enabled } : r)),
      );
      queryClient.setQueryData<RepoRow>(one, (old) => (old ? { ...old, enabled } : old));
      return { prevList, prevOne, one };
    },
    onError: (e: Error, next, ctx) => {
      if (ctx?.prevList) queryClient.setQueryData(["repos"], ctx.prevList);
      if (ctx?.prevOne && ctx.one) queryClient.setQueryData(ctx.one, ctx.prevOne);
      toast.error(`Couldn't turn auto-review ${next ? "on" : "off"}`, {
        description: `${e.message}. The switch is back where it was; try again.`,
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["repos"] }),
  });
}

/**
 * One repo, plus its live event stream. Both tabs of the repo page call this
 * (via RepoHeader), so the subscription lives here and nowhere else.
 */
export function useRepo(owner: string, name: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["repos", owner, name],
    queryFn: () => api.repos.get(owner, name),
    retry: false,
  });

  // Scoped to this repo: the server only sends its events, and the hook's
  // scope key handles the swap when navigating between repos.
  const { resync } = useLiveEvents(`${owner}/${name}`, (e) => {
    if (e.type === "review:created" || e.type === "review:updated") {
      // ["reviews"] covers the Runs tab's paged list and the inbox counts.
      queryClient.invalidateQueries({ queryKey: ["reviews"] });
      queryClient.invalidateQueries({ queryKey: queryKeys.repoHealth() });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
    }
    // Removal too: another client deleting this repo must not leave us
    // rendering a row whose REST endpoint now 404s.
    if (e.type === "repo:updated" || e.type === "repo:removed") {
      queryClient.invalidateQueries({ queryKey: ["repos", owner, name] });
    }
  });
  useEffect(() => {
    if (resync > 0) {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      queryClient.invalidateQueries({ queryKey: ["reviews"] });
    }
  }, [resync, queryClient]);

  return query;
}
