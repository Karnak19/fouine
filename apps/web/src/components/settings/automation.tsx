import { api, type Settings } from "@/lib/api";
import { Field, RadioCards, Switch } from "@/components/form";
import { SettingsSection } from "@/components/settings-layout";
import { SaveActions, useSectionForm } from "@/components/settings/section-form";

type MergeMethod = "merge" | "squash" | "rebase";

const MERGE_METHODS = [
  { value: "squash", label: "Squash", description: "One commit per PR." },
  { value: "merge", label: "Merge commit", description: "Keeps every commit." },
  { value: "rebase", label: "Rebase", description: "Linear, no merge commit." },
];

// What fouine does on its own. Toggles are "1" or a deleted row (off), so
// every one is always sent.
export function AutomationSection({
  settings,
  onDirtyChange,
}: {
  settings: Settings;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const form = useSectionForm(
    {
      autoMerge: settings.auto_merge === "1",
      mergeMethod: (settings.merge_method ?? "squash") as MergeMethod,
      refineEnabled: settings.refine_enabled === "1",
      autoReady: settings.auto_ready === "1",
      implementEnabled: settings.implement_enabled === "1",
    },
    async (v) => {
      await api.settings.update({
        auto_merge: v.autoMerge ? "1" : "",
        merge_method: v.mergeMethod,
        refine_enabled: v.refineEnabled ? "1" : "",
        auto_ready: v.autoReady ? "1" : "",
        implement_enabled: v.implementEnabled ? "1" : "",
      });
      return v;
    },
    { onDirtyChange },
  );
  const v = form.value;

  return (
    <SettingsSection
      id="automation"
      title="Automation"
      description="What fouine does without being asked, on every repo that doesn't override it."
      actions={<SaveActions form={form} />}
    >
      <Field
        layout="row"
        label="Auto-merge approved PRs"
        hint="Once fouine approved, CI is green and no human requested changes. A new push re-arms it; drafts are skipped."
      >
        <Switch checked={v.autoMerge} onCheckedChange={(c) => form.set("autoMerge", c)} />
      </Field>

      {/* Always shown: a repo that turns auto-merge on for itself inherits
          this method even while the global switch is off. */}
      <Field label="Merge method" hint="Used whenever auto-merge is on, here or on a repo.">
        <RadioCards
          name="merge_method"
          value={v.mergeMethod}
          onValueChange={(m) => form.set("mergeMethod", m as MergeMethod)}
          options={MERGE_METHODS}
        />
      </Field>

      <Field
        layout="row"
        label="Refine new issues"
        hint={
          <>
            Runs the refiner when an issue opens. Always available on demand with{" "}
            <span className="font-mono">/fouine refine</span>.
          </>
        }
      >
        <Switch checked={v.refineEnabled} onCheckedChange={(c) => form.set("refineEnabled", c)} />
      </Field>

      <Field
        layout="row"
        label="Refiner marks issues ready"
        hint="Adds the ready label itself when an issue is clear enough. Humans can still add it."
      >
        <Switch checked={v.autoReady} onCheckedChange={(c) => form.set("autoReady", c)} />
      </Field>

      <Field
        layout="row"
        label="Implement labelled issues"
        hint={
          <>
            Runs the implementer when an issue gets the ready label. Always available on demand with{" "}
            <span className="font-mono">/fouine implement</span>.
          </>
        }
      >
        <Switch checked={v.implementEnabled} onCheckedChange={(c) => form.set("implementEnabled", c)} />
      </Field>
    </SettingsSection>
  );
}
