import { test, expect } from "bun:test";
import { db, findings, prOutcomes, repos, reviews } from "~/db";

// Lot 0b statements: inbox, repo health, closed loop, proposals, run filters.
// Shared test DB, so every test works in its own repo and fixes its own clock.

const NOW = Math.floor(Date.now() / 1000);
let seq = 0;

function repo(): string {
  const full = `inbox/r-${seq++}`;
  repos.upsert.run({ $full_name: full, $installation_id: 1, $prompt: null, $model: null });
  return full;
}

function run(
  full: string,
  opts: { pr: number; trigger: string | null; status: string; ago?: number; cost?: number },
) {
  const row = reviews.insert.get({
    $repo: full,
    $pr: opts.pr,
    $title: `t-${opts.pr}`,
    $session: null,
    $status: opts.status,
    $trigger: opts.trigger,
    $attempt: 0,
  })!;
  const created = NOW - (opts.ago ?? 60);
  db.run("UPDATE reviews SET created_at = ?, completed_at = ?, cost = ? WHERE id = ?", [
    created,
    opts.status === "pending" || opts.status === "running" ? null : created + 30,
    opts.cost ?? null,
    row.id,
  ]);
  return row.id;
}

function finding(reviewId: number, full: string, pr: number, kind: string, severity: string | null, body = "b") {
  findings.insert.run({
    $review: reviewId,
    $repo: full,
    $pr: pr,
    $kind: kind,
    $severity: severity,
    $event: null,
    $path: null,
    $line: null,
    $body: body,
    $github_review_id: null,
    $github_comment_id: null,
  });
}

// addColumn and CREATE ... IF NOT EXISTS swallow nothing loudly enough: prove
// the new schema is really there, so a malformed definition fails here.
test("output columns and pr_outcomes table exist and are written", () => {
  const cols = db.query<{ name: string }, []>("PRAGMA table_info(reviews)").all().map((c) => c.name);
  expect(cols).toContain("output_number");
  expect(cols).toContain("output_url");
  const outcomeCols = db
    .query<{ name: string }, []>("PRAGMA table_info(pr_outcomes)")
    .all()
    .map((c) => c.name);
  expect(outcomeCols).toEqual(["repo_full_name", "pr_number", "merged", "closed_at"]);

  const full = repo();
  const id = run(full, { pr: 3, trigger: "implement", status: "completed" });
  reviews.setOutput.run({ $id: id, $number: 41, $url: "https://x/pull/41" });
  const row = reviews.byId.get({ $id: id })!;
  expect(row.output_number).toBe(41);
  expect(row.output_url).toBe("https://x/pull/41");

  prOutcomes.record.run({ $repo: full, $pr: 41, $merged: 0 });
  prOutcomes.record.run({ $repo: full, $pr: 41, $merged: 1 });
  expect(prOutcomes.get.get({ $repo: full, $pr: 41 })?.merged).toBe(1);
  prOutcomes.clear.run({ $repo: full, $pr: 41 });
  expect(prOutcomes.get.get({ $repo: full, $pr: 41 })).toBeNull();
});

test("needsYou keeps only unsuperseded failures and stuck runs, per agent", () => {
  const full = repo();
  const stuck = NOW - 3600;
  const since = NOW - 14 * 86400;

  // PR 1: failed, then fixed by a later success → gone.
  run(full, { pr: 1, trigger: "opened", status: "failed", ago: 500 });
  run(full, { pr: 1, trigger: "synchronize", status: "completed", ago: 400 });
  // PR 2: two failures → only the newest shows.
  run(full, { pr: 2, trigger: "opened", status: "failed", ago: 500 });
  const pr2 = run(full, { pr: 2, trigger: "retry", status: "failed", ago: 400 });
  // Issue 5: a refine failure is not superseded by a later implement success
  // on the same number — different agent.
  const refine = run(full, { pr: 5, trigger: "refine", status: "failed", ago: 500 });
  run(full, { pr: 5, trigger: "implement", status: "completed", ago: 400 });
  // PR 6: running for two hours → stuck. PR 7: running now → active only.
  const wedged = run(full, { pr: 6, trigger: "opened", status: "running", ago: 7200 });
  const live = run(full, { pr: 7, trigger: "opened", status: "running", ago: 60 });
  // PR 8: failure older than the window → dropped.
  run(full, { pr: 8, trigger: "opened", status: "failed", ago: 20 * 86400 });

  const rows = reviews.needsYou.all({ $repo: full, $since: since, $stuck: stuck });
  expect(rows.map((r) => [r.id, r.agent, r.reason])).toEqual([
    [wedged, "review", "stuck"],
    [refine, "refine", "failed"],
    [pr2, "review", "failed"],
  ]);

  const active = reviews.active.all({ $repo: full, $stuck: stuck });
  expect(active.map((r) => r.id)).toEqual([live]);
});

test("produced lists agent outputs and blocking reviews with their counts", () => {
  const full = repo();
  const since = NOW - 7 * 86400;
  const blockingReview = run(full, { pr: 1, trigger: "opened", status: "completed", ago: 300 });
  finding(blockingReview, full, 1, "inline", "blocking");
  finding(blockingReview, full, 1, "inline", "blocking");
  finding(blockingReview, full, 1, "inline", "nit");
  const nitOnly = run(full, { pr: 2, trigger: "opened", status: "completed", ago: 250 });
  finding(nitOnly, full, 2, "inline", "nit");
  const improve = run(full, { pr: 0, trigger: "improve", status: "completed", ago: 200 });
  finding(improve, full, 0, "proposal", null, "tighten nits");
  const refine = run(full, { pr: 9, trigger: "refine", status: "completed", ago: 100 });
  run(full, { pr: 10, trigger: "implement", status: "failed", ago: 50 });

  const rows = reviews.produced.all({ $repo: full, $since: since, $limit: 30 });
  expect(rows.map((r) => [r.id, r.agent, r.blocking, r.summary])).toEqual([
    [refine, "refine", 0, null],
    [improve, "improve", 0, "tighten nits"],
    [blockingReview, "review", 2, null],
  ]);
});

test("health counts runs without skips and computes success over settled runs", () => {
  const full = repo();
  run(full, { pr: 1, trigger: "opened", status: "completed", cost: 0.25 });
  run(full, { pr: 2, trigger: "opened", status: "completed", cost: 0.5 });
  run(full, { pr: 3, trigger: "opened", status: "failed" });
  run(full, { pr: 4, trigger: "opened", status: "skipped" });
  run(full, { pr: 5, trigger: "opened", status: "running" });
  const h = reviews.health.get({ $from: NOW - 86400, $to: null, $repo: full })!;
  expect(h).toEqual({ runs: 4, completed: 2, failed: 1, in_flight: 1, cost: 0.75 });
});

test("repoHealth: last non-skipped run and 7-day counts, idle repos included", () => {
  const full = repo();
  const idle = repo();
  run(full, { pr: 1, trigger: "opened", status: "completed", cost: 0.1, ago: 10 * 86400 });
  run(full, { pr: 2, trigger: "opened", status: "completed", cost: 0.2, ago: 300 });
  const lastFailed = run(full, { pr: 3, trigger: "opened", status: "failed", ago: 200 });
  run(full, { pr: 4, trigger: "opened", status: "skipped", ago: 100 });

  const rows = reviews.repoHealth.all({ $since: NOW - 7 * 86400 });
  const r = rows.find((x) => x.repo_full_name === full)!;
  expect(r).toEqual({
    repo_full_name: full,
    last_run_at: reviews.byId.get({ $id: lastFailed })!.created_at,
    last_status: "failed",
    runs_7d: 2,
    failed_7d: 1,
    cost_7d: 0.2,
  });
  expect(rows.find((x) => x.repo_full_name === idle)).toEqual({
    repo_full_name: idle,
    last_run_at: null,
    last_status: null,
    runs_7d: 0,
    failed_7d: 0,
    cost_7d: 0,
  });
});

test("loop counts each stage, and merged only through pr_outcomes", () => {
  const full = repo();
  const f = { $from: NOW - 30 * 86400, $to: null, $repo: full };
  const review = run(full, { pr: 1, trigger: "opened", status: "completed" });
  finding(review, full, 1, "inline", "blocking");
  finding(review, full, 1, "inline", "question");
  finding(review, full, 1, "summary", null);
  run(full, { pr: 20, trigger: "refine", status: "completed" });
  run(full, { pr: 20, trigger: "refine", status: "completed" });
  run(full, { pr: 21, trigger: "refine", status: "failed" });
  const impl = run(full, { pr: 20, trigger: "implement", status: "completed" });
  const impl2 = run(full, { pr: 20, trigger: "implement", status: "completed" });
  run(full, { pr: 22, trigger: "implement", status: "failed" });
  reviews.setOutput.run({ $id: impl, $number: 30, $url: "u" });
  reviews.setOutput.run({ $id: impl2, $number: 30, $url: "u" });
  const improve = run(full, { pr: 0, trigger: "improve", status: "completed" });
  reviews.setOutput.run({ $id: improve, $number: 31, $url: "u" });

  expect(reviews.loop.get(f)).toEqual({
    findings: 2,
    blocking: 1,
    refined: 1,
    implement_started: 2,
    prs_opened: 1,
    prs_merged: 0,
    proposals: 1,
    proposals_merged: 0,
  });

  prOutcomes.record.run({ $repo: full, $pr: 30, $merged: 1 });
  prOutcomes.record.run({ $repo: full, $pr: 31, $merged: 0 }); // closed unmerged
  const after = reviews.loop.get(f)!;
  expect(after.prs_merged).toBe(1);
  expect(after.proposals_merged).toBe(0);
});

test("proposals lists completed improver runs with their summary", () => {
  const full = repo();
  const f = { $from: null, $to: null, $repo: full, $limit: 50 };
  const old = run(full, { pr: 0, trigger: "improve", status: "completed", ago: 500 });
  const fresh = run(full, { pr: 0, trigger: "improve", status: "completed", ago: 100 });
  run(full, { pr: 0, trigger: "improve", status: "failed", ago: 50 });
  finding(fresh, full, 0, "proposal", null, "first");
  finding(fresh, full, 0, "proposal", null, "second");
  reviews.setOutput.run({ $id: fresh, $number: 12, $url: "https://x/pull/12" });

  const rows = reviews.proposals.all(f);
  expect(rows.map((r) => [r.id, r.summary, r.output_number])).toEqual([
    [fresh, "second", 12],
    [old, null, null],
  ]);
});

test("recent filters by agent, pr and the before cursor", () => {
  const full = repo();
  const a = run(full, { pr: 1, trigger: "opened", status: "completed" });
  const b = run(full, { pr: 1, trigger: null, status: "completed" });
  const c = run(full, { pr: 2, trigger: "refine", status: "completed" });
  const ids = (q: { $agent?: string; $pr?: number; $before?: number }) =>
    reviews.recent
      .all({
        $from: null,
        $to: null,
        $repo: full,
        $model: null,
        $status: null,
        $trigger: null,
        $agent: q.$agent ?? null,
        $pr: q.$pr ?? null,
        $before: q.$before ?? null,
        $limit: 50,
      })
      .map((r) => r.id);
  expect(ids({ $agent: "review" })).toEqual([b, a]);
  expect(ids({ $agent: "refine" })).toEqual([c]);
  expect(ids({ $pr: 1 })).toEqual([b, a]);
  expect(ids({ $before: b })).toEqual([a]);
});

test("topCost carries title, trigger and date (#171)", () => {
  const full = repo();
  const id = run(full, { pr: 4, trigger: "opened", status: "completed", cost: 99 });
  const top = reviews.topCost.all({ $from: null, $to: null, $repo: full, $model: null });
  expect(top[0]).toMatchObject({ id, title: "t-4", trigger: "opened" });
  expect(typeof top[0]!.created_at).toBe("number");
});
