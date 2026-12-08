// Pure decision function for the merger (#117) — no GitHub calls, no DB, so it
// can be unit tested against plain objects. Convention: see shouldAutoRetry in
// ~/review/runner.ts.

export interface MergeReview {
  user: string;
  state: string; // APPROVED | CHANGES_REQUESTED | COMMENT | PENDING | DISMISSED
  submitted_at: string | null;
}

export interface MergeCheck {
  // GitHub check run id — monotonic, so a higher id is a newer run. Used to
  // pick the latest run when a name appears more than once (see latestChecks).
  id: number;
  name: string;
  status: string; // queued | in_progress | completed
  conclusion: string | null; // success | failure | neutral | cancelled | skipped | timed_out | action_required
}

export interface MergeStatus {
  name: string; // commit status "context"
  state: string; // pending | success | failure | error
}

export interface MergeState {
  armedSha: string;
  headSha: string;
  draft: boolean;
  mergeable: boolean | null;
  fouineReviews: MergeReview[];
  humanReviews: MergeReview[];
  checks: MergeCheck[];
  statuses: MergeStatus[];
  // Names of required checks/statuses from branch protection, or null when
  // unreadable (403/404) — null means "all checks on the head SHA count".
  requiredChecks: string[] | null;
  // Was this PR opened by a bot (e.g. fouine's own implementer)? If so, fouine
  // approving and merging it alone would mean a bot reviewed and shipped its
  // own code with no human in the loop — a human APPROVED is required too.
  authorIsBot: boolean;
}

// True when `login` is a bot account: GitHub bot logins end in "[bot]", and
// the App's own login (from GitHubService.botLogin()) is compared directly in
// case a caller passes the bare slug. Missing login defaults to "not a bot".
export function isBotLogin(login: string | null | undefined, botLogin: string | undefined): boolean {
  if (!login) return false;
  return login.endsWith("[bot]") || login === botLogin;
}

export type MergeDecision = { ok: true } | { ok: false; reason: string; wait: boolean };

const PASSING_CONCLUSIONS = new Set(["success", "neutral", "skipped"]);

function ok(): MergeDecision {
  return { ok: true };
}
function blocked(reason: string): MergeDecision {
  return { ok: false, reason, wait: false };
}
function waiting(reason: string): MergeDecision {
  return { ok: false, reason, wait: true };
}

// The latest verdict for a reviewer: GitHub keeps every submitted review, but a
// COMMENT-only review doesn't change a reviewer's standing approval/rejection —
// only their most recent APPROVED or CHANGES_REQUESTED does.
function latestVerdict(reviews: MergeReview[]): MergeReview | undefined {
  const verdicts = reviews.filter((r) => r.state === "APPROVED" || r.state === "CHANGES_REQUESTED");
  return verdicts.sort((a, b) => (a.submitted_at ?? "").localeCompare(b.submitted_at ?? "")).at(-1);
}

// Latest fouine review, PENDING ignored (fouine's own drafts/#97), by
// submitted_at. Exported for tests; evaluate.ts re-derives the same review
// with its GitHub-only fields (html_url, body) for the recap comment rather
// than narrowing through this signature. Generic so `/fouine skip nits`
// (review/skip-nits.ts) picks "latest" by the exact same rule and keeps the
// review's id.
export function latestFouineReview<T extends Pick<MergeReview, "state" | "submitted_at">>(
  reviews: T[],
): T | undefined {
  return reviews
    .filter((r) => r.state !== "PENDING")
    .sort((a, b) => (a.submitted_at ?? "").localeCompare(b.submitted_at ?? ""))
    .at(-1);
}

// GitHub keeps superseded check runs on a SHA: a re-run, or a workflow with
// `concurrency: cancel-in-progress`, leaves an old `cancelled` run next to the
// newer one under the same name — often in a different check suite, so
// listForRef's `filter: "latest"` doesn't dedupe it. Only the newest run per
// name counts, which is how GitHub itself evaluates checks.
export function latestChecks<T extends Pick<MergeCheck, "id" | "name">>(checks: T[]): T[] {
  const byName = new Map<string, T>();
  for (const c of checks) {
    const prev = byName.get(c.name);
    if (!prev || c.id > prev.id) byName.set(c.name, c);
  }
  return [...byName.values()];
}

export function shouldMerge(state: MergeState): MergeDecision {
  // 6. Head must still be the armed SHA — a new push disarms elsewhere, but
  // re-checking here is the last line of defence against a race.
  if (state.headSha !== state.armedSha) {
    return blocked("PR head has moved since it was armed");
  }
  if (state.draft) return blocked("PR is a draft");
  if (state.mergeable === false) return blocked("PR is not mergeable (conflicts with base branch)");
  if (state.mergeable === null) return waiting("mergeable status not yet computed by GitHub");

  // 3. fouine's latest non-pending review must be APPROVED.
  const fouine = latestFouineReview(state.fouineReviews);
  if (!fouine) return blocked("fouine has not reviewed this PR yet");
  if (fouine.state !== "APPROVED") {
    return blocked(`fouine's latest review is ${fouine.state}, not APPROVED`);
  }

  // 4. No human's standing verdict may be CHANGES_REQUESTED.
  const humanByUser = new Map<string, MergeReview[]>();
  for (const r of state.humanReviews) {
    const list = humanByUser.get(r.user) ?? [];
    list.push(r);
    humanByUser.set(r.user, list);
  }
  for (const [user, reviews] of humanByUser) {
    const latest = latestVerdict(reviews);
    if (latest?.state === "CHANGES_REQUESTED") {
      return blocked(`@${user} requested changes and hasn't approved since`);
    }
  }

  // 4b. A bot-authored PR (fouine's own implementer output) must not merge on
  // fouine's approval alone — that's a bot reviewing and shipping its own
  // code with nobody watching. Require at least one human whose standing
  // verdict is APPROVED.
  if (state.authorIsBot) {
    const humanApproved = [...humanByUser.values()].some((reviews) => latestVerdict(reviews)?.state === "APPROVED");
    if (!humanApproved) {
      return blocked("PR was authored by a bot — a human approval is required");
    }
  }

  // 5. Checks + commit statuses, filtered to required ones when known.
  const required = state.requiredChecks;
  const latest = latestChecks(state.checks);
  const checks = required ? latest.filter((c) => required.includes(c.name)) : latest;
  const statuses = required ? state.statuses.filter((s) => required.includes(s.name)) : state.statuses;

  for (const c of checks) {
    if (c.status === "completed" && !PASSING_CONCLUSIONS.has(c.conclusion ?? "")) {
      return blocked(`check "${c.name}" concluded ${c.conclusion}`);
    }
  }
  for (const s of statuses) {
    if (s.state === "failure" || s.state === "error") {
      return blocked(`status "${s.name}" is ${s.state}`);
    }
  }
  const pendingCheck = checks.find((c) => c.status !== "completed");
  if (pendingCheck) return waiting(`check "${pendingCheck.name}" is still ${pendingCheck.status}`);
  const pendingStatus = statuses.find((s) => s.state === "pending");
  if (pendingStatus) return waiting(`status "${pendingStatus.name}" is still pending`);
  // A required check that hasn't reported at all (suite not created yet) is
  // absent from both lists — absence is not success.
  if (required) {
    const seen = new Set([...checks.map((c) => c.name), ...statuses.map((s) => s.name)]);
    const missing = required.find((n) => !seen.has(n));
    if (missing) return waiting(`required check "${missing}" has not reported yet`);
  }

  return ok();
}
