// The REST contract between the server and the dashboard: the row shapes the
// API actually hands back. Both sides import these instead of keeping two
// hand-written copies in sync.
// ponytail: plain interfaces, no zod, no codegen — the SQL is the validator and
// these describe what it returns. Add runtime validation only if a third party
// ever posts these shapes.

export interface RepoRow {
  full_name: string;
  installation_id: number;
  prompt: string | null;
  model: string | null;
  // SQLite boolean: 0 | 1, not a JS boolean.
  enabled: number;
  // Per-repo override for the deny-test-commands toggle. NULL = inherit the
  // global default, 1 = deny, 0 = explicitly allow.
  deny_test_commands: number | null;
  // Per-repo override for auto-merge. NULL = inherit the global setting, 1 =
  // on, 0 = explicitly off.
  auto_merge: number | null;
  // Per-repo override for the merge method. NULL = inherit the global setting.
  merge_method: "merge" | "squash" | "rebase" | null;
  // Per-repo override for auto-refinement of newly opened issues. NULL =
  // inherit the global setting, 1 = on, 0 = explicitly off. Only gates the
  // automatic trigger; `/fouine refine` works on any enabled repo.
  refine_enabled: number | null;
  // Per-repo refiner prompt override. NULL = inherit the global default.
  refine_prompt: string | null;
  // Per-repo refiner/implementer model override. NULL = inherit the review model override, else the global default.
  refine_model: string | null;
  // Per-repo override for implementing issues on label. NULL = inherit the
  // global setting, 1 = on, 0 = explicitly off. Only gates the label
  // trigger; `/fouine implement` works on any enabled repo.
  implement_enabled: number | null;
  // Per-repo label that triggers the implementer. NULL = inherit the global
  // label (default "fouine-ready").
  implement_label: string | null;
  // Per-repo override for letting the refiner add implement_label itself when
  // it judges an issue clear enough to implement. NULL = inherit the global
  // setting, 1 = on, 0 = explicitly off. A human adding the label always works.
  auto_ready: number | null;
  // Per-repo implementer prompt override. NULL = inherit the global default.
  implement_prompt: string | null;
  // Per-repo refiner/implementer model override. NULL = inherit the review model override, else the global default.
  implement_model: string | null;
  // Per-repo fallback models (#185), a JSON array of "provider/model" specs
  // (read it with parseModelList from @fouine/shared/model-list). NULL =
  // inherit the global list; a set list replaces it, it is never merged.
  fallback_models: string | null;
  created_at: number;
}

export interface ReviewRow {
  id: number;
  repo_full_name: string;
  pr_number: number;
  title: string | null;
  session_id: string | null;
  status: string;
  error: string | null;
  trigger: string | null;
  // 0 for a first run, 1 for the single automatic retry after a failure.
  attempt: number;
  cost: number | null;
  tokens: number | null;
  model: string | null;
  // Set only when a fallback model finished the run (#185): a rate limit or
  // quota made it switch away from `model`. "provider/model". Null otherwise.
  finished_model: string | null;
  check_run_id: number | null;
  patch_id: string | null;
  // The PR this run opened or updated: the implementer's PR for its issue, the
  // improver's REVIEW.md proposal. Null for reviews and refines, for an
  // implementer run that changed nothing, and for rows written before the
  // column existed — so counts built on it only cover runs since then.
  output_number: number | null;
  output_url: string | null;
  created_at: number;
  completed_at: number | null;
}

// The four agents that share the reviews table, told apart by `trigger`.
// Every PR-review trigger (opened/synchronize/reopened/ready_for_review/
// command/retry, and the null of pre-column rows) is the reviewer. Mirror of
// AGENT_SQL in apps/server/src/db.ts; see agentOf in ./agent.ts.
export type AgentKind = "review" | "refine" | "implement" | "improve";

// A run row tagged with its agent — what the inbox lists hand back.
export interface AgentRunRow extends ReviewRow {
  agent: AgentKind;
}

// Inbox "needs you": the newest run of its (repo, PR/issue, agent) that did
// not succeed. `failed` = it failed and nothing ran after it; `stuck` = still
// pending/running past the review timeout (the reconciler will fail it soon).
// Retry by agent: review -> POST /reviews/:id/retry (now agent-aware, so that
// route works for every agent), or the per-agent routes on /repos/:o/:n.
export interface NeedsYouRow extends AgentRunRow {
  reason: "failed" | "stuck";
}

// Inbox "what agents produced": a completed refine/implement/improve run, or a
// completed review that posted at least one blocking finding.
export interface ProducedRow extends AgentRunRow {
  // Inline blocking findings this run posted (0 for the non-review agents).
  blocking: number;
  // Improver runs: the proposal PR body it wrote. Null otherwise, and null on
  // improver runs from before proposals were recorded.
  summary: string | null;
}

// One-line health over a window (the inbox uses 24h). Skipped rows excluded.
export interface HealthSummary {
  runs: number;
  completed: number;
  failed: number;
  in_flight: number;
  // completed / (completed + failed); null when neither happened.
  success_rate: number | null;
  cost: number;
  // Seconds, over completed runs; null when none completed.
  p95_duration: number | null;
}

export interface InboxResponse {
  // pending/running and not yet past the stuck threshold, newest first.
  active: AgentRunRow[];
  needsYou: NeedsYouRow[];
  produced: ProducedRow[];
  health: HealthSummary;
}

// Per-repo health for the repos list: every registered repo, run or not.
// "Last run" ignores skipped rows; the 7d counts exclude skipped too.
export interface RepoHealthRow {
  repo_full_name: string;
  last_run_at: number | null;
  last_status: string | null;
  runs_7d: number;
  failed_7d: number;
  cost_7d: number;
}

// The closed loop, stage by stage, over a window (by run created_at). The
// stages are counted independently: nothing links an issue back to the
// finding it came from, so this is not a per-item funnel.
export interface LoopStats {
  // Inline findings posted (all severities), and the blocking subset.
  findings: number;
  blocking: number;
  // Distinct issues with a completed refiner run.
  refined: number;
  // Distinct issues the implementer was started on (labelled ready or
  // `/fouine implement`), any outcome.
  implement_started: number;
  // Distinct implementer PRs opened/updated, and how many of those merged
  // (per pr_outcomes, written by the pull_request closed webhook). Only runs
  // and merges recorded since those existed count.
  prs_opened: number;
  prs_merged: number;
  // Distinct improver REVIEW.md proposal PRs, and how many merged. Same caveat.
  proposals: number;
  proposals_merged: number;
}

// A completed improver run with what it proposed.
export interface ProposalRow extends ReviewRow {
  // The proposal PR body (the improver's summary of what changed and why).
  // Null when the run proposed nothing or predates proposal recording.
  summary: string | null;
}

export interface FindingRow {
  id: number;
  review_id: number;
  repo_full_name: string;
  pr_number: number;
  kind: string; // 'inline' | 'summary' | 'comment'
  severity: string | null; // 'blocking' | 'nit' | 'question' (inline only)
  event: string | null; // COMMENT | APPROVE | REQUEST_CHANGES (summary only)
  path: string | null;
  line: number | null;
  body: string;
  github_review_id: number | null;
  github_comment_id: number | null;
  created_at: number;
}

// Aggregate rows for the dashboard stats. SUM ignores null cost/tokens
// (failures, pre-column rows); COALESCE keeps them 0 not null. avg_duration is
// null for a project with no completed reviews yet.
export interface ProjectStatsRow {
  repo_full_name: string;
  reviews: number;
  cost: number;
  tokens: number;
  avg_duration: number | null;
}

export interface ModelStatsRow {
  model: string;
  reviews: number;
  cost: number;
  tokens: number;
}

export interface DailyStatsRow {
  day: string; // "YYYY-MM-DD" (UTC)
  reviews: number;
  cost: number;
  tokens: number;
}

export interface TriggerStatsRow {
  trigger: string;
  count: number;
}

// One row per trigger for the dashboard's Agents surface. Refiner, implementer
// and improver runs are ordinary `reviews` rows, so this is a trigger-grouped
// view, not a table of its own. Unlike the other aggregates it keeps `skipped`
// in `count` and breaks every status out — each agent's full run history is the
// point. avg_duration is null until the trigger has a completed run.
export interface AgentStatsRow {
  trigger: string;
  count: number;
  completed: number;
  failed: number;
  running: number;
  pending: number;
  skipped: number;
  cost: number;
  tokens: number;
  avg_duration: number | null;
  last_run_at: number;
}

// Findings grouped by severity for the dashboard. Only inline findings carry a
// severity, so summary/comment rows are excluded by the WHERE clause.
export interface SeverityStatsRow {
  severity: string;
  count: number;
}

export interface TopCostRow {
  id: number;
  repo_full_name: string;
  pr_number: number;
  // #171: enough to label the row without a second fetch.
  title: string | null;
  trigger: string | null;
  created_at: number;
  cost: number;
  tokens: number | null;
  model: string | null;
}

// Daily outcome mix. in_flight = pending + running, which have no outcome yet
// and are therefore excluded from the success rate's denominator.
export interface ReliabilityRow {
  day: string;
  completed: number;
  failed: number;
  in_flight: number;
}

export interface FindingsDailyRow {
  day: string;
  severity: string;
  count: number;
}

export interface TopFileRow {
  path: string;
  count: number;
}

// Skill row without the (potentially large) files blob — what /api/skills
// returns. The server's full SkillRow adds `files` on top of this.
export interface SkillMetaRow {
  name: string;
  source_url: string;
  owner: string;
  repo: string;
  path: string;
  ref: string;
  description: string | null;
  enabled: number;
  created_at: number;
}
