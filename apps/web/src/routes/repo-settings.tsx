import { useEffect, useRef, useState } from "react";
import { useBlocker, useNavigate, useParams } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Trash2 } from "lucide-react";
import { api, type RepoRow } from "@/lib/api";
import { cn } from "@/lib/utils";
import { normalizeModelList, parseModelList } from "@fouine/shared/model-list";
import { AUTOMATION_LEVELS, automationLevel, presetFlags, type AutomationLevel } from "@/lib/automation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ModelInput } from "@/components/model-input";
import { FallbackModelsInput } from "@/components/fallback-models-input";
import { Field, RadioCards } from "@/components/form";
import { SettingsLayout, SettingsSection } from "@/components/settings-layout";
import { RepoShell } from "@/components/repo/repo-header";
import { useGlobalFlags } from "@/components/repo/use-repo";

// The repo page's Settings tab. One form, one Save, every field a per-repo
// override of a global default: empty text and "Default" choices inherit.

type MergeMethod = "merge" | "squash" | "rebase";

interface Draft {
  model: string;
  prompt: string;
  enabled: boolean;
  // null = inherit the global default; 1 = deny; 0 = explicitly allow.
  denyTestCommands: number | null;
  // Tri-states below: null = inherit; 1 = on; 0 = explicitly off.
  autoMerge: number | null;
  mergeMethod: MergeMethod | null;
  refineEnabled: number | null;
  refinePrompt: string;
  // Empty = inherit the review model override, then the global default.
  refineModel: string;
  implementEnabled: number | null;
  // Empty = inherit the global label.
  implementLabel: string;
  implementPrompt: string;
  implementModel: string;
  autoReady: number | null;
  // Empty list = inherit the global fallback list.
  fallbackModels: string[];
}

function fromRepo(repo: RepoRow): Draft {
  return {
    model: repo.model ?? "",
    prompt: repo.prompt ?? "",
    enabled: repo.enabled !== 0,
    denyTestCommands: repo.deny_test_commands ?? null,
    autoMerge: repo.auto_merge ?? null,
    mergeMethod: repo.merge_method ?? null,
    refineEnabled: repo.refine_enabled ?? null,
    refinePrompt: repo.refine_prompt ?? "",
    refineModel: repo.refine_model ?? "",
    implementEnabled: repo.implement_enabled ?? null,
    implementLabel: repo.implement_label ?? "",
    implementPrompt: repo.implement_prompt ?? "",
    implementModel: repo.implement_model ?? "",
    autoReady: repo.auto_ready ?? null,
    fallbackModels: parseModelList(repo.fallback_models),
  };
}

const changed = (a: Draft, b: Draft, keys: (keyof Draft)[]) =>
  keys.some((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));

const SECTIONS = [
  { id: "automation", label: "Automation" },
  { id: "reviewer", label: "Reviewer" },
  { id: "refiner", label: "Refiner" },
  { id: "implementer", label: "Implementer" },
  { id: "fallback", label: "Fallback models" },
  { id: "danger", label: "Danger zone" },
];

export default function RepoSettingsPage() {
  const { owner, name } = useParams({ from: "/repos/$owner/$name/settings" });
  return (
    <RepoShell owner={owner} name={name} tab="settings">
      {/* Keyed: navigating to another repo's settings starts from its own values. */}
      {(repo) => <RepoSettingsForm key={repo.full_name} repo={repo} owner={owner} name={name} />}
    </RepoShell>
  );
}

function RepoSettingsForm({ repo, owner, name }: { repo: RepoRow; owner: string; name: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { settings, globals } = useGlobalFlags();

  // Hydrated once from the repo (the form is keyed by repo), never on refetch:
  // SSE invalidations would otherwise clobber whatever is being typed.
  const [draft, setDraft] = useState<Draft>(() => fromRepo(repo));
  const [baseline, setBaseline] = useState<Draft>(draft);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  // The header's auto-review switch saves straight to the server. Follow it
  // here, unless the form has its own unsaved edit of the same flag.
  const latest = useRef({ draft, baseline });
  latest.current = { draft, baseline };
  const serverEnabled = repo.enabled !== 0;
  useEffect(() => {
    const { draft: d, baseline: b } = latest.current;
    if (b.enabled === serverEnabled) return;
    if (d.enabled === b.enabled) setDraft((x) => ({ ...x, enabled: serverEnabled }));
    setBaseline((x) => ({ ...x, enabled: serverEnabled }));
  }, [serverEnabled]);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [mergeConfirmOpen, setMergeConfirmOpen] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const leaving = useRef(false);

  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const globalFallbacks = parseModelList(settings?.fallback_models);

  const level = automationLevel(
    {
      enabled: draft.enabled ? 1 : 0,
      auto_merge: draft.autoMerge,
      refine_enabled: draft.refineEnabled,
      implement_enabled: draft.implementEnabled,
      auto_ready: draft.autoReady,
    },
    globals,
  );
  const onOff = (v: number | null, g: boolean) => ((v ?? (g ? 1 : 0)) === 1 ? "on" : "off");

  // Effective auto-merge resolves inherit against the global default. While
  // settings are still loading inherit could go either way — fail closed and
  // confirm rather than risk a silent arm.
  const autoMergeEffective = draft.autoMerge ?? (settings?.auto_merge === "1" ? 1 : 0);
  const autoMergeWas = baseline.autoMerge ?? (settings?.auto_merge === "1" ? 1 : 0);
  const armingAutoMerge =
    (autoMergeEffective === 1 || (draft.autoMerge === null && settings === undefined)) &&
    (autoMergeWas !== 1 || settings === undefined);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const {
    proceed: proceedNav,
    reset: cancelNavBlock,
    status: navBlockStatus,
  } = useBlocker({
    // A confirmed delete leaves on purpose; the dirty form must not intercept it.
    shouldBlockFn: () => dirty && !leaving.current,
    enableBeforeUnload: false,
    withResolver: true,
  });

  const save = useMutation({
    mutationFn: (d: Draft) =>
      api.repos.update(owner, name, {
        model: d.model.trim() || undefined,
        prompt: d.prompt.trim() || undefined,
        enabled: d.enabled ? 1 : 0,
        // Explicit null clears an override — absent would mean "unchanged".
        deny_test_commands: d.denyTestCommands,
        auto_merge: d.autoMerge,
        merge_method: d.mergeMethod,
        refine_enabled: d.refineEnabled,
        // ponytail: an emptied refine/implement prompt is sent as absent, which
        // the server reads as "unchanged", so it can't be cleared from here
        // (lib/api.ts types these as string, not string | null). Upgrade:
        // widen the type there and send null.
        refine_prompt: d.refinePrompt.trim() || undefined,
        refine_model: d.refineModel.trim() || null,
        implement_enabled: d.implementEnabled,
        implement_label: d.implementLabel.trim() || null,
        implement_prompt: d.implementPrompt.trim() || undefined,
        implement_model: d.implementModel.trim() || null,
        auto_ready: d.autoReady,
        // Always sent: an empty list clears the override (back to the global list).
        fallback_models: normalizeModelList(d.fallbackModels),
      }),
    onSuccess: (_row, d) => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      // Blank and duplicate fallback rows were dropped on save; show what was stored.
      const stored = { ...d, fallbackModels: normalizeModelList(d.fallbackModels) };
      setBaseline(stored);
      setDraft(stored);
      setSavedAt(Date.now());
    },
  });

  // "Saved" stays up for a moment, then the bar goes away.
  useEffect(() => {
    if (savedAt == null) return;
    const t = setTimeout(() => setSavedAt(null), 2500);
    return () => clearTimeout(t);
  }, [savedAt]);

  // Arming auto-merge lets a bot merge code, so a save that turns it on asks
  // first. This covers the Automation presets too, which flow through Save.
  const requestSave = () => {
    if (!dirty) return;
    setSavedAt(null);
    if (armingAutoMerge) setMergeConfirmOpen(true);
    else save.mutate(draft);
  };

  const del = useMutation({
    mutationFn: () => api.repos.delete(owner, name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repos"] });
      leaving.current = true;
      void navigate({ to: "/repos" });
    },
  });

  const refineOn = (draft.refineEnabled ?? (globals.refine_enabled ? 1 : 0)) === 1;
  const implementOn = (draft.implementEnabled ?? (globals.implement_enabled ? 1 : 0)) === 1;
  const customSummary = `Auto-review ${draft.enabled ? "on" : "off"}, auto-merge ${onOff(draft.autoMerge, globals.auto_merge)}, refine ${onOff(draft.refineEnabled, globals.refine_enabled)}, implement ${onOff(draft.implementEnabled, globals.implement_enabled)}, auto-ready ${onOff(draft.autoReady, globals.auto_ready)}.`;

  const levelOptions = [
    ...AUTOMATION_LEVELS.map((l) => ({ value: l.value, label: l.label, description: l.hint })),
    {
      value: "custom",
      label: "Custom",
      description:
        level === "custom" ? customSummary : "Set per agent below. Picked automatically when the switches match no preset.",
      disabled: level !== "custom",
    },
  ];

  const globalWord = (flag: string | undefined, on = "on", off = "off") =>
    settings === undefined ? "…" : flag === "1" ? on : off;

  return (
    <>
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete <span className="font-mono">{repo.full_name}</span>?
            </DialogTitle>
            <DialogDescription>
              Removes the repository from fouine. Its runs are kept, and GitHub is untouched.
            </DialogDescription>
          </DialogHeader>
          {del.isError && (
            <p role="alert" className="text-row text-red-300">
              Couldn't delete: {del.error.message}. Check the server is running, then try again.
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={del.isPending} onClick={() => del.mutate()}>
              {del.isPending ? "Deleting…" : "Delete repository"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={mergeConfirmOpen} onOpenChange={setMergeConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Let fouine merge PRs on this repo?</DialogTitle>
            <DialogDescription>
              Auto-merge merges PRs fouine approves without human review, once CI is green. You can
              turn it off anytime.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setMergeConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={save.isPending}
              onClick={() => {
                setMergeConfirmOpen(false);
                save.mutate(draft);
              }}
            >
              Turn on auto-merge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={navBlockStatus === "blocked"} onOpenChange={(open) => !open && cancelNavBlock?.()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard unsaved changes?</DialogTitle>
            <DialogDescription>
              This repo's settings have unsaved changes. Leaving now discards them.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => cancelNavBlock?.()}>
              Keep editing
            </Button>
            <Button variant="ghost" className="text-red-300 hover:text-red-200" onClick={() => proceedNav?.()}>
              Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SettingsLayout sections={SECTIONS}>
        <form
          id="repo-settings"
          className="space-y-12"
          onSubmit={(e) => {
            e.preventDefault();
            requestSave();
          }}
        >
          <SettingsSection
            id="automation"
            title="Automation"
            description="What fouine does on its own for this repo. Slash commands work whatever you pick."
            actions={<Edited on={changed(draft, baseline, ["enabled", "autoMerge", "mergeMethod", "refineEnabled", "implementEnabled", "autoReady"])} />}
          >
            <Field label="Level">
              <RadioCards
                columns={1}
                value={level}
                options={levelOptions}
                onValueChange={(v) => {
                  if (v === "custom") return;
                  const f = presetFlags(v as Exclude<AutomationLevel, "custom">);
                  setDraft((d) => ({
                    ...d,
                    enabled: f.enabled === 1,
                    autoMerge: f.auto_merge,
                    refineEnabled: f.refine_enabled,
                    implementEnabled: f.implement_enabled,
                    autoReady: f.auto_ready,
                  }));
                }}
              />
            </Field>
            <Field
              label="Auto-merge"
              hint="Merges PRs fouine approved once CI is green. Turning it on asks for confirmation."
            >
              <TriState
                value={draft.autoMerge}
                onChange={(v) => set("autoMerge", v)}
                globalWord={globalWord(settings?.auto_merge)}
                on="On"
                off="Off"
              />
            </Field>
            {autoMergeEffective === 1 && (
              <Field label="Merge method">
                <RadioCards
                  columns={4}
                  value={draft.mergeMethod ?? ""}
                  onValueChange={(v) => set("mergeMethod", v === "" ? null : (v as MergeMethod))}
                  options={[
                    { value: "", label: "Default", description: `Global: ${settings?.merge_method ?? "squash"}` },
                    { value: "squash", label: "Squash" },
                    { value: "merge", label: "Merge commit" },
                    { value: "rebase", label: "Rebase" },
                  ]}
                />
              </Field>
            )}
          </SettingsSection>

          <SettingsSection
            id="reviewer"
            title="Reviewer"
            description={draft.enabled ? "Reviews every PR on this repo." : "Auto-review is off: reviews only run on /fouine."}
            actions={<Edited on={changed(draft, baseline, ["model", "prompt", "denyTestCommands"])} />}
          >
            <Field label="Model">
              <ModelInput id="model" placeholder="Global default" value={draft.model} onChange={(v) => set("model", v)} />
            </Field>
            <Field label="Prompt" hint="Replaces the global review prompt for this repo. Empty uses the global one.">
              <Textarea
                rows={5}
                className="resize-y"
                placeholder="Global review prompt"
                value={draft.prompt}
                onChange={(e) => set("prompt", e.target.value)}
              />
            </Field>
            <Field label="Tests, lint, typecheck, build" hint="Whether the reviewer may run the project's checks.">
              <TriState
                value={draft.denyTestCommands}
                onChange={(v) => set("denyTestCommands", v)}
                globalWord={globalWord(settings?.deny_test_commands, "don't run", "run")}
                // 1 = deny, 0 = allow: the stored flag is a deny.
                on="Don't run"
                off="Run them"
              />
            </Field>
          </SettingsSection>

          <SettingsSection
            id="refiner"
            title="Refiner"
            description={refineOn ? "Refines newly opened issues." : "On demand only, via /fouine refine."}
            actions={<Edited on={changed(draft, baseline, ["refineEnabled", "refineModel", "refinePrompt"])} />}
          >
            <Field
              label="Auto-refine new issues"
              hint={
                <>
                  Always available on demand via <span className="font-mono text-zinc-400">/fouine refine</span>.
                </>
              }
            >
              <TriState
                value={draft.refineEnabled}
                onChange={(v) => set("refineEnabled", v)}
                globalWord={globalWord(settings?.refine_enabled)}
                on="On"
                off="Off"
              />
            </Field>
            <Field label="Model">
              <ModelInput
                id="refine_model"
                placeholder="Reviewer's model"
                value={draft.refineModel}
                onChange={(v) => set("refineModel", v)}
              />
            </Field>
            <Field label="Prompt" hint="Replaces the global refine prompt for this repo.">
              <Textarea
                rows={4}
                className="resize-y"
                placeholder="Global refine prompt"
                value={draft.refinePrompt}
                onChange={(e) => set("refinePrompt", e.target.value)}
              />
            </Field>
          </SettingsSection>

          <SettingsSection
            id="implementer"
            title="Implementer"
            description={implementOn ? "Implements issues once they carry the ready label." : "On demand only, via /fouine implement."}
            actions={
              <Edited
                on={changed(draft, baseline, ["implementEnabled", "autoReady", "implementLabel", "implementModel", "implementPrompt"])}
              />
            }
          >
            <Field
              label="Implement labelled issues"
              hint={
                <>
                  Always available on demand via <span className="font-mono text-zinc-400">/fouine implement</span>.
                </>
              }
            >
              <TriState
                value={draft.implementEnabled}
                onChange={(v) => set("implementEnabled", v)}
                globalWord={globalWord(settings?.implement_enabled)}
                on="On"
                off="Off"
              />
            </Field>
            <Field label="Mark issues ready itself" hint="fouine adds the ready label when an issue is clear. Humans can still add it.">
              <TriState
                value={draft.autoReady}
                onChange={(v) => set("autoReady", v)}
                globalWord={globalWord(settings?.auto_ready)}
                on="On"
                off="Off"
              />
            </Field>
            <Field label="Ready label" hint={`The label that starts the implementer. Empty inherits the global one (${settings?.implement_label || "fouine-ready"}).`}>
              <Input
                className="max-w-xs font-mono"
                placeholder={settings?.implement_label || "fouine-ready"}
                value={draft.implementLabel}
                onChange={(e) => set("implementLabel", e.target.value)}
              />
            </Field>
            <Field label="Model">
              <ModelInput
                id="implement_model"
                placeholder="Reviewer's model"
                value={draft.implementModel}
                onChange={(v) => set("implementModel", v)}
              />
            </Field>
            <Field label="Prompt" hint="Replaces the global implement prompt for this repo.">
              <Textarea
                rows={4}
                className="resize-y"
                placeholder="Global implement prompt"
                value={draft.implementPrompt}
                onChange={(e) => set("implementPrompt", e.target.value)}
              />
            </Field>
          </SettingsSection>

          <SettingsSection
            id="fallback"
            title="Fallback models"
            description="When a run's model runs out of quota or stays rate-limited, the run carries on with the next model, in order. A list here replaces the global one."
            actions={<Edited on={changed(draft, baseline, ["fallbackModels"])} />}
          >
            <FallbackModelsInput
              id="repo_fallback_models"
              value={draft.fallbackModels}
              onChange={(v) => set("fallbackModels", v)}
              emptyHint={
                globalFallbacks.length
                  ? `Using the global list: ${globalFallbacks.join(" → ")}.`
                  : "No list here or in the global settings: no fallback."
              }
            />
          </SettingsSection>
        </form>

        <SettingsSection
          id="danger"
          title="Danger zone"
          description="Removes the repository from fouine. Runs are kept, GitHub is untouched."
        >
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-red-900/60 text-red-300 hover:bg-red-950/40 hover:text-red-200"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 size={14} aria-hidden />
              Delete repository
            </Button>
          </div>
        </SettingsSection>

        {(dirty || save.isError || savedAt != null) && (
          <SaveBar
            dirty={dirty}
            saving={save.isPending}
            error={dirty && save.isError ? save.error : null}
            saved={!dirty && savedAt != null}
            onReset={() => {
              setDraft(baseline);
              save.reset();
            }}
          />
        )}
      </SettingsLayout>
    </>
  );
}

/** Inherit / on / off as three always-visible choices, so the current state is never hidden. */
function TriState({
  value,
  onChange,
  globalWord,
  on,
  off,
  ...aria
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  /** How the global default currently resolves, in the option's own words. */
  globalWord: string;
  on: string;
  off: string;
  id?: string;
  "aria-describedby"?: string;
  "aria-labelledby"?: string;
}) {
  return (
    <RadioCards
      {...aria}
      columns={3}
      value={value === null ? "" : String(value)}
      onValueChange={(v) => onChange(v === "" ? null : Number(v))}
      options={[
        { value: "", label: "Default", description: `Global: ${globalWord}` },
        { value: "1", label: on },
        { value: "0", label: off },
      ]}
    />
  );
}

function Edited({ on }: { on: boolean }) {
  if (!on) return null;
  return <span className="text-label text-zinc-400">Unsaved</span>;
}

function SaveBar({
  dirty,
  saving,
  error,
  saved,
  onReset,
}: {
  dirty: boolean;
  saving: boolean;
  error: Error | null;
  saved: boolean;
  onReset: () => void;
}) {
  return (
    <div
      role="status"
      className={cn(
        // Clears the phone tab bar (3.5rem + safe area); sits flush on desktop.
        "sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex min-h-14 items-center justify-between gap-3 border-t px-4 py-3 md:bottom-4 md:mx-0 md:rounded-lg md:border",
        "border-zinc-800 bg-zinc-950/95 backdrop-blur",
        error && "border-red-900/60",
      )}
    >
      <div className="min-w-0 text-row">
        {saved ? (
          <span className="inline-flex items-center gap-1.5 text-emerald-300">
            <Check size={14} aria-hidden />
            Saved
          </span>
        ) : error ? (
          <span className="text-red-300">
            Couldn't save: {error.message}. Your edits are kept; fix the field or try again.
          </span>
        ) : (
          <span className="text-zinc-400">Unsaved changes</span>
        )}
      </div>
      {dirty && (
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onReset} disabled={saving}>
            Reset
          </Button>
          <Button type="submit" form="repo-settings" size="sm" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      )}
    </div>
  );
}
