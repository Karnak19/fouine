import { Database } from "bun:sqlite";
import { config } from "~/config";
import type {
  AgentRunRow,
  AgentStatsRow,
  DailyStatsRow,
  FindingRow,
  FindingsDailyRow,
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
  SkillMetaRow,
  TopCostRow,
  TopFileRow,
  TriggerStatsRow,
} from "@fouine/shared";

// The row shapes the dashboard also sees live in @fouine/shared — re-exported
// here so `~/db` stays the server's single import point for them.
export type {
  AgentRunRow,
  AgentStatsRow,
  DailyStatsRow,
  FindingRow,
  FindingsDailyRow,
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
  SkillMetaRow,
  TopCostRow,
  TopFileRow,
  TriggerStatsRow,
} from "@fouine/shared";

export const db = new Database(config.dbPath, { create: true });
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
  CREATE TABLE IF NOT EXISTS repos (
    full_name       TEXT PRIMARY KEY,
    installation_id INTEGER NOT NULL,
    prompt          TEXT,
    model           TEXT,
    created_at      INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    repo_full_name  TEXT NOT NULL REFERENCES repos(full_name),
    pr_number       INTEGER NOT NULL,
    session_id      TEXT,
    status          TEXT NOT NULL DEFAULT 'pending',
    created_at      INTEGER NOT NULL DEFAULT (unixepoch()),
    completed_at    INTEGER
  );

  CREATE INDEX IF NOT EXISTS idx_reviews_repo_pr
    ON reviews(repo_full_name, pr_number);

  -- The loopback proxy resolves a review from the opencode session id it was
  -- handed (see /internal/sessions/:sid/*). Every tool call is a lookup by
  -- session_id, so it gets its own index rather than a table scan.
  CREATE INDEX IF NOT EXISTS idx_reviews_session
    ON reviews(session_id);

  -- One row per posted finding, written back by the opencode post_* tools right
  -- after they hit GitHub (see the /internal/sessions/:sid/* proxy). This is the
  -- structured record of what fouine actually flagged — the transcript has the
  -- reasoning, this has the verdict — so the dashboard can render the review and
  -- trend findings (volume, severity mix) the way it already trends cost/tokens.
  --   kind: 'inline' (pinned finding) | 'summary' (post_review body) | 'comment' (post_comment)
  --         | 'proposal' (improver's REVIEW.md proposal PR body; path/line null)
  --   severity: the finding's tag — 'blocking' | 'nit' | 'question' — inline only, else null
  --   event: COMMENT | APPROVE | REQUEST_CHANGES — summary rows only, else null
  CREATE TABLE IF NOT EXISTS findings (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    review_id         INTEGER NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
    repo_full_name    TEXT NOT NULL,
    pr_number         INTEGER NOT NULL,
    kind              TEXT NOT NULL,
    severity          TEXT,
    event             TEXT,
    path              TEXT,
    line              INTEGER,
    body              TEXT NOT NULL,
    github_review_id  INTEGER,
    github_comment_id INTEGER,
    created_at        INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE INDEX IF NOT EXISTS idx_findings_review ON findings(review_id);

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- Global reviewer skills installed via the dashboard (from skills.sh / GitHub).
  -- One row per skill; opencode auto-discovers enabled ones from the runtime
  -- config dir after reconcileSkills() materialises them (src/skills). The DB is
  -- the source of truth — disk is rebuilt from these rows on boot and on toggle.
  -- Per-repo skills are intentionally NOT here: a repo ships its own under
  -- .claude/skills and opencode picks them up from the worktree for free.
  --   ref:   pinned commit SHA the files were fetched at (reproducibility)
  --   files: JSON [{ path, contentBase64 }] relative to the skill dir (SKILL.md + any bundled files)
  CREATE TABLE IF NOT EXISTS skills (
    name        TEXT PRIMARY KEY,
    source_url  TEXT NOT NULL,
    owner       TEXT NOT NULL,
    repo        TEXT NOT NULL,
    path        TEXT NOT NULL,
    ref         TEXT NOT NULL,
    description TEXT,
    files       TEXT NOT NULL,
    enabled     INTEGER NOT NULL DEFAULT 0,
    created_at  INTEGER NOT NULL DEFAULT (unixepoch())
  );
`);

// ponytail: no migration framework — additive columns via ALTER, ignored once present.
const addColumn = (table: "reviews" | "repos", def: string) => {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${def}`);
  } catch {
    // column already exists
  }
};
// trigger ∈ {opened, synchronize, reopened, command, retry} — why this review ran.
// Populated at insert in runReviewForPR; null for rows from before the column existed.
// cost/tokens are summed from the opencode session's assistant messages at completion
// (null until the run finishes, or forever for pre-column rows / failures).
// model is the resolved model spec (repo override or default) captured at
// completion, so cost/tokens can be broken down by model. Null for failures,
// aborts, and rows from before the column existed.
// check_run_id is the GitHub check run this review opened, recorded right after
// it's created so the boot orphan reaper can close that exact run instead of
// guessing from the PR's current head. Null for improver runs, for rows that
// died before the check was created, and for pre-column rows.
// patch_id is `git patch-id --stable` over base...head — the identity of the
// diff this review looked at, so a later rebase-only push can recognise it has
// nothing new to review. Written on the SUCCESS path only: a failed, aborted or
// watchdog-killed run must never set a baseline, or a rebase after a failure
// would match it and the diff would sit permanently unreviewed while looking
// clean. Also written on a `skipped` row, so the skip itself is auditable.
// Null for failures, for improver runs, and for pre-column rows.
// attempt is 0 for a first run and 1 for the single automatic retry the runner
// fires after a failure (see src/review/runner.ts) — the retry guard, so a
// failing retry never retries again. Pre-column rows default to 0.
// finished_model is set only when a fallback model finished the run (#185):
// a rate limit or quota made the model-fallback plugin switch away from `model`,
// and this is the model the session's last assistant message came from
// ("provider/model"). Null for runs that stayed on their model, for failures,
// and for rows from before the column existed. `model` keeps the configured
// model, so the stats by model are unchanged.
for (const def of [
  "title TEXT",
  "error TEXT",
  "trigger TEXT",
  "cost REAL",
  "tokens INTEGER",
  "model TEXT",
  "check_run_id INTEGER",
  "patch_id TEXT",
  "attempt INTEGER NOT NULL DEFAULT 0",
  "finished_model TEXT",
  "output_number INTEGER",
  "output_url TEXT",
])
  addColumn("reviews", def);
// output_number / output_url: the PR an implementer or improver run opened or
// updated (implementer: its issue's PR; improver: the REVIEW.md proposal).
// Null for every other agent, for an implementer run that changed nothing, and
// for rows from before the columns existed. Whether that PR merged lives in
// pr_outcomes below, joined on (repo, output_number) — hence the index.
db.exec(
  "CREATE INDEX IF NOT EXISTS idx_reviews_output ON reviews(repo_full_name, output_number)",
);
// repos.enabled is opt-in: a repo the GitHub App can see is auto-inserted
// disabled (repos.upsert forces enabled=0 on first sight), and reviews only run
// once it's enabled in the dashboard. Existing rows keep whatever they were set
// to — ON CONFLICT never touches enabled.
// repos.deny_test_commands is the per-repo override for the deny-test-commands
// toggle: NULL = inherit the global setting, 1 = deny, 0 = explicitly allow.
// Like enabled, repos.upsert never touches it — re-sighting a repo must not
// clobber the override.
// repos.auto_merge / repos.merge_method are the merger's per-repo overrides,
// same NULL-means-inherit shape as deny_test_commands. repos.upsert never
// touches either — re-sighting a repo must not clobber a dashboard override.
// repos.refine_enabled / repos.refine_prompt are the issue refiner's per-repo
// overrides, same NULL-means-inherit shape again. refine_enabled only gates the
// automatic trigger (issue opened) — `/fouine refine` works on any enabled repo.
// repos.implement_enabled / repos.implement_label / repos.implement_prompt are
// the issue implementer's per-repo overrides, same NULL-means-inherit shape.
// implement_enabled only gates the automatic trigger (issue labeled with
// implement_label) — `/fouine implement` works on any enabled repo.
// repos.refine_model / repos.implement_model are per-repo model overrides for
// the refiner/implementer. NULL falls back to repos.model (the review
// override), then the global agent default, then the global review default —
// see resolveRefineModel/resolveImplementModel.
// repos.auto_ready is the per-repo opt-in for the refiner labeling an issue
// ready itself (via mark_issue_ready), same NULL-means-inherit shape. It only
// lets the refiner ADD the label; a human adding it always works, and
// implement_enabled still gates the implementer — auto_ready alone just labels.
// repos.fallback_models is the per-repo fallback chain (#185), a JSON array of
// model specs. NULL = inherit the global `fallback_models` setting; a set list
// replaces the global one (see resolveFallbackModels).
for (const def of [
  "enabled INTEGER NOT NULL DEFAULT 0",
  "deny_test_commands INTEGER",
  "auto_merge INTEGER",
  "merge_method TEXT",
  "refine_enabled INTEGER",
  "refine_prompt TEXT",
  "implement_enabled INTEGER",
  "implement_label TEXT",
  "implement_prompt TEXT",
  "refine_model TEXT",
  "implement_model TEXT",
  "auto_ready INTEGER",
  "fallback_models TEXT",
])
  addColumn("repos", def);

// merge_arms: one row per PR currently armed for auto-merge (#117) — armed
// automatically by the pull_request handler for every non-draft PR on an
// opted-in repo. Unique on (repo, pr) so a new push just replaces the row
// (new head sha) via `mergeArms.arm`'s upsert.
// Idempotency against a retried evaluation rests on the `pull.merged`
// early-return in evaluate.ts, not on editing a tracked comment id.
db.exec(`
  CREATE TABLE IF NOT EXISTS merge_arms (
    repo_full_name    TEXT NOT NULL,
    pr_number         INTEGER NOT NULL,
    head_sha          TEXT NOT NULL,
    armed_by          TEXT NOT NULL,
    armed_at          INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE(repo_full_name, pr_number)
  );
`);

// pr_outcomes: how a PR ended, from the pull_request `closed` webhook — one row
// per (repo, PR), merged 0/1 plus when. Its own table, not merge_arms (that row
// is deleted on close) and not reviews (a PR has many runs, and an implementer
// PR's outcome belongs to the PR). A `reopened` PR drops its row, so a row
// always means "closed right now". Only PRs closed after this table existed
// are known: there is no backfill.
db.exec(`
  CREATE TABLE IF NOT EXISTS pr_outcomes (
    repo_full_name TEXT NOT NULL,
    pr_number      INTEGER NOT NULL,
    merged         INTEGER NOT NULL,
    closed_at      INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE(repo_full_name, pr_number)
  );
`);

// nit_dismissals: one row per `/fouine skip nits` that fouine accepted — the
// PR author waved off the non-blocking findings of fouine's latest review on
// `head_sha`, and fouine posted an APPROVE pinned to that commit. The record the
// improver's "nits nobody wanted" signal rests on; the approval body on GitHub
// is the other half. `review_id` is the reviews row that posted the skipped
// review (SET NULL so pruning reviews never trips the foreign key).
db.exec(`
  CREATE TABLE IF NOT EXISTS nit_dismissals (
    id                        INTEGER PRIMARY KEY AUTOINCREMENT,
    repo_full_name            TEXT NOT NULL,
    pr_number                 INTEGER NOT NULL,
    review_id                 INTEGER REFERENCES reviews(id) ON DELETE SET NULL,
    github_review_id          INTEGER NOT NULL,
    approval_github_review_id INTEGER NOT NULL,
    head_sha                  TEXT NOT NULL,
    dismissed_by              TEXT NOT NULL,
    created_at                INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE INDEX IF NOT EXISTS idx_nit_dismissals_repo_pr
    ON nit_dismissals(repo_full_name, pr_number);
`);

export interface SettingRow {
  key: string;
  value: string;
}

// The full skill row, files blob included — server-only: nothing over the wire
// carries it. SkillMetaRow (shared) is what /api/skills returns.
export interface SkillRow extends SkillMetaRow {
  files: string; // JSON [{ path, contentBase64 }]
}

export interface LatencyRow {
  avg: number | null;
  count: number;
}

// One completed review's duration; percentiles are computed from these in JS.
export interface LatencySampleRow {
  day: string;
  seconds: number;
}

// Dashboard filter params, shared by every stats statement. Null = no filter;
// the guards are baked into the SQL so the statements stay prepared and static.
// A type alias, not an interface: bun:sqlite's binding constraint needs an
// implicit index signature, which interfaces don't have.
export type StatsFilter = {
  $from: number | null;
  // Exclusive upper bound, so an inclusive "to 2026-08-14" is passed as the
  // epoch of 2026-08-15T00:00:00Z — see toEpoch in src/server/api.ts.
  $to: number | null;
  $repo: string | null;
  $model: string | null;
};

export const repos = {
  get: db.prepare<RepoRow, { $full_name: string }>(
    "SELECT * FROM repos WHERE full_name = $full_name",
  ),
  upsert: db.prepare<
    null,
    { $full_name: string; $installation_id: number; $prompt: string | null; $model: string | null }
  >(
    `INSERT INTO repos (full_name, installation_id, prompt, model, enabled)
     VALUES ($full_name, $installation_id, $prompt, $model, 0)
     ON CONFLICT(full_name) DO UPDATE SET
       installation_id = excluded.installation_id`,
  ),
  update: db.prepare<
    null,
    {
      $full_name: string;
      $prompt: string | null;
      $model: string | null;
      $enabled: number;
      $deny_test_commands: number | null;
      $auto_merge: number | null;
      $merge_method: string | null;
      $refine_enabled: number | null;
      $refine_prompt: string | null;
      $implement_enabled: number | null;
      $implement_label: string | null;
      $implement_prompt: string | null;
      $refine_model: string | null;
      $implement_model: string | null;
      $auto_ready: number | null;
    }
  >(
    `UPDATE repos SET prompt = $prompt, model = $model, enabled = $enabled,
       deny_test_commands = $deny_test_commands, auto_merge = $auto_merge,
       merge_method = $merge_method, refine_enabled = $refine_enabled,
       refine_prompt = $refine_prompt, implement_enabled = $implement_enabled,
       implement_label = $implement_label, implement_prompt = $implement_prompt,
       refine_model = $refine_model, implement_model = $implement_model,
       auto_ready = $auto_ready
     WHERE full_name = $full_name`,
  ),
  // Its own statement rather than another column on `update`: the fallback
  // chain is edited as a list (#185), and keeping it out of `update` leaves
  // every existing caller of that statement untouched.
  setFallbackModels: db.prepare<null, { $full_name: string; $fallback_models: string | null }>(
    "UPDATE repos SET fallback_models = $fallback_models WHERE full_name = $full_name",
  ),
  remove: db.prepare<null, { $full_name: string }>(
    "DELETE FROM repos WHERE full_name = $full_name",
  ),
  list: db.prepare<RepoRow, []>("SELECT * FROM repos ORDER BY created_at DESC"),
};

// The review runs behind GET /public/stats: completed PR reviews, without the
// agents that share this table. The improver is stored with pr_number = 0 and
// trigger 'improve'; the refiner and implementer carry the *issue* number with
// trigger 'refine'/'implement'. Same exclusion as reviewedPRsSince. Legacy rows
// with a null trigger predate the agents, so they are reviews and stay in.
// One fragment so every public number describes the same population. Column
// names are qualified because the findings queries join on reviews.
const PUBLIC_REVIEW_RUN = `reviews.status = 'completed'
  AND reviews.pr_number > 0
  AND (reviews.trigger IS NULL OR reviews.trigger NOT IN ('improve', 'refine', 'implement'))`;

// Which agent a row belongs to — the SQL twin of agentOf in
// @fouine/shared/agent. `alias` qualifies the column for self-joins.
const agentSql = (alias = "reviews") =>
  `CASE WHEN ${alias}.trigger IN ('improve', 'refine', 'implement') THEN ${alias}.trigger ELSE 'review' END`;

// Window + repo guards for the inbox/loop statements. A type alias for the same
// reason as StatsFilter (bun:sqlite's binding constraint).
export type WindowFilter = { $from: number | null; $to: number | null; $repo: string | null };

export const reviews = {
  insert: db.prepare<
    ReviewRow,
    {
      $repo: string;
      $pr: number;
      $title: string;
      $session: string | null;
      $status: string;
      $trigger: string | null;
      $attempt: number;
    }
  >(
    `INSERT INTO reviews (repo_full_name, pr_number, title, session_id, status, trigger, attempt)
     VALUES ($repo, $pr, $title, $session, $status, $trigger, $attempt)
     RETURNING *`,
  ),
  updateStatus: db.prepare<null, { $status: string; $done: number; $id: number }>(
    `UPDATE reviews SET status = $status,
       completed_at = CASE WHEN $done THEN unixepoch() ELSE completed_at END
     WHERE id = $id`,
  ),
  // Atomic success-path write: status + completed_at + cost + tokens + patch_id
  // in one statement, so a crash mid-completion can't leave a "completed" row
  // with null cost/tokens — nor a baseline patch_id without the success that
  // earns it.
  complete: db.prepare<
    null,
    { $id: number; $cost: number; $tokens: number; $model: string | null; $patch: string | null }
  >(
    `UPDATE reviews SET status = 'completed', completed_at = unixepoch(),
       cost = $cost, tokens = $tokens, model = $model, patch_id = $patch WHERE id = $id`,
  ),
  // The fallback model that finished the run, if any (#185). Written by
  // db.complete in the same transaction as `complete` above.
  setFinishedModel: db.prepare<null, { $id: number; $finished: string | null }>(
    "UPDATE reviews SET finished_model = $finished WHERE id = $id",
  ),
  // A push whose diff is byte-identical to an already-reviewed one. Terminal,
  // and carries the patch_id so the skip is auditable against the row it matched.
  skip: db.prepare<null, { $id: number; $patch: string | null }>(
    `UPDATE reviews SET status = 'skipped', completed_at = unixepoch(), patch_id = $patch
     WHERE id = $id`,
  ),
  fail: db.prepare<null, { $id: number; $error: string }>(
    `UPDATE reviews SET status = 'failed', completed_at = unixepoch(), error = $error
     WHERE id = $id`,
  ),
  setSession: db.prepare<null, { $session: string | null; $id: number }>(
    "UPDATE reviews SET session_id = $session WHERE id = $id",
  ),
  // Recorded as soon as the check run exists, so a crash mid-review leaves the
  // reaper an exact check to close.
  setCheckRun: db.prepare<null, { $check: number | null; $id: number }>(
    "UPDATE reviews SET check_run_id = $check WHERE id = $id",
  ),
  // List view, not an aggregate: `skipped` rows DO appear here, deliberately.
  // The timeline is the history of what happened to a PR, and "we looked and
  // there was nothing new" is part of that history. $status filters to one
  // status on demand, `skipped` included; $trigger does the same for the run's
  // cause (opened/refine/implement/…), so the Agent views can scope to one.
  // $agent scopes to one agent across all its triggers (review = every PR
  // trigger), $pr to one PR/issue number, and $before is a keyset cursor
  // (id < $before) for paging past $limit.
  recent: db.prepare<
    ReviewRow,
    StatsFilter & {
      $status: string | null;
      $trigger: string | null;
      $agent: string | null;
      $pr: number | null;
      $before: number | null;
      $limit: number;
    }
  >(
    `SELECT * FROM reviews
     WHERE ($from IS NULL OR created_at >= $from)
     AND ($to IS NULL OR created_at < $to)
       AND ($repo IS NULL OR repo_full_name = $repo)
       AND ($model IS NULL OR model = $model)
       AND ($status IS NULL OR status = $status)
       AND ($trigger IS NULL OR trigger = $trigger)
       AND ($agent IS NULL OR ${agentSql()} = $agent)
       AND ($pr IS NULL OR pr_number = $pr)
       AND ($before IS NULL OR id < $before)
     ORDER BY id DESC LIMIT $limit`,
  ),
  // The PR an implementer/improver run opened or updated. See the column note.
  setOutput: db.prepare<null, { $id: number; $number: number; $url: string }>(
    "UPDATE reviews SET output_number = $number, output_url = $url WHERE id = $id",
  ),

  // ── Inbox ───────────────────────────────────────────────────────────────
  // In flight and not yet past $stuck (older ones are listed as needsYou).
  active: db.prepare<AgentRunRow, { $repo: string | null; $stuck: number }>(
    `SELECT *, ${agentSql()} AS agent FROM reviews
     WHERE status IN ('pending', 'running') AND created_at >= $stuck
       AND ($repo IS NULL OR repo_full_name = $repo)
     ORDER BY id DESC LIMIT 50`,
  ),
  // The newest run of each (repo, PR/issue, agent) when it didn't succeed:
  // failed, or still in flight past $stuck. Any later run of the same key —
  // success, skip, another failure, or one in flight — supersedes it, so a
  // retried-and-fixed failure drops out and only the latest failure shows.
  // The improver's rows all carry pr_number 0, so it keys per repo.
  needsYou: db.prepare<NeedsYouRow, { $repo: string | null; $since: number; $stuck: number }>(
    `SELECT r.*, ${agentSql("r")} AS agent,
            CASE WHEN r.status = 'failed' THEN 'failed' ELSE 'stuck' END AS reason
     FROM reviews r
     WHERE r.created_at >= $since
       AND (r.status = 'failed' OR (r.status IN ('pending', 'running') AND r.created_at < $stuck))
       AND ($repo IS NULL OR r.repo_full_name = $repo)
       AND NOT EXISTS (
         SELECT 1 FROM reviews n
         WHERE n.repo_full_name = r.repo_full_name AND n.pr_number = r.pr_number
           AND ${agentSql("n")} = ${agentSql("r")} AND n.id > r.id)
     ORDER BY r.id DESC LIMIT 50`,
  ),
  // What the agents produced: completed refine/implement/improve runs, plus
  // completed reviews that posted a blocking finding. Newest finish first.
  produced: db.prepare<ProducedRow, { $repo: string | null; $since: number; $limit: number }>(
    `SELECT r.*, ${agentSql("r")} AS agent,
            (SELECT COUNT(*) FROM findings f
             WHERE f.review_id = r.id AND f.kind = 'inline' AND f.severity = 'blocking') AS blocking,
            (SELECT f.body FROM findings f
             WHERE f.review_id = r.id AND f.kind = 'proposal' ORDER BY f.id DESC LIMIT 1) AS summary
     FROM reviews r
     WHERE r.status = 'completed' AND r.created_at >= $since
       AND ($repo IS NULL OR r.repo_full_name = $repo)
       AND (r.trigger IN ('refine', 'implement', 'improve')
            OR EXISTS (SELECT 1 FROM findings f
                       WHERE f.review_id = r.id AND f.kind = 'inline' AND f.severity = 'blocking'))
     ORDER BY COALESCE(r.completed_at, r.created_at) DESC, r.id DESC
     LIMIT $limit`,
  ),
  // Counts behind the one-line health. Skips are bookkeeping, not runs.
  health: db.prepare<
    { runs: number; completed: number; failed: number; in_flight: number; cost: number },
    WindowFilter
  >(
    `SELECT COUNT(*) AS runs,
            COUNT(*) FILTER (WHERE status = 'completed') AS completed,
            COUNT(*) FILTER (WHERE status = 'failed') AS failed,
            COUNT(*) FILTER (WHERE status IN ('pending', 'running')) AS in_flight,
            COALESCE(SUM(cost), 0) AS cost
     FROM reviews
     WHERE status <> 'skipped'
       AND ($from IS NULL OR created_at >= $from)
       AND ($to IS NULL OR created_at < $to)
       AND ($repo IS NULL OR repo_full_name = $repo)`,
  ),
  // Per-repo health for the repos list: every registered repo, its last
  // non-skipped run, and 7-day counts from $since. Correlated subqueries ride
  // idx_reviews_repo_pr; fine at a handful of repos.
  repoHealth: db.prepare<RepoHealthRow, { $since: number }>(
    `SELECT repos.full_name AS repo_full_name,
            last.created_at AS last_run_at, last.status AS last_status,
            (SELECT COUNT(*) FROM reviews r WHERE r.repo_full_name = repos.full_name
               AND r.status <> 'skipped' AND r.created_at >= $since) AS runs_7d,
            (SELECT COUNT(*) FROM reviews r WHERE r.repo_full_name = repos.full_name
               AND r.status = 'failed' AND r.created_at >= $since) AS failed_7d,
            (SELECT COALESCE(SUM(r.cost), 0) FROM reviews r WHERE r.repo_full_name = repos.full_name
               AND r.status <> 'skipped' AND r.created_at >= $since) AS cost_7d
     FROM repos
     LEFT JOIN reviews last ON last.id = (
       SELECT MAX(id) FROM reviews WHERE repo_full_name = repos.full_name AND status <> 'skipped')
     ORDER BY last.id IS NULL, last.id DESC, repos.full_name`,
  ),
  // The closed loop's stages over a window. Each stage counts on its own —
  // see LoopStats in @fouine/shared for why this is not a linked funnel.
  // Findings are scoped by their review's date, like bySeverity.
  loop: db.prepare<LoopStats, WindowFilter>(
    `WITH w AS (
       SELECT * FROM reviews
       WHERE ($from IS NULL OR created_at >= $from)
         AND ($to IS NULL OR created_at < $to)
         AND ($repo IS NULL OR repo_full_name = $repo))
     SELECT
       (SELECT COUNT(*) FROM findings f JOIN w ON f.review_id = w.id
        WHERE f.kind = 'inline' AND f.severity IS NOT NULL) AS findings,
       (SELECT COUNT(*) FROM findings f JOIN w ON f.review_id = w.id
        WHERE f.kind = 'inline' AND f.severity = 'blocking') AS blocking,
       (SELECT COUNT(*) FROM (SELECT DISTINCT repo_full_name, pr_number FROM w
        WHERE trigger = 'refine' AND status = 'completed')) AS refined,
       (SELECT COUNT(*) FROM (SELECT DISTINCT repo_full_name, pr_number FROM w
        WHERE trigger = 'implement' AND status <> 'skipped')) AS implement_started,
       (SELECT COUNT(*) FROM (SELECT DISTINCT repo_full_name, output_number FROM w
        WHERE trigger = 'implement' AND output_number IS NOT NULL)) AS prs_opened,
       (SELECT COUNT(*) FROM (SELECT DISTINCT w.repo_full_name, w.output_number FROM w
        JOIN pr_outcomes o ON o.repo_full_name = w.repo_full_name AND o.pr_number = w.output_number
        WHERE w.trigger = 'implement' AND o.merged = 1)) AS prs_merged,
       (SELECT COUNT(*) FROM (SELECT DISTINCT repo_full_name, output_number FROM w
        WHERE trigger = 'improve' AND output_number IS NOT NULL)) AS proposals,
       (SELECT COUNT(*) FROM (SELECT DISTINCT w.repo_full_name, w.output_number FROM w
        JOIN pr_outcomes o ON o.repo_full_name = w.repo_full_name AND o.pr_number = w.output_number
        WHERE w.trigger = 'improve' AND o.merged = 1)) AS proposals_merged`,
  ),
  // Completed improver runs with the proposal they wrote (newest first).
  proposals: db.prepare<ProposalRow, WindowFilter & { $limit: number }>(
    `SELECT r.*,
            (SELECT f.body FROM findings f
             WHERE f.review_id = r.id AND f.kind = 'proposal' ORDER BY f.id DESC LIMIT 1) AS summary
     FROM reviews r
     WHERE r.trigger = 'improve' AND r.status = 'completed'
       AND ($from IS NULL OR r.created_at >= $from)
       AND ($to IS NULL OR r.created_at < $to)
       AND ($repo IS NULL OR r.repo_full_name = $repo)
     ORDER BY r.id DESC LIMIT $limit`,
  ),
  byRepo: db.prepare<ReviewRow, { $repo: string; $limit: number }>(
    "SELECT * FROM reviews WHERE repo_full_name = $repo ORDER BY id DESC LIMIT $limit",
  ),
  byRepoPR: db.prepare<ReviewRow, { $repo: string; $pr: number; $limit: number }>(
    "SELECT * FROM reviews WHERE repo_full_name = $repo AND pr_number = $pr ORDER BY id DESC LIMIT $limit",
  ),
  // How many refine rows this issue has ever had — the webhook's follow-up path
  // uses this as the round counter and the cap (see refineFollowUpDecision in
  // server/webhook.ts). Counts every status, including the cap's own fake
  // 'failed' marker row, deliberately: that's what makes the >= 4 rule stop
  // re-announcing the cap on every later human comment.
  countRefinesForIssue: db.prepare<{ count: number }, { $repo: string; $pr: number }>(
    `SELECT COUNT(*) AS count FROM reviews WHERE repo_full_name = $repo AND pr_number = $pr AND trigger = 'refine'`,
  ),
  byId: db.prepare<ReviewRow, { $id: number }>("SELECT * FROM reviews WHERE id = $id"),
  // The loopback proxy's entry point: the opencode session id is the only
  // credential the review's tools carry, and it must resolve back to exactly one
  // review row (repo/PR/kind are all derived from it server-side). Newest first
  // in case a retry ever reuses a session id.
  bySession: db.prepare<ReviewRow, { $session: string }>(
    "SELECT * FROM reviews WHERE session_id = $session ORDER BY id DESC LIMIT 1",
  ),
  // Rows still claiming to be in flight. At boot these are necessarily orphans:
  // the live-review map is in-memory, so nothing can still be running them.
  // `skipped` is terminal and is excluded by this list — a skip must never look
  // in-flight to the boot reaper, which would close a check that's already closed.
  unfinished: db.prepare<ReviewRow, []>(
    "SELECT * FROM reviews WHERE status IN ('pending', 'running') ORDER BY id",
  ),
  // In-flight rows older than a cutoff — no legitimate fiber can still own them
  // once the cutoff passes the watchdog's absolute ceiling, so the periodic
  // reconciler may fail them and close their checks outright.
  unfinishedBefore: db.prepare<ReviewRow, { $cutoff: number }>(
    "SELECT * FROM reviews WHERE status IN ('pending', 'running') AND created_at < $cutoff ORDER BY id",
  ),
  // Terminal rows that opened a check run, recent first. The reconciler verifies
  // each one's GitHub-side state and closes the ones still open — the backstop
  // for a finishCheck that hung or failed after the row already settled.
  terminalWithCheckSince: db.prepare<ReviewRow, { $since: number; $limit: number }>(
    `SELECT * FROM reviews WHERE check_run_id IS NOT NULL
       AND status IN ('completed', 'failed', 'skipped')
       AND created_at > $since ORDER BY id DESC LIMIT $limit`,
  ),

  // ── Aggregates ──────────────────────────────────────────────────────────
  // `skipped` rows are bookkeeping, not outcomes — every aggregate that counts,
  // sums, averages or groups reviews excludes them explicitly. Explicitly even
  // where a stricter filter already excludes them: an accidental exclusion is a
  // future bug waiting for someone to relax the filter.

  // Excludes skips: COUNT(*) would otherwise inflate the review count for a repo
  // that gets rebased a lot.
  byProject: db.prepare<ProjectStatsRow, StatsFilter>(
    `SELECT repo_full_name,
            COUNT(*) AS reviews,
            COALESCE(SUM(cost), 0) AS cost,
            COALESCE(SUM(tokens), 0) AS tokens,
            AVG(CASE WHEN status = 'completed' AND completed_at IS NOT NULL
                     THEN completed_at - created_at END) AS avg_duration
     FROM reviews
     WHERE status <> 'skipped'
       AND ($from IS NULL OR created_at >= $from)
       AND ($to IS NULL OR created_at < $to)
       AND ($repo IS NULL OR repo_full_name = $repo)
       AND ($model IS NULL OR model = $model)
     GROUP BY repo_full_name
     ORDER BY cost DESC`,
  ),
  // A skip has no model and no cost, so it must not appear as a model row.
  byModel: db.prepare<ModelStatsRow, StatsFilter>(
    `SELECT model,
            COUNT(*) AS reviews,
            COALESCE(SUM(cost), 0) AS cost,
            COALESCE(SUM(tokens), 0) AS tokens
     FROM reviews
     WHERE model IS NOT NULL AND status <> 'skipped'
       AND ($from IS NULL OR created_at >= $from)
       AND ($to IS NULL OR created_at < $to)
       AND ($repo IS NULL OR repo_full_name = $repo)
       AND ($model IS NULL OR model = $model)
     GROUP BY model
     ORDER BY cost DESC`,
  ),
  // The daily volume/cost trend counts reviews that ran.
  daily: db.prepare<DailyStatsRow, StatsFilter>(
    `SELECT date(created_at, 'unixepoch') AS day,
            COUNT(*) AS reviews,
            COALESCE(SUM(cost), 0) AS cost,
            COALESCE(SUM(tokens), 0) AS tokens
     FROM reviews
     WHERE status <> 'skipped'
       AND ($from IS NULL OR created_at >= $from)
       AND ($to IS NULL OR created_at < $to)
       AND ($repo IS NULL OR repo_full_name = $repo)
       AND ($model IS NULL OR model = $model)
     GROUP BY day
     ORDER BY day`,
  ),
  // The trigger mix answers "what makes fouine run", so a run that didn't happen
  // is not part of it.
  triggers: db.prepare<TriggerStatsRow, StatsFilter>(
    `SELECT COALESCE(trigger, 'unknown') AS trigger, COUNT(*) AS count
     FROM reviews
     WHERE status <> 'skipped'
       AND ($from IS NULL OR created_at >= $from)
       AND ($to IS NULL OR created_at < $to)
       AND ($repo IS NULL OR repo_full_name = $repo)
       AND ($model IS NULL OR model = $model)
     GROUP BY COALESCE(trigger, 'unknown')
     ORDER BY count DESC`,
  ),
  // Per-trigger rollup for the dashboard's Agents surface: the refiner,
  // implementer and improver run through this same table, so one GROUP BY
  // trigger is the whole view. Unlike `triggers` above it keeps `skipped` in
  // `count` and breaks every status out — each agent's full run history is the
  // point, and a skip is part of it. avg_duration mirrors byProject/latency:
  // epoch seconds over completed rows only, null when none completed, so it
  // reads in the same units as every other latency number the dashboard shows.
  agents: db.prepare<AgentStatsRow, StatsFilter>(
    `SELECT COALESCE(trigger, 'unknown') AS trigger,
            COUNT(*) AS count,
            SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
            SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
            SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) AS running,
            SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
            SUM(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END) AS skipped,
            COALESCE(SUM(cost), 0) AS cost,
            COALESCE(SUM(tokens), 0) AS tokens,
            AVG(CASE WHEN status = 'completed' AND completed_at IS NOT NULL
                     THEN completed_at - created_at END) AS avg_duration,
            MAX(created_at) AS last_run_at
     FROM reviews
     WHERE ($from IS NULL OR created_at >= $from)
       AND ($to IS NULL OR created_at < $to)
       AND ($repo IS NULL OR repo_full_name = $repo)
       AND ($model IS NULL OR model = $model)
     GROUP BY COALESCE(trigger, 'unknown')
     ORDER BY count DESC`,
  ),
  // Distinct models ever used — populates the filter dropdown, so deliberately
  // unfiltered: the list must not shrink when a filter is applied. `skipped`
  // rows carry no model, so they can never contribute one — said explicitly so
  // it stays true if a skip ever starts recording the model it would have used.
  allModels: db.prepare<{ model: string }, []>(
    `SELECT DISTINCT model FROM reviews
     WHERE model IS NOT NULL AND status <> 'skipped'
     ORDER BY model`,
  ),
  // Latency over completed reviews. avg in one pass; p95 needs the ordered
  // offset trick since SQLite has no percentile function. `status = 'completed'`
  // already excludes skips — a skip's near-zero duration would otherwise drag
  // both numbers toward meaningless.
  latencyAgg: db.prepare<LatencyRow, StatsFilter>(
    `SELECT AVG(completed_at - created_at) AS avg,
            COUNT(*) AS count
     FROM reviews
     WHERE status = 'completed' AND completed_at IS NOT NULL
       AND ($from IS NULL OR created_at >= $from)
       AND ($to IS NULL OR created_at < $to)
       AND ($repo IS NULL OR repo_full_name = $repo)
       AND ($model IS NULL OR model = $model)`,
  ),
  // The inner subquery must carry the same guards as the outer one, or the
  // offset is computed over a different population than it indexes into.
  latencyP95: db.prepare<{ d: number }, StatsFilter>(
    `SELECT (completed_at - created_at) AS d
     FROM reviews
     WHERE status = 'completed' AND completed_at IS NOT NULL
       AND ($from IS NULL OR created_at >= $from)
       AND ($to IS NULL OR created_at < $to)
       AND ($repo IS NULL OR repo_full_name = $repo)
       AND ($model IS NULL OR model = $model)
     ORDER BY d
     LIMIT 1
     OFFSET (SELECT CAST(0.95 * (COUNT(*) - 1) AS INTEGER)
             FROM reviews
             WHERE status = 'completed' AND completed_at IS NOT NULL
               AND ($from IS NULL OR created_at >= $from)
               AND ($to IS NULL OR created_at < $to)
               AND ($repo IS NULL OR repo_full_name = $repo)
               AND ($model IS NULL OR model = $model))`,
  ),
  // PRs with a completed review since a timestamp — the improver's work list.
  // pr_number > 0 excludes improver runs themselves (stored with pr_number = 0);
  // the trigger filter excludes refiner and implementer runs, which DO carry a
  // real number (the issue's) and would otherwise be handed to the improver as
  // PRs to learn from.
  // `status = 'completed'` also excludes skips: a skip must never make the
  // improver think a PR was reviewed in this window — there is no session to learn from.
  // LIMIT keeps one improver session's context bounded on a busy repo; the
  // oldest excess PRs are simply dropped from that pass.
  reviewedPRsSince: db.prepare<{ pr_number: number }, { $repo: string; $since: number }>(
    `SELECT pr_number, MAX(created_at) AS last
     FROM reviews
     WHERE repo_full_name = $repo AND status = 'completed'
       AND pr_number > 0 AND created_at > $since
       AND (trigger IS NULL OR trigger NOT IN ('improve', 'refine', 'implement'))
     GROUP BY pr_number
     ORDER BY last DESC
     LIMIT 20`,
  ),
  // Public numbers behind GET /public/stats (the portfolio badge), over the
  // PUBLIC_REVIEW_RUN population. All-time totals, unfiltered by design, and
  // counts only — never names, titles or costs.
  // A reviews row is one *run*, not one PR — re-pushes, retries and /fouine
  // commands each add a row — so prs_reviewed counts DISTINCT (repo, PR)
  // pairs: a PR counts once it has at least one completed run.
  publicStats: db.prepare<{ prs_reviewed: number; repos: number }, []>(
    `SELECT COUNT(*) AS prs_reviewed,
            COUNT(DISTINCT repo_full_name) AS repos
     FROM (SELECT DISTINCT repo_full_name, pr_number
           FROM reviews
           WHERE ${PUBLIC_REVIEW_RUN})`,
  ),
  // The runs themselves. Lower than the dashboard's review count, which keeps
  // failed and in-flight runs and the agents' rows (it only drops skips).
  publicRuns: db.prepare<{ count: number }, []>(
    `SELECT COUNT(*) AS count FROM reviews WHERE ${PUBLIC_REVIEW_RUN}`,
  ),
  // The most expensive reviews. A skip costs nothing, but exclude it explicitly
  // rather than leaning on `cost IS NOT NULL` staying that way.
  topCost: db.prepare<TopCostRow, StatsFilter>(
    `SELECT id, repo_full_name, pr_number, title, trigger, created_at, cost, tokens, model
     FROM reviews
     WHERE cost IS NOT NULL AND status <> 'skipped'
       AND ($from IS NULL OR created_at >= $from)
       AND ($to IS NULL OR created_at < $to)
       AND ($repo IS NULL OR repo_full_name = $repo)
       AND ($model IS NULL OR model = $model)
     ORDER BY cost DESC
     LIMIT 5`,
  ),
  // Outcomes per day. Only four statuses are ever written — pending, running,
  // completed, failed — and there is no separate aborted/killed: a user stop
  // and a watchdog kill both go through reviews.fail, so they land in `failed`
  // with an error message. pending/running are counted apart because they have
  // no outcome yet; folding them into either column would be a lie, and
  // dropping them would make this panel's bars disagree with the cost trend
  // directly above it. `skipped` is a fifth status now, and it is not an outcome:
  // it matches none of the three FILTERs, so leaving it in would not move any bar
  // — it would only conjure all-zero day rows on days when nothing but rebases
  // happened. Excluded explicitly, and the moment anyone adds a bare COUNT(*)
  // here for a total, the guard is already in place.
  reliabilityDaily: db.prepare<ReliabilityRow, StatsFilter>(
    `SELECT date(created_at, 'unixepoch') AS day,
            COUNT(*) FILTER (WHERE status = 'completed') AS completed,
            COUNT(*) FILTER (WHERE status = 'failed') AS failed,
            COUNT(*) FILTER (WHERE status IN ('pending', 'running')) AS in_flight
     FROM reviews
     WHERE status <> 'skipped'
       AND ($from IS NULL OR created_at >= $from)
       AND ($to IS NULL OR created_at < $to)
       AND ($repo IS NULL OR repo_full_name = $repo)
       AND ($model IS NULL OR model = $model)
     GROUP BY day
     ORDER BY day`,
  ),
  // One row per completed review, for percentiles computed in JS. SQLite has no
  // percentile function and the per-group OFFSET trick would need one correlated
  // subquery per day, so the rows come out raw instead.
  // ponytail: LIMIT 5000 is the ceiling — a window with more completed reviews
  // than that silently trends on the oldest 5000. Push the percentile into SQL
  // (window functions) if that limit is ever reached in anger.
  latencySamples: db.prepare<LatencySampleRow, StatsFilter>(
    `SELECT date(created_at, 'unixepoch') AS day,
            (completed_at - created_at) AS seconds
     FROM reviews
     WHERE status = 'completed' AND completed_at IS NOT NULL
       AND ($from IS NULL OR created_at >= $from)
       AND ($to IS NULL OR created_at < $to)
       AND ($repo IS NULL OR repo_full_name = $repo)
       AND ($model IS NULL OR model = $model)
     ORDER BY created_at
     LIMIT 5000`,
  ),

  // The baseline for the skip decision: the newest review that actually
  // succeeded on this PR and recorded a diff identity. Only 'completed' rows
  // qualify — a failed or killed run must never let a later push skip.
  // pr_number > 0 excludes improver runs (stored with pr_number = 0), which
  // would otherwise shadow a real PR's baseline.
  lastReviewedPatch: db.prepare<
    { id: number; patch_id: string },
    { $repo: string; $pr: number }
  >(
    `SELECT id, patch_id FROM reviews
     WHERE repo_full_name = $repo AND pr_number = $pr AND pr_number > 0
       AND status = 'completed' AND patch_id IS NOT NULL
     ORDER BY id DESC LIMIT 1`,
  ),
};

export const findings = {
  insert: db.prepare<
    null,
    {
      $review: number;
      $repo: string;
      $pr: number;
      $kind: string;
      $severity: string | null;
      $event: string | null;
      $path: string | null;
      $line: number | null;
      $body: string;
      $github_review_id: number | null;
      $github_comment_id: number | null;
    }
  >(
    `INSERT INTO findings
       (review_id, repo_full_name, pr_number, kind, severity, event, path, line, body,
        github_review_id, github_comment_id)
     VALUES ($review, $repo, $pr, $kind, $severity, $event, $path, $line, $body,
        $github_review_id, $github_comment_id)`,
  ),
  byReview: db.prepare<FindingRow, { $review: number }>(
    "SELECT * FROM findings WHERE review_id = $review ORDER BY id",
  ),
  // Used by the merger's recap comment: every finding fouine has ever posted
  // on this PR, across all its reviews.
  byRepoPR: db.prepare<FindingRow, { $repo: string; $pr: number }>(
    "SELECT * FROM findings WHERE repo_full_name = $repo AND pr_number = $pr ORDER BY id",
  ),
  // Every row one GitHub review produced (its summary + inline findings) —
  // what `/fouine skip nits` reads to prove that review had nothing blocking.
  byGithubReview: db.prepare<FindingRow, { $repo: string; $github_review_id: number }>(
    `SELECT * FROM findings
     WHERE repo_full_name = $repo AND github_review_id = $github_review_id
     ORDER BY id`,
  ),
  // Issues fouine raised, for GET /public/stats, by severity. One inline
  // finding = one comment pinned to a line of the diff. Summary rows (the
  // review body) and plain PR comments are not issues and are left out — the
  // same inline-only rule as bySeverity below. The route sums these buckets for
  // its `findings` total. Rows are never deleted or deduplicated (a
  // `/fouine skip nits` dismissal lives in nit_dismissals and leaves the
  // finding alone), so this is everything that was posted. Scoped to the same
  // review runs as the other public numbers through review_id.
  publicBySeverity: db.prepare<SeverityStatsRow, []>(
    `SELECT findings.severity AS severity, COUNT(*) AS count
     FROM findings
     JOIN reviews ON findings.review_id = reviews.id
     WHERE findings.kind = 'inline' AND findings.severity IS NOT NULL
       AND ${PUBLIC_REVIEW_RUN}
     GROUP BY findings.severity
     ORDER BY count DESC`,
  ),
  // Severity mix across all inline findings, for the dashboard.
  // All three guards read from the joined review, not from the finding's own
  // row: findings are written after the review runs, so a finding recorded just
  // past a range boundary would drop out of this panel while its review still
  // counts in every other one. Filtering the review population keeps the
  // severity mix describing the same reviews the rest of the page describes.
  bySeverity: db.prepare<SeverityStatsRow, StatsFilter>(
    `SELECT findings.severity AS severity, COUNT(*) AS count
     FROM findings
     JOIN reviews ON findings.review_id = reviews.id
     WHERE findings.kind = 'inline' AND findings.severity IS NOT NULL
       AND ($from IS NULL OR reviews.created_at >= $from)
       AND ($to IS NULL OR reviews.created_at < $to)
       AND ($repo IS NULL OR reviews.repo_full_name = $repo)
       AND ($model IS NULL OR reviews.model = $model)
     GROUP BY findings.severity
     ORDER BY count DESC`,
  ),
  // Findings per day by severity. Bucketed and scoped by the REVIEW's date and
  // repo, not the finding's own — same rule as bySeverity above: findings are
  // written after the review runs, so scoping by findings.created_at would drop
  // findings whose review is inside the window.
  dailyBySeverity: db.prepare<FindingsDailyRow, StatsFilter>(
    `SELECT date(reviews.created_at, 'unixepoch') AS day,
            findings.severity AS severity,
            COUNT(*) AS count
     FROM findings
     JOIN reviews ON findings.review_id = reviews.id
     WHERE findings.kind = 'inline' AND findings.severity IS NOT NULL
       AND ($from IS NULL OR reviews.created_at >= $from)
       AND ($to IS NULL OR reviews.created_at < $to)
       AND ($repo IS NULL OR reviews.repo_full_name = $repo)
       AND ($model IS NULL OR reviews.model = $model)
     GROUP BY day, findings.severity
     ORDER BY day`,
  ),
  // Files that attract the most review comments. path is null on summary and
  // comment rows, which is what excludes them. Scoped by the review, as above.
  topFiles: db.prepare<TopFileRow, StatsFilter>(
    `SELECT findings.path AS path, COUNT(*) AS count
     FROM findings
     JOIN reviews ON findings.review_id = reviews.id
     WHERE findings.path IS NOT NULL
       AND ($from IS NULL OR reviews.created_at >= $from)
       AND ($to IS NULL OR reviews.created_at < $to)
       AND ($repo IS NULL OR reviews.repo_full_name = $repo)
       AND ($model IS NULL OR reviews.model = $model)
     GROUP BY findings.path
     ORDER BY count DESC, findings.path
     LIMIT 10`,
  ),
};

export const settings = {
  get: db.prepare<SettingRow, { $key: string }>("SELECT * FROM settings WHERE key = $key"),
  set: db.prepare<null, { $key: string; $value: string }>(
    `INSERT INTO settings (key, value) VALUES ($key, $value)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ),
  del: db.prepare<null, { $key: string }>("DELETE FROM settings WHERE key = $key"),
  all: db.prepare<SettingRow, []>("SELECT * FROM settings ORDER BY key"),
};

export function settingValue(key: string): string | undefined {
  return settings.get.get({ $key: key })?.value;
}

export interface MergeArmRow {
  repo_full_name: string;
  pr_number: number;
  head_sha: string;
  armed_by: string;
  armed_at: number;
}

// Arms are cheap, short-lived rows — no cache, straight prepared statements.
export const mergeArms = {
  // Re-arming replaces the row wholesale: new head sha, new armer, new arm time.
  arm: db.prepare<
    null,
    { $repo: string; $pr: number; $sha: string; $by: string }
  >(
    `INSERT INTO merge_arms (repo_full_name, pr_number, head_sha, armed_by)
     VALUES ($repo, $pr, $sha, $by)
     ON CONFLICT(repo_full_name, pr_number) DO UPDATE SET
       head_sha = excluded.head_sha,
       armed_by = excluded.armed_by,
       armed_at = unixepoch()`,
  ),
  disarm: db.prepare<null, { $repo: string; $pr: number }>(
    "DELETE FROM merge_arms WHERE repo_full_name = $repo AND pr_number = $pr",
  ),
  // Same as disarm, but only when the row still matches the SHA the caller
  // read — guards against deleting a freshly re-armed row while an evaluation
  // that read the stale arm is still in flight (issue trap: stale-arm race).
  disarmIfSha: db.prepare<null, { $repo: string; $pr: number; $sha: string }>(
    "DELETE FROM merge_arms WHERE repo_full_name = $repo AND pr_number = $pr AND head_sha = $sha",
  ),
  get: db.prepare<MergeArmRow, { $repo: string; $pr: number }>(
    "SELECT * FROM merge_arms WHERE repo_full_name = $repo AND pr_number = $pr",
  ),
  listForRepo: db.prepare<MergeArmRow, { $repo: string }>(
    "SELECT * FROM merge_arms WHERE repo_full_name = $repo",
  ),
  // Boot sweep: an arm nobody re-evaluated in 7 days is abandoned (PR closed
  // without the closed webhook firing, e.g. the app was uninstalled mid-flight).
  sweepStale: db.prepare<null, { $before: number }>(
    "DELETE FROM merge_arms WHERE armed_at < $before",
  ),
};

export interface PrOutcomeRow {
  repo_full_name: string;
  pr_number: number;
  merged: number;
  closed_at: number;
}

export const prOutcomes = {
  // A PR closed (merged or not). Re-closing after a reopen replaces the row.
  record: db.prepare<null, { $repo: string; $pr: number; $merged: number }>(
    `INSERT INTO pr_outcomes (repo_full_name, pr_number, merged)
     VALUES ($repo, $pr, $merged)
     ON CONFLICT(repo_full_name, pr_number) DO UPDATE SET
       merged = excluded.merged, closed_at = unixepoch()`,
  ),
  // Reopened: it has no outcome any more.
  clear: db.prepare<null, { $repo: string; $pr: number }>(
    "DELETE FROM pr_outcomes WHERE repo_full_name = $repo AND pr_number = $pr",
  ),
  get: db.prepare<PrOutcomeRow, { $repo: string; $pr: number }>(
    "SELECT * FROM pr_outcomes WHERE repo_full_name = $repo AND pr_number = $pr",
  ),
};

export interface NitDismissalRow {
  id: number;
  repo_full_name: string;
  pr_number: number;
  review_id: number | null;
  github_review_id: number;
  approval_github_review_id: number;
  head_sha: string;
  dismissed_by: string;
  created_at: number;
}

export const nitDismissals = {
  insert: db.prepare<
    null,
    {
      $repo: string;
      $pr: number;
      $review: number | null;
      $github_review_id: number;
      $approval_github_review_id: number;
      $sha: string;
      $by: string;
    }
  >(
    `INSERT INTO nit_dismissals
       (repo_full_name, pr_number, review_id, github_review_id, approval_github_review_id,
        head_sha, dismissed_by)
     VALUES ($repo, $pr, $review, $github_review_id, $approval_github_review_id, $sha, $by)`,
  ),
  byRepoPR: db.prepare<NitDismissalRow, { $repo: string; $pr: number }>(
    "SELECT * FROM nit_dismissals WHERE repo_full_name = $repo AND pr_number = $pr ORDER BY id",
  ),
};

const SKILL_META_COLS =
  "name, source_url, owner, repo, path, ref, description, enabled, created_at";

export const skills = {
  // Install/replace by name — installs enabled (live on the next review);
  // re-installing the same skill updates it in place and keeps it enabled.
  upsert: db.prepare<
    null,
    {
      $name: string;
      $source_url: string;
      $owner: string;
      $repo: string;
      $path: string;
      $ref: string;
      $description: string | null;
      $files: string;
    }
  >(
    `INSERT INTO skills (name, source_url, owner, repo, path, ref, description, files, enabled)
     VALUES ($name, $source_url, $owner, $repo, $path, $ref, $description, $files, 1)
     ON CONFLICT(name) DO UPDATE SET
       source_url = excluded.source_url,
       owner = excluded.owner,
       repo = excluded.repo,
       path = excluded.path,
       ref = excluded.ref,
       description = excluded.description,
       files = excluded.files,
       enabled = 1`,
  ),
  setEnabled: db.prepare<null, { $name: string; $enabled: number }>(
    "UPDATE skills SET enabled = $enabled WHERE name = $name",
  ),
  remove: db.prepare<null, { $name: string }>("DELETE FROM skills WHERE name = $name"),
  getMeta: db.prepare<SkillMetaRow, { $name: string }>(
    `SELECT ${SKILL_META_COLS} FROM skills WHERE name = $name`,
  ),
  list: db.prepare<SkillMetaRow, []>(
    `SELECT ${SKILL_META_COLS} FROM skills ORDER BY created_at DESC`,
  ),
  // Full rows (with files) for the ones we materialise to disk.
  enabled: db.prepare<SkillRow, []>("SELECT * FROM skills WHERE enabled = 1 ORDER BY name"),
};

export type { Database };
