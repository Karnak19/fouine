import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { api, type Settings } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, Switch } from "@/components/form";
import { SectionLabel } from "@/components/panel";
import { SettingsSection } from "@/components/settings-layout";
import { SaveActions, useSectionForm } from "@/components/settings/section-form";

// Slack and Discord (#176). Secrets are write-only (blank keeps the stored
// one); the ids and the per-repo wiring round-trip.
export function ChannelsSection({
  settings,
  onDirtyChange,
}: {
  settings: Settings;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const form = useSectionForm(
    {
      slackSigningSecret: "",
      slackBotToken: "",
      slackBotUserId: settings.slack_bot_user_id ?? "",
      discordPublicKey: settings.discord_public_key ?? "",
      discordBotToken: "",
      discordApplicationId: settings.discord_application_id ?? "",
      discordGateway: settings.discord_gateway !== "0",
      channelTargets: settings.channel_targets ?? "",
    },
    async (v, base) => {
      const data: Settings = {
        slack_bot_user_id: v.slackBotUserId.trim(),
        discord_public_key: v.discordPublicKey.trim(),
        discord_application_id: v.discordApplicationId.trim(),
        channel_targets: v.channelTargets.trim(),
      };
      if (v.slackSigningSecret.trim()) data.slack_signing_secret = v.slackSigningSecret.trim();
      if (v.slackBotToken.trim()) data.slack_bot_token = v.slackBotToken.trim();
      if (v.discordBotToken.trim()) data.discord_bot_token = v.discordBotToken.trim();
      // Only sent when toggled: once the row exists it always wins, and sending
      // it on every save would defeat the DISCORD_GATEWAY env escape hatch.
      if (v.discordGateway !== base.discordGateway) data.discord_gateway = v.discordGateway ? "1" : "0";
      await api.settings.update(data);
      return {
        ...v,
        slackSigningSecret: "",
        slackBotToken: "",
        discordBotToken: "",
        slackBotUserId: v.slackBotUserId.trim(),
        discordPublicKey: v.discordPublicKey.trim(),
        discordApplicationId: v.discordApplicationId.trim(),
        channelTargets: v.channelTargets.trim(),
      };
    },
    { onDirtyChange },
  );
  const v = form.value;

  return (
    <SettingsSection
      id="channels"
      title="Channels"
      description={
        <>
          Read-only ways into fouine from Slack and Discord. Point each platform's request URL at{" "}
          <span className="font-mono">/webhook/channels/slack</span> or{" "}
          <span className="font-mono">/webhook/channels/discord</span>; the signature is checked before the agent sees
          anything.
        </>
      }
      actions={<SaveActions form={form} />}
    >
      <ChannelWarnings raw={settings.channel_health} />

      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        <fieldset className="min-w-0 space-y-4">
          <legend className="mb-3">
            <SectionLabel as="div">Slack</SectionLabel>
          </legend>
          <Field label="Signing secret">
            <Input
              type="password"
              autoComplete="off"
              placeholder="Unchanged"
              value={v.slackSigningSecret}
              onChange={(e) => form.set("slackSigningSecret", e.target.value)}
            />
          </Field>
          <Field label="Bot token">
            <Input
              type="password"
              autoComplete="off"
              placeholder="xoxb-…, or unchanged"
              value={v.slackBotToken}
              onChange={(e) => form.set("slackBotToken", e.target.value)}
            />
          </Field>
          <Field label="Bot user id" hint="Optional. Skips Slack's auth lookup at startup.">
            <Input
              className="font-mono"
              spellCheck={false}
              placeholder="U0123ABCD"
              value={v.slackBotUserId}
              onChange={(e) => form.set("slackBotUserId", e.target.value)}
            />
          </Field>
        </fieldset>

        <fieldset className="min-w-0 space-y-4">
          <legend className="mb-3">
            <SectionLabel as="div">Discord</SectionLabel>
          </legend>
          <Field label="Public key">
            <Input
              className="font-mono"
              spellCheck={false}
              placeholder="Application public key"
              value={v.discordPublicKey}
              onChange={(e) => form.set("discordPublicKey", e.target.value)}
            />
          </Field>
          <Field label="Bot token">
            <Input
              type="password"
              autoComplete="off"
              placeholder="Unchanged"
              value={v.discordBotToken}
              onChange={(e) => form.set("discordBotToken", e.target.value)}
            />
          </Field>
          <Field label="Application id">
            <Input
              className="font-mono"
              spellCheck={false}
              placeholder="1234567890"
              value={v.discordApplicationId}
              onChange={(e) => form.set("discordApplicationId", e.target.value)}
            />
          </Field>
          <Field layout="row" label="Gateway connection" hint="Keeps a WebSocket open for DMs and @mentions.">
            <Switch checked={v.discordGateway} onCheckedChange={(c) => form.set("discordGateway", c)} />
          </Field>
        </fieldset>
      </div>

      <Field
        label="Per-repo channels"
        hint="JSON. One post per review per channel, fire-and-forget. A channel that fails 5 times in a row is disabled and flagged above."
      >
        <Textarea
          rows={6}
          spellCheck={false}
          className="resize-y font-mono text-label"
          placeholder={`{\n  "owner/repo": [\n    { "platform": "slack", "channel": "C0123456789" },\n    { "platform": "discord", "channel": "123456789012345678" }\n  ]\n}`}
          value={v.channelTargets}
          onChange={(e) => form.set("channelTargets", e.target.value)}
        />
      </Field>
    </SettingsSection>
  );
}

// Auto-disabled channels, from the CHANNEL_HEALTH row the notification path
// maintains. Only disabled entries show: a healthy channel needs no UI.
// Clearing the row resets every streak — the manual re-enable path (saving
// credentials alone never resurrects a channel that keeps failing).
function ChannelWarnings({ raw }: { raw?: string }) {
  const queryClient = useQueryClient();
  let health: Record<string, { failures?: number; disabled?: boolean; lastError?: string }> = {};
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) health = parsed;
    } catch {
      // A malformed row isn't worth blocking the page; the notifier treats it as empty too.
    }
  }
  const disabled = Object.entries(health).filter(([, value]) => value?.disabled);
  const clear = useMutation({
    mutationFn: () => api.settings.update({ channel_health: "" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["settings"] }),
  });
  if (disabled.length === 0) return null;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg border border-red-900/50 bg-red-950/20 px-gutter py-3">
      <CircleAlert size={16} className="mt-0.5 shrink-0 text-red-400" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-body text-zinc-200">
          {disabled.length === 1 ? "A channel was disabled" : `${disabled.length} channels were disabled`} after
          repeated failures
        </p>
        {disabled.map(([key, value]) => (
          <p key={key} className="break-words font-mono text-label text-red-300/80">
            {key}: {value.failures ?? "?"} failures in a row{value.lastError ? `, last: ${value.lastError}` : ""}
          </p>
        ))}
        <p className="text-label text-zinc-500">Fix the credentials or channel id, then re-enable to try again.</p>
        {clear.isError && <p className="text-label text-red-300">Couldn't re-enable: {clear.error.message}</p>}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="shrink-0"
        disabled={clear.isPending}
        onClick={() => clear.mutate()}
      >
        {clear.isPending ? "Re-enabling…" : "Re-enable"}
      </Button>
    </div>
  );
}
