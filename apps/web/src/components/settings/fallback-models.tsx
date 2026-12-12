import { normalizeModelList, parseModelList } from "@fouine/shared/model-list";
import { api, type Settings } from "@/lib/api";
import { FallbackModelsInput } from "@/components/fallback-models-input";
import { SettingsSection } from "@/components/settings-layout";
import { SaveActions, useSectionForm } from "@/components/settings/section-form";

export function FallbackModelsSection({
  settings,
  onDirtyChange,
}: {
  settings: Settings;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const form = useSectionForm(
    { models: parseModelList(settings.fallback_models) },
    async (v) => {
      // Blank and duplicate rows are dropped here and again on the server; an
      // empty list deletes the row. What was saved is the cleaned list.
      const models = normalizeModelList(v.models);
      await api.settings.update({ fallback_models: JSON.stringify(models) });
      return { models };
    },
    { onDirtyChange },
  );

  return (
    <SettingsSection
      id="fallbacks"
      title="Fallback models"
      description="When a run's model runs out of quota or hits a lasting rate limit, the run carries on in the same session with the next model here, in order. A repo can set its own list, which replaces this one."
      actions={<SaveActions form={form} />}
    >
      <FallbackModelsInput
        id="fallback_models"
        value={form.value.models}
        onChange={(models) => form.set("models", models)}
        emptyHint="No fallback: a rate limit or quota error is left to opencode's own retries, and the run fails if they run out."
      />
      <div className="space-y-1 text-row text-zinc-500 text-pretty">
        <p>
          A lasting limit is a wait over a minute or a second 429 in a row; a short 429 is left to opencode. Applies to
          reviews, the refiner, implementer and improver. Not to Chat, Build, MCP, Slack, Discord or the key Test.
        </p>
        <p>
          Each switch uses one of opencode's 10 retries for that step, so about 9 fallbacks at most. Models opencode
          doesn't list as available are skipped.
        </p>
      </div>
    </SettingsSection>
  );
}
