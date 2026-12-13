import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/empty-state";
import { SettingsLayout } from "@/components/settings-layout";
import { UnsavedGuard, useDirtyRegistry } from "@/components/settings/section-form";
import { ProviderKeysSection } from "@/components/settings/provider-keys";
import { AutomationSection } from "@/components/settings/automation";
import { FallbackModelsSection } from "@/components/settings/fallback-models";
import { ChannelsSection } from "@/components/settings/channels";
import { SkillsSection } from "@/components/settings/skills";

// Global settings: defaults for every repo. Each section saves on its own
// (only its fields), so there is no page-wide Save. Agent models and prompts
// moved to the Agents page.

const SECTIONS = [
  { id: "keys", label: "Provider keys" },
  { id: "automation", label: "Automation" },
  { id: "fallbacks", label: "Fallback models" },
  { id: "channels", label: "Channels" },
  { id: "skills", label: "Reviewer skills" },
];

export default function SettingsPage() {
  const { data: settings, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["settings"],
    queryFn: api.settings.get,
  });
  const { dirty, track } = useDirtyRegistry();

  const header = (
    <PageHeader
      title="Settings"
      meta={
        <>
          Defaults for every repo; a repo can override most of them in its Settings tab. Agent models and prompts live
          in{" "}
          <Link to="/agents" hash="configuration" className="text-ember-300 hover:text-ember-200 focus-ring rounded-sm">
            Agents
          </Link>
          .
        </>
      }
    />
  );

  // Sections seed their fields from the first load, so nothing renders until
  // the real values are in (editing early would save blanks over them).
  if (!settings) {
    return (
      <div className="space-y-7">
        {header}
        {isError ? (
          <ErrorState
            title="Couldn't load settings"
            cause={error}
            remedy="Check the server is running, then retry."
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        ) : (
          <SettingsSkeleton />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {header}
      <UnsavedGuard dirty={dirty} />
      <SettingsLayout sections={SECTIONS}>
        <ProviderKeysSection settings={settings} onDirtyChange={track("keys")} />
        <AutomationSection settings={settings} onDirtyChange={track("automation")} />
        <FallbackModelsSection settings={settings} onDirtyChange={track("fallbacks")} />
        <ChannelsSection settings={settings} onDirtyChange={track("channels")} />
        <SkillsSection />
      </SettingsLayout>
    </div>
  );
}

const BAR = "rounded bg-zinc-800/70 animate-pulse motion-reduce:animate-none";

function SettingsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading settings" className="lg:grid lg:grid-cols-[10rem_minmax(0,var(--container-form))] lg:gap-12">
      <div className="hidden space-y-2 lg:block">
        {SECTIONS.map((s) => (
          <div key={s.id} className={`${BAR} h-5 w-28`} />
        ))}
      </div>
      <div className="space-y-5">
        <div className={`${BAR} h-6 w-36`} />
        <div className="divide-y divide-zinc-800/70 rounded-lg border border-zinc-800">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-4 px-gutter py-row">
              <div className={`${BAR} h-4 w-32`} />
              <div className={`${BAR} h-3.5 w-28`} />
              <div className={`${BAR} ml-auto h-8 w-14`} />
            </div>
          ))}
        </div>
        <div className={`${BAR} h-9 max-w-md`} />
        <div className={`${BAR} h-9 max-w-md`} />
      </div>
    </div>
  );
}
