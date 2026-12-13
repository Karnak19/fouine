import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type KeySource, type Settings } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/form";
import { SettingsSection } from "@/components/settings-layout";
import { SaveActions, useSectionForm } from "@/components/settings/section-form";

// Provider keys, health first. The top list answers "does each key work?"
// without opening anything: where the key comes from and the last Test result.
// The inputs under it only set or rotate a key. Secrets are write-only — GET
// /settings returns `*_key_source`, never the value — so nothing here can or
// does display one.

type Provider = "opencode" | "zai" | "commandcode";
type KeyField = "opencode_api_key" | "zai_api_key" | "commandcode_api_key";

interface ProviderMeta {
  id: Provider;
  name: string;
  field: KeyField;
  source: (s: Settings) => KeySource | undefined;
  envVar: string;
  placeholder: string;
  scope: ReactNode;
}

const PROVIDERS: ProviderMeta[] = [
  {
    id: "opencode",
    name: "OpenCode",
    field: "opencode_api_key",
    source: (s) => s.opencode_key_source,
    envVar: "OPENCODE_API_KEY",
    placeholder: "Paste a key to set or rotate it",
    scope: "Every provider except the two below.",
  },
  {
    id: "zai",
    name: "GLM Coding Plan",
    field: "zai_api_key",
    source: (s) => s.zai_key_source,
    envVar: "ZAI_API_KEY",
    placeholder: "Z.ai key",
    scope: (
      <>
        Only <span className="font-mono">zai-coding-plan/*</span> models.
      </>
    ),
  },
  {
    id: "commandcode",
    name: "Command Code",
    field: "commandcode_api_key",
    source: (s) => s.commandcode_key_source,
    envVar: "COMMANDCODE_API_KEY",
    placeholder: "commandcode.ai key",
    scope: (
      <>
        Only <span className="font-mono">commandcode/*</span> models.
      </>
    ),
  },
];

// The last Test result per provider lives in the query cache, so it survives
// leaving and coming back to the page within a session. It remembers the key
// source it ran against and is ignored once that changes (a saved or removed
// key makes the old result meaningless).
interface TestResult {
  ok: boolean;
  model?: string;
  detail?: string;
  at: number;
  source: KeySource | undefined;
}
const testKey = (p: Provider) => ["settings", "key-test", p] as const;

export function ProviderKeysSection({
  settings,
  onDirtyChange,
}: {
  settings: Settings;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const form = useSectionForm(
    { opencode_api_key: "", zai_api_key: "", commandcode_api_key: "" } as Record<KeyField, string>,
    async (v) => {
      const data: Settings = {};
      // Blank means "keep the current key" for secrets.
      for (const p of PROVIDERS) if (v[p.field].trim()) data[p.field] = v[p.field].trim();
      await api.settings.update(data);
      return { opencode_api_key: "", zai_api_key: "", commandcode_api_key: "" };
    },
    { onDirtyChange },
  );

  return (
    <SettingsSection
      id="keys"
      title="Provider keys"
      description="A key saved here overrides the env var. Keys are write-only: they are never shown back."
      actions={<SaveActions form={form} />}
    >
      <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40">
        <ul aria-label="Key health" className="divide-y divide-zinc-800/70">
          {PROVIDERS.map((p) => (
            <KeyHealthRow key={p.id} meta={p} source={p.source(settings)} />
          ))}
        </ul>
      </div>

      <div className="space-y-5">
        {PROVIDERS.map((p) => (
          <Field key={p.id} label={`${p.name} key`} hint={p.scope}>
            <Input
              type="password"
              autoComplete="off"
              spellCheck={false}
              className="max-w-md"
              placeholder={p.placeholder}
              value={form.value[p.field]}
              onChange={(e) => form.set(p.field, e.target.value)}
            />
          </Field>
        ))}
      </div>
    </SettingsSection>
  );
}

function KeyHealthRow({ meta, source }: { meta: ProviderMeta; source: KeySource | undefined }) {
  const queryClient = useQueryClient();
  const { data: cached } = useQuery<TestResult | null>({
    queryKey: testKey(meta.id),
    queryFn: () => null,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const last = cached && cached.source === source ? cached : null;

  const test = useMutation({
    mutationFn: () => api.settings.test(meta.id),
    onSuccess: (r) =>
      queryClient.setQueryData<TestResult>(testKey(meta.id), {
        ok: r.ok,
        model: r.model,
        detail: r.ok ? r.text : r.error,
        at: Date.now(),
        source,
      }),
    onError: (e: Error) =>
      queryClient.setQueryData<TestResult>(testKey(meta.id), {
        ok: false,
        detail: e.message,
        at: Date.now(),
        source,
      }),
  });

  const remove = useMutation({
    mutationFn: () => api.settings.update({ [meta.field]: "" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["settings"] }),
  });

  const hasKey = source === "dashboard" || source === "env";
  const state: "ok" | "failed" | "untested" | "none" = !hasKey
    ? "none"
    : last
      ? last.ok
        ? "ok"
        : "failed"
      : "untested";

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-gutter py-row sm:flex-nowrap">
      <span className="flex w-36 shrink-0 items-center gap-2.5">
        <span
          aria-hidden
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            state === "ok" && "bg-status-done",
            state === "failed" && "bg-status-failed",
            state === "untested" && "bg-zinc-500",
            state === "none" && "bg-zinc-700",
          )}
        />
        <span className="truncate text-row font-medium text-zinc-200">{meta.name}</span>
      </span>

      <span className="w-36 shrink-0 truncate text-label text-zinc-400">
        {source === "dashboard" ? (
          "Dashboard key"
        ) : source === "env" ? (
          <span className="font-mono text-zinc-400">{meta.envVar}</span>
        ) : (
          <span className="text-zinc-500">Not set</span>
        )}
      </span>

      <span className="min-w-0 flex-1 basis-full text-label sm:basis-auto">
        {test.isPending ? (
          <span className="text-zinc-400">Testing…</span>
        ) : state === "ok" ? (
          <span className="block truncate text-zinc-300" title={last?.detail}>
            Works <span className="text-zinc-500 tabular-nums">· {timeAgo(last!.at / 1000)}</span>
            {last?.model && <span className="font-mono text-zinc-500"> · {last.model}</span>}
          </span>
        ) : state === "failed" ? (
          <span className="block truncate text-red-300" title={last?.detail}>
            Failed{last?.detail ? `: ${last.detail}` : ""}
          </span>
        ) : state === "untested" ? (
          <span className="text-zinc-500">Not tested yet</span>
        ) : (
          <span className="text-zinc-500">
            Paste one below, or set <span className="font-mono">{meta.envVar}</span>
          </span>
        )}
        {remove.isError && <span className="block text-red-300">Couldn't remove: {remove.error.message}</span>}
      </span>

      <span className="ml-auto flex shrink-0 items-center gap-1">
        {source === "dashboard" && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
            title={`Delete the dashboard key and fall back to ${meta.envVar}`}
          >
            {remove.isPending ? "Removing…" : "Use env"}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!hasKey || test.isPending}
          onClick={() => test.mutate()}
          aria-label={`Test ${meta.name} key`}
        >
          Test
        </Button>
      </span>
    </li>
  );
}
