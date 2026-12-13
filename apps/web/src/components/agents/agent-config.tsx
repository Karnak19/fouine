import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { parseModelList } from "@fouine/shared/model-list";
import { api, type Settings } from "@/lib/api";
import { AGENTS } from "@/lib/agents";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox, Field } from "@/components/form";
import { ModelInput } from "@/components/model-input";
import { SaveActions, useSectionForm, type SectionForm } from "@/components/settings/section-form";

// Global model + instructions per agent (moved here from Settings → Agents).
// One disclosure row per agent; each row saves only its own keys. Blank model
// or prompt deletes the row, so the agent falls back down its cascade — the
// same semantics the old Settings form had.

type Dirty = (id: string) => (dirty: boolean) => void;

export function AgentConfig({ settings, track }: { settings: Settings; track: Dirty }) {
  const fallbacks = parseModelList(settings.fallback_models);
  return (
    <div className="divide-y divide-zinc-800/70 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40">
      <ReviewerConfig settings={settings} fallbacks={fallbacks} onDirtyChange={track("review")} />
      <RefinerConfig settings={settings} fallbacks={fallbacks} onDirtyChange={track("refine")} />
      <ImplementerConfig settings={settings} fallbacks={fallbacks} onDirtyChange={track("implement")} />
      <ImproverConfig settings={settings} fallbacks={fallbacks} onDirtyChange={track("improve")} />
      <ChatConfig settings={settings} onDirtyChange={track("chat")} />
    </div>
  );
}

interface ConfigProps {
  settings: Settings;
  fallbacks: string[];
  onDirtyChange: (dirty: boolean) => void;
}

function ReviewerConfig({ settings, fallbacks, onDirtyChange }: ConfigProps) {
  const form = useSectionForm(
    {
      model: settings.opencode_model ?? "",
      prompt: settings.default_prompt ?? "",
      denyTests: settings.deny_test_commands === "1",
    },
    async (v) => {
      const next = { model: v.model.trim(), prompt: v.prompt.trim(), denyTests: v.denyTests };
      await api.settings.update({
        opencode_model: next.model,
        default_prompt: next.prompt,
        deny_test_commands: next.denyTests ? "1" : "",
      });
      return next;
    },
    { onDirtyChange },
  );
  const v = form.value;
  return (
    <ConfigRow
      id="review"
      name={AGENTS.review.name}
      form={form}
      summary={[
        <ModelSummary key="m" model={form.baseline.model} fallback="server default" />,
        form.baseline.prompt ? "custom prompt" : "built-in prompt",
        form.baseline.denyTests ? "skips tests" : "may run tests",
      ]}
    >
      <ModelField id="cfg-review-model" value={v.model} onChange={(m) => form.set("model", m)} fallbacks={fallbacks}>
        Empty = the server default (<span className="font-mono">OPENCODE_MODEL</span>). Every other agent falls back to
        this one.
      </ModelField>
      <PromptField
        id="cfg-review-prompt"
        label="Review prompt"
        value={v.prompt}
        onChange={(p) => form.set("prompt", p)}
        placeholder="Reviewer instructions for repos without their own prompt…"
      />
      <Checkbox
        checked={v.denyTests}
        onCheckedChange={(c) => form.set("denyTests", c)}
        label="Don't run tests, linter, typechecker or build during a review"
      />
      <p className="-mt-3 pl-6 text-row text-zinc-500 text-pretty">
        CI already runs them, and the review worktree has no env vars, so they tend to fail for unrelated reasons and
        show up as findings.
      </p>
    </ConfigRow>
  );
}

function RefinerConfig({ settings, fallbacks, onDirtyChange }: ConfigProps) {
  const form = useSectionForm(
    { model: settings.refine_model ?? "", prompt: settings.default_refine_prompt ?? "" },
    async (v) => {
      const next = { model: v.model.trim(), prompt: v.prompt.trim() };
      await api.settings.update({ refine_model: next.model, default_refine_prompt: next.prompt });
      return next;
    },
    { onDirtyChange },
  );
  const v = form.value;
  return (
    <ConfigRow
      id="refine"
      name={AGENTS.refine.name}
      form={form}
      summary={[
        <ModelSummary key="m" model={form.baseline.model} fallback="review model" />,
        form.baseline.prompt ? "custom prompt" : "built-in prompt",
      ]}
    >
      <ModelField id="cfg-refine-model" value={v.model} onChange={(m) => form.set("model", m)} fallbacks={fallbacks}>
        Empty = each repo's review model.
      </ModelField>
      <PromptField
        id="cfg-refine-prompt"
        label="Refine prompt"
        value={v.prompt}
        onChange={(p) => form.set("prompt", p)}
        placeholder="Refiner instructions for repos without their own prompt…"
      />
    </ConfigRow>
  );
}

function ImplementerConfig({ settings, fallbacks, onDirtyChange }: ConfigProps) {
  const form = useSectionForm(
    {
      model: settings.implement_model ?? "",
      label: settings.implement_label ?? "",
      prompt: settings.default_implement_prompt ?? "",
    },
    async (v) => {
      const next = { model: v.model.trim(), label: v.label.trim(), prompt: v.prompt.trim() };
      await api.settings.update({
        implement_model: next.model,
        implement_label: next.label,
        default_implement_prompt: next.prompt,
      });
      return next;
    },
    { onDirtyChange },
  );
  const v = form.value;
  return (
    <ConfigRow
      id="implement"
      name={AGENTS.implement.name}
      form={form}
      summary={[
        <ModelSummary key="m" model={form.baseline.model} fallback="review model" />,
        <span key="l" className={form.baseline.label ? "font-mono" : undefined}>
          {form.baseline.label ? `label ${form.baseline.label}` : "default label"}
        </span>,
        form.baseline.prompt ? "custom prompt" : "built-in prompt",
      ]}
    >
      <ModelField id="cfg-implement-model" value={v.model} onChange={(m) => form.set("model", m)} fallbacks={fallbacks}>
        Empty = each repo's review model.
      </ModelField>
      <Field label="Trigger label" hint="The issue label that starts the implementer.">
        <Input
          className="max-w-xs font-mono"
          spellCheck={false}
          placeholder="fouine-ready"
          value={v.label}
          onChange={(e) => form.set("label", e.target.value)}
        />
      </Field>
      <PromptField
        id="cfg-implement-prompt"
        label="Implement prompt"
        value={v.prompt}
        onChange={(p) => form.set("prompt", p)}
        placeholder="Implementer instructions for repos without their own prompt…"
      />
    </ConfigRow>
  );
}

function ImproverConfig({ settings, fallbacks, onDirtyChange }: ConfigProps) {
  const form = useSectionForm(
    { model: settings.improver_model ?? "" },
    async (v) => {
      const next = { model: v.model.trim() };
      await api.settings.update({ improver_model: next.model });
      return next;
    },
    { onDirtyChange },
  );
  return (
    <ConfigRow
      id="improve"
      name={AGENTS.improve.name}
      form={form}
      summary={[<ModelSummary key="m" model={form.baseline.model} fallback="review model" />, "global only"]}
    >
      <ModelField
        id="cfg-improve-model"
        value={form.value.model}
        onChange={(m) => form.set("model", m)}
        fallbacks={fallbacks}
      >
        Global only. It runs rarely but shapes every later review, so it's worth a stronger model than the reviewer.
        Empty = the review model.
      </ModelField>
    </ConfigRow>
  );
}

function ChatConfig({ settings, onDirtyChange }: Omit<ConfigProps, "fallbacks">) {
  const form = useSectionForm(
    { model: settings.chat_model ?? "" },
    async (v) => {
      const next = { model: v.model.trim() };
      await api.settings.update({ chat_model: next.model });
      return next;
    },
    { onDirtyChange },
  );
  return (
    <ConfigRow
      id="chat"
      name="Chat"
      form={form}
      summary={[<ModelSummary key="m" model={form.baseline.model} fallback="env default" />, "Insights chat and build"]}
    >
      <ModelField id="cfg-chat-model" value={form.value.model} onChange={(m) => form.set("model", m)}>
        Global only and independent of the review model; must be OpenAI-compatible. No fallbacks. Empty ={" "}
        <span className="font-mono">OPENCODE_CHAT_MODEL</span>, then the built-in default.
      </ModelField>
    </ConfigRow>
  );
}

// --- pieces -------------------------------------------------------------------

function ModelSummary({ model, fallback }: { model: string; fallback: string }) {
  return model ? <span className="font-mono text-zinc-300">{model}</span> : <span>{fallback}</span>;
}

/** One agent's disclosure row: name + current config summary, then its editor. */
function ConfigRow({
  id,
  name,
  summary,
  form,
  children,
}: {
  id: string;
  name: string;
  summary: ReactNode[];
  form: SectionForm;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const bodyId = `cfg-${id}-body`;
  return (
    <div className={cn(open && "bg-zinc-900/30")}>
      <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full min-w-0 items-center gap-3 px-gutter py-row text-left outline-none transition-colors hover:bg-zinc-800/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <ChevronRight
            size={14}
            aria-hidden
            className={cn("shrink-0 text-zinc-500 transition-transform duration-150", open && "rotate-90")}
          />
          <span className="w-24 shrink-0 text-row font-medium text-zinc-100">{name}</span>
          <span className="min-w-0 flex-1 truncate text-label text-zinc-500">
            {summary.map((s, i) => (
              <span key={i}>
                {i > 0 && <span className="text-zinc-700"> · </span>}
                {s}
              </span>
            ))}
          </span>
          {form.dirty && !open && <span className="shrink-0 text-label text-zinc-300">unsaved</span>}
      </button>
      {/* Stays mounted while closed so an unsaved edit survives collapsing. */}
      <div id={bodyId} role="group" aria-label={`${name} configuration`} hidden={!open} className="px-gutter pb-5 sm:pl-[3.25rem]">
        <div className="max-w-form space-y-5 pt-1">
          {children}
          <SaveActions form={form} className="justify-start" />
        </div>
      </div>
    </div>
  );
}

function ModelField({
  id,
  value,
  onChange,
  fallbacks,
  children,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  fallbacks?: string[];
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-body font-medium text-zinc-200">
        Model
      </label>
      <div className="max-w-md space-y-1.5">
        <ModelInput id={id} placeholder="provider/model" value={value} onChange={onChange} />
      </div>
      <p className="text-row text-zinc-500 text-pretty">{children}</p>
      {fallbacks && (
        <p className="text-row text-zinc-500">
          {fallbacks.length > 0 ? (
            <>
              Then falls back to{" "}
              {fallbacks.map((f, i) => (
                <span key={f}>
                  {i > 0 && <span className="text-zinc-600">, </span>}
                  <span className="font-mono text-zinc-400">{f}</span>
                </span>
              ))}
              .{" "}
            </>
          ) : (
            "No fallback models. "
          )}
          <Link to="/settings" hash="fallbacks" className="text-ember-300 hover:text-ember-200 focus-ring rounded-sm">
            Edit fallbacks
          </Link>
        </p>
      )}
    </div>
  );
}

function PromptField({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <Field label={label} hint="Applies to repos without their own prompt. Empty = the built-in prompt." htmlFor={id}>
      <Textarea
        id={id}
        rows={6}
        className="resize-y"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}
