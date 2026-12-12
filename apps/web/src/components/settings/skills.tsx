import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/form";
import { EmptyState, ErrorState } from "@/components/empty-state";
import { SettingsSection } from "@/components/settings-layout";

// Global reviewer skills, installed from a skills.sh / GitHub URL. Each change
// applies immediately (no section Save): they live in their own table.
export function SkillsSection() {
  const queryClient = useQueryClient();
  const { data: skills, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["skills"],
    queryFn: api.skills.list,
  });
  const [url, setUrl] = useState("");
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["skills"] });

  const install = useMutation({
    mutationFn: () => api.skills.install(url.trim()),
    onSuccess: () => {
      void invalidate();
      setUrl("");
    },
  });
  const toggle = useMutation({
    mutationFn: ({ name, enabled }: { name: string; enabled: boolean }) => api.skills.setEnabled(name, enabled),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (name: string) => api.skills.remove(name),
    onSuccess: invalidate,
  });
  const rowError = toggle.error ?? remove.error;

  return (
    <SettingsSection
      id="skills"
      title="Reviewer skills"
      description={
        <>
          Apply to every review, from the next one on. For one repo only, commit a{" "}
          <span className="font-mono">.claude/skills/</span> folder to it instead.
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (url.trim()) install.mutate();
        }}
      >
        {/* Not a <Field>: it would clone its id onto the wrapper div as well. */}
        <div className="space-y-1.5">
          <label htmlFor="skill_url" className="block text-body font-medium text-zinc-200">
            Install a skill
          </label>
          <div className="flex gap-2">
            <Input
              id="skill_url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="skills.sh or github.com URL"
              aria-invalid={install.isError || undefined}
              aria-describedby={install.isError ? "skill_url-error" : undefined}
              value={url}
              onChange={(e) => {
                if (install.isError) install.reset();
                setUrl(e.target.value);
              }}
            />
            <Button type="submit" variant="outline" className="shrink-0" disabled={install.isPending || !url.trim()}>
              {install.isPending ? "Installing…" : "Install"}
            </Button>
          </div>
          {install.isError && (
            <p id="skill_url-error" role="alert" className="text-row text-red-300">
              Couldn't install: {install.error.message}
            </p>
          )}
        </div>
      </form>

      {isError && !skills ? (
        <ErrorState
          title="Couldn't load skills"
          cause={error}
          remedy="Check the server is running, then retry."
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : !skills ? (
        <div className="h-14 animate-pulse rounded-lg bg-zinc-900/60 motion-reduce:animate-none" />
      ) : skills.length === 0 ? (
        <EmptyState icon={BookOpen} compact title="No skills installed" hint="Paste a skill's URL above to add one." />
      ) : (
        <div className="space-y-2">
          <ul className="divide-y divide-zinc-800/70 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40">
            {skills.map((s) => (
              <li key={s.name} className="flex items-start gap-4 px-gutter py-row">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <span className={s.enabled ? "truncate font-mono text-row text-zinc-100" : "truncate font-mono text-row text-zinc-500"}>
                      {s.name}
                    </span>
                    {!s.enabled && <span className="shrink-0 text-label text-zinc-500">off</span>}
                  </div>
                  <a
                    href={s.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="block truncate font-mono text-label text-zinc-500 transition-colors hover:text-zinc-300 focus-ring rounded-sm"
                  >
                    {s.owner}/{s.repo}@{s.ref.slice(0, 7)}
                  </a>
                  {s.description && <p className="mt-1 line-clamp-2 text-label text-zinc-400">{s.description}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2 pt-0.5">
                  <Switch
                    checked={!!s.enabled}
                    disabled={toggle.isPending}
                    onCheckedChange={(enabled) => toggle.mutate({ name: s.name, enabled })}
                    aria-label={`${s.name} enabled`}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-zinc-400 hover:bg-red-950/40 hover:text-red-200"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(s.name)}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {rowError && <p className="text-row text-red-300">Couldn't update the skill: {rowError.message}</p>}
        </div>
      )}
    </SettingsSection>
  );
}
