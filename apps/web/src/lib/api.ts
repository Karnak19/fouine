import { treaty } from "@elysiajs/eden";
import type { App } from "~/server/api";
import type {
  AgentKind,
  AgentStatsRow,
  DailyStatsRow,
  FindingRow,
  FindingsDailyRow,
  InboxResponse,
  LoopStats,
  ModelStatsRow,
  ProjectStatsRow,
  ProposalRow,
  ReliabilityRow,
  RepoHealthRow,
  RepoRow,
  ReviewRow,
  SeverityStatsRow,
  SkillMetaRow,
  TopCostRow,
  TopFileRow,
  TriggerStatsRow,
} from "@fouine/shared";

// The API row shapes are declared once in @fouine/shared and re-exported here,
// so components keep importing them from "@/lib/api". They aren't hand
// duplicates: the server's prepared statements are typed with these same
// interfaces, so Eden already infers them structurally — re-exporting is
// just a convenience import path for components.
export type {
  AgentKind,
  AgentRunRow,
  AgentStatsRow,
  DailyStatsRow,
  FindingRow,
  FindingsDailyRow,
  HealthSummary,
  InboxResponse,
  LoopStats,
  ModelStatsRow,
  NeedsYouRow,
  ProducedRow,
  ProjectStatsRow,
  ProposalRow,
  ReliabilityRow,
  RepoHealthRow,
  RepoRow,
  ReviewRow,
  SeverityStatsRow,
  TopCostRow,
  TopFileRow,
  TriggerStatsRow,
  // What /api/skills returns: the skill row minus the files blob.
  SkillMetaRow as SkillRow,
} from "@fouine/shared";

// Same origin, relative — matches the previous `fetch("/api/...")` wrapper.
// Cookies ride along automatically for a same-origin request, same as before.
// parseDate: false — Eden's JSON reviver otherwise sniffs any string shaped
// like a date (including our plain "YYYY-MM-DD" day buckets, e.g.
// DailyStatsRow.day) and silently swaps it for a real Date object. Nothing
// here wants that: `day` is a label used as a map key and rendered as text,
// and a stray Date crashes any of those spots with "Objects are not valid as
// a React child".
const client = treaty<App>(window.location.origin, { parseDate: false });
const c = client.api;

// Server errors are `{ error }` JSON (typed error statuses via Elysia's
// `status()`) or Elysia's own 422 validation body — `{ type, on, summary,
// message, ... }` — for a query/body that fails its schema. `summary` is the
// human-readable one-liner ("Expected string on 'status'"); `message` is
// there too but as a JSON-stringified detail blob, so prefer `summary`.
function toError(error: { status: number; value: unknown }): Error {
  const v = error.value;
  if (v && typeof v === "object") {
    const m =
      (v as Record<string, unknown>).error ??
      (v as Record<string, unknown>).summary ??
      (v as Record<string, unknown>).message;
    if (typeof m === "string" && m) return new Error(m);
  }
  if (typeof v === "string" && v) return new Error(v);
  return new Error(`HTTP ${error.status}`);
}

function unwrap<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw toError(error as { status: number; value: unknown });
  return data as T;
}

// For 204 routes: nothing to return, only an error to surface.
function ok({ error }: { error: unknown }): void {
  if (error) throw toError(error as { status: number; value: unknown });
}

export interface Stats {
  projects: ProjectStatsRow[];
  models: ModelStatsRow[];
  daily: DailyStatsRow[];
  triggers: TriggerStatsRow[];
  latency: { avg: number | null; count: number; p95: number | null };
  topCost: TopCostRow[];
  severity: SeverityStatsRow[];
  // Every model ever seen, unfiltered and alphabetical — it populates the
  // model dropdown, so it must not shrink when a filter is applied.
  allModels: string[];
}

export type StatsRange = "24h" | "7d" | "30d" | "90d" | "all";

export interface StatsQuery {
  range?: StatsRange;
  // YYYY-MM-DD custom window. When either is set the server ignores `range`.
  from?: string;
  to?: string;
  repo?: string;
  model?: string;
}

export type ReviewStatus = "pending" | "running" | "completed" | "failed" | "skipped";

export interface ReviewsQuery extends StatsQuery {
  status?: ReviewStatus;
  // One agent across all its triggers ("review" = every PR trigger).
  agent?: AgentKind;
  // One PR (or issue, for refine/implement) number; pair it with `repo`.
  pr?: number;
  // Keyset cursor: rows with id < before. Pass the last row's id for page 2.
  before?: number;
  limit?: number;
}

// p50/p95 are null for a day with no completed reviews — render a dash, not a 0.
export interface LatencyDayRow {
  day: string;
  count: number;
  p50: number | null;
  p95: number | null;
}

export interface StatsCharts {
  reliability: ReliabilityRow[];
  latency: LatencyDayRow[];
  latencyTruncated: boolean;
  findingsDaily: FindingsDailyRow[];
  topFiles: TopFileRow[];
}

export interface ModelOption {
  id: string;
  provider: string;
  providerName: string;
  model: string;
  modelName: string;
  configured: boolean;
}

// Provider key state as GET /settings reports it: never the secret value
// itself (see settingsSnapshot in apps/server/src/server/api.ts) — just where
// it currently comes from, so the dashboard can show "using dashboard key" /
// "using env var" / "not set" and disable a provider's Test button.
export type KeySource = "dashboard" | "env" | "none";

export interface Settings {
  // Write-only on PUT: a non-empty value sets/rotates the row, "" clears it
  // back to the env fallback. Never populated from GET — see the
  // opencode_key_source/zai_key_source/commandcode_key_source fields below.
  opencode_api_key?: string;
  zai_api_key?: string;
  commandcode_api_key?: string;
  // Read-only, GET-only.
  opencode_key_source?: KeySource;
  zai_key_source?: KeySource;
  commandcode_key_source?: KeySource;
  opencode_model?: string;
  default_prompt?: string;
  improver_model?: string;
  // Global refiner/implementer defaults. Empty string deletes the row, i.e.
  // fall back to each repo's review model.
  refine_model?: string;
  implement_model?: string;
  // Chat + /build model. Empty string deletes the row -> OPENCODE_CHAT_MODEL.
  chat_model?: string;
  // Fallback models (#185): a JSON array of "provider/model" specs, in order.
  // "[]" or "" deletes the row (no fallback).
  fallback_models?: string;
  // "1" = on, "" = delete the row (off). See SETTINGS.DENY_TEST_COMMANDS.
  deny_test_commands?: string;
  // "1" = on, "" = delete the row (off). Default off.
  auto_merge?: string;
  // Default "squash".
  merge_method?: "merge" | "squash" | "rebase";
  // "1" = on, "" = delete the row (off). Default off.
  refine_enabled?: string;
  default_refine_prompt?: string;
  // "1" = on, "" = delete the row (off). Default off.
  implement_enabled?: string;
  // Empty string = use the built-in default ("fouine-ready").
  implement_label?: string;
  default_implement_prompt?: string;
  // "1" = on, "" = delete the row (off). Default off.
  auto_ready?: string;
  // Channels (#176). Secret fields are write-only on PUT (never returned by
  // GET); the wiring rows are JSON strings that round-trip.
  slack_signing_secret?: string;
  slack_bot_token?: string;
  slack_bot_user_id?: string;
  discord_public_key?: string;
  discord_bot_token?: string;
  discord_application_id?: string;
  discord_gateway?: string;
  channel_targets?: string;
  channel_health?: string;
}

// Query keys for the lot-0b endpoints. Each sits under the prefix the existing
// live-event handlers already invalidate (["reviews"], ["repos"], ["agents"]),
// so a review:created/updated nudge refreshes them with no new wiring.
export const queryKeys = {
  inbox: (repo?: string) => ["reviews", "inbox", repo ?? null] as const,
  repoHealth: () => ["repos", "health"] as const,
  loop: (q: StatsQuery) => ["agents", "loop", q] as const,
  proposals: (q: StatsQuery & { limit?: number }) => ["agents", "proposals", q] as const,
  runs: (q: ReviewsQuery) => ["reviews", q] as const,
};

// Route query objects go straight to Eden — it drops null/undefined keys
// itself, same "no filter" behavior the old hand-rolled qs() gave us.
function statsQuery(q: StatsQuery) {
  return { range: q.range, from: q.from, to: q.to, repo: q.repo, model: q.model };
}

export const api = {
  repos: {
    list: async () => unwrap<RepoRow[]>(await c.repos.get()),
    get: async (owner: string, name: string) =>
      unwrap<RepoRow>(await c.repos({ owner })({ name }).get()),
    create: async (data: { full_name: string; installation_id: number }) =>
      unwrap<RepoRow>(await c.repos.post(data)),
    update: async (
      owner: string,
      name: string,
      // deny_test_commands: 1 = deny, 0 = allow, null = inherit the global
      // default. Absent leaves the stored value alone, so clearing an override
      // means sending an explicit null.
      data: {
        prompt?: string;
        model?: string;
        enabled?: number;
        deny_test_commands?: number | null;
        // 1/0, null = inherit the global default. Absent leaves it unchanged.
        auto_merge?: number | null;
        merge_method?: "merge" | "squash" | "rebase" | null;
        // 1/0, null = inherit the global default. Absent leaves it unchanged.
        refine_enabled?: number | null;
        refine_prompt?: string;
        // 1/0, null = inherit the global default. Absent leaves it unchanged.
        implement_enabled?: number | null;
        // null = inherit the global label. Absent leaves it unchanged.
        implement_label?: string | null;
        // 1/0, null = inherit the global default. Absent leaves it unchanged.
        auto_ready?: number | null;
        implement_prompt?: string;
        // null = inherit the review model override (then the global default). Absent leaves it unchanged.
        refine_model?: string | null;
        implement_model?: string | null;
        // Fallback models (#185). null or [] = inherit the global list. Absent leaves it unchanged.
        fallback_models?: string[] | null;
      },
    ) => unwrap<RepoRow>(await c.repos({ owner })({ name }).put(data)),
    delete: async (owner: string, name: string) =>
      ok(await c.repos({ owner })({ name }).delete()),
    reviews: async (owner: string, name: string) =>
      unwrap<ReviewRow[]>(await c.repos({ owner })({ name }).reviews.get()),
    prReviews: async (owner: string, name: string, number: number) =>
      unwrap<ReviewRow[]>(await c.repos({ owner })({ name }).pr({ number }).get()),
    improve: async (owner: string, name: string) =>
      unwrap<{ ok: boolean }>(await c.repos({ owner })({ name }).improve.post()),
    refine: async (owner: string, name: string, issue: number) =>
      unwrap<{ ok: boolean }>(await c.repos({ owner })({ name }).refine({ issue }).post()),
    implement: async (owner: string, name: string, issue: number) =>
      unwrap<{ ok: boolean }>(await c.repos({ owner })({ name }).implement({ issue }).post()),
    // Every repo: last run (status + time), runs/failures/cost over 7 days.
    health: async () => unwrap<RepoHealthRow[]>(await c.repos.health.get()),
  },
  // Home screen: running now, needs you, produced (7d), 24h health.
  inbox: {
    get: async (repo?: string) => unwrap<InboxResponse>(await c.inbox.get({ query: { repo } })),
  },
  reviews: {
    list: async () => unwrap<ReviewRow[]>(await c.reviews.get()),
    // Kept separate from `list` so the zero-arg version stays usable as a bare
    // react-query queryFn (which would otherwise pass its context as filters).
    query: async (q: ReviewsQuery) =>
      unwrap<ReviewRow[]>(
        await c.reviews.get({
          query: {
            ...statsQuery(q),
            status: q.status,
            agent: q.agent,
            pr: q.pr,
            before: q.before,
            limit: q.limit,
          },
        }),
      ),
    get: async (id: number) => unwrap<ReviewRow>(await c.reviews({ id }).get()),
    findings: async (id: number) =>
      unwrap<FindingRow[]>(await c.reviews({ id }).findings.get()),
    session: async (id: number) => unwrap<unknown>(await c.reviews({ id }).session.get()),
    retry: async (id: number) => unwrap<{ ok: boolean }>(await c.reviews({ id }).retry.post()),
    stop: async (id: number) =>
      unwrap<{ ok: boolean; live?: boolean; reason?: string }>(
        await c.reviews({ id }).stop.post(),
      ),
  },
  stats: {
    get: async () => unwrap<Stats>(await c.stats.get()),
    query: async (q: StatsQuery) => unwrap<Stats>(await c.stats.get({ query: statsQuery(q) })),
    // Separate route so the dashboard's /stats payload doesn't carry the
    // latency samples these panels need and it never renders.
    charts: async (q: StatsQuery) =>
      unwrap<StatsCharts>(await c.stats.charts.get({ query: statsQuery(q) })),
  },
  agents: {
    // One row per raw trigger; the Agents page rolls them up into the four
    // agents. Same range/repo/model filters as the /stats siblings.
    query: async (q: StatsQuery) =>
      unwrap<{ agents: AgentStatsRow[] }>(await c.agents.get({ query: statsQuery(q) })),
    // Closed-loop stage counts. No range = all-time, like /stats.
    loop: async (q: StatsQuery) =>
      unwrap<LoopStats>(await c.agents.loop.get({ query: statsQuery(q) })),
    // Completed improver runs with their REVIEW.md proposal, newest first.
    proposals: async (q: StatsQuery & { limit?: number }) =>
      unwrap<ProposalRow[]>(
        await c.agents.proposals.get({ query: { ...statsQuery(q), limit: q.limit } }),
      ),
  },
  models: {
    // Server-side filtered and capped — the full models.dev catalog is ~1MB.
    search: async (q: string, all = false) =>
      unwrap<{ models: ModelOption[]; total: number; providers: string[]; error?: string }>(
        await c.models.get({ query: { q, all: all ? "1" : undefined } }),
      ),
  },
  settings: {
    get: async () => unwrap<Settings>(await c.settings.get()),
    update: async (data: Settings) => unwrap<Settings>(await c.settings.put(data)),
    // provider: the test-button slot, not the raw opencode provider id — see
    // TEST_PROVIDERS in apps/server/src/server/api.ts.
    test: async (provider: "opencode" | "zai" | "commandcode") =>
      unwrap<{ ok: boolean; model?: string; text?: string; error?: string }>(
        await c.settings.test({ provider }).get(),
      ),
  },
  skills: {
    list: async () => unwrap<SkillMetaRow[]>(await c.skills.get()),
    install: async (url: string) => unwrap<SkillMetaRow>(await c.skills.post({ url })),
    setEnabled: async (name: string, enabled: boolean) =>
      unwrap<SkillMetaRow>(await c.skills({ name }).put({ enabled })),
    remove: async (name: string) => ok(await c.skills({ name }).delete()),
  },
};
