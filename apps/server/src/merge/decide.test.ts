import { test, expect } from "bun:test";
import { shouldMerge, latestChecks, latestFouineReview, isBotLogin, type MergeState } from "~/merge/decide";

const SHA = "abc1234";

function baseState(overrides: Partial<MergeState> = {}): MergeState {
  return {
    armedSha: SHA,
    headSha: SHA,
    draft: false,
    mergeable: true,
    fouineReviews: [{ user: "fouine[bot]", state: "APPROVED", submitted_at: "2026-01-01T00:00:00Z" }],
    humanReviews: [],
    checks: [{ id: 1, name: "ci", status: "completed", conclusion: "success" }],
    statuses: [],
    requiredChecks: null,
    authorIsBot: false,
    ...overrides,
  };
}

test("merges when every condition holds", () => {
  expect(shouldMerge(baseState())).toEqual({ ok: true });
});

test("blocks when the head has moved since arming", () => {
  const d = shouldMerge(baseState({ headSha: "different" }));
  expect(d.ok).toBe(false);
  if (!d.ok) expect(d.wait).toBe(false);
});

test("blocks a draft PR", () => {
  const d = shouldMerge(baseState({ draft: true }));
  expect(d.ok).toBe(false);
});

test("blocks when GitHub says not mergeable", () => {
  const d = shouldMerge(baseState({ mergeable: false }));
  expect(d.ok).toBe(false);
  if (!d.ok) expect(d.wait).toBe(false);
});

test("waits when mergeable is still null", () => {
  const d = shouldMerge(baseState({ mergeable: null }));
  expect(d.ok).toBe(false);
  if (!d.ok) expect(d.wait).toBe(true);
});

test("fouine's latest review must be APPROVED — COMMENT blocks", () => {
  const d = shouldMerge(
    baseState({ fouineReviews: [{ user: "fouine[bot]", state: "COMMENT", submitted_at: "2026-01-01" }] }),
  );
  expect(d.ok).toBe(false);
});

test("fouine's latest review must be APPROVED — REQUEST_CHANGES blocks", () => {
  const d = shouldMerge(
    baseState({
      fouineReviews: [{ user: "fouine[bot]", state: "CHANGES_REQUESTED", submitted_at: "2026-01-01" }],
    }),
  );
  expect(d.ok).toBe(false);
});

test("a PENDING fouine review is ignored, an earlier APPROVED still counts", () => {
  const d = shouldMerge(
    baseState({
      fouineReviews: [
        { user: "fouine[bot]", state: "APPROVED", submitted_at: "2026-01-01T00:00:00Z" },
        { user: "fouine[bot]", state: "PENDING", submitted_at: null },
      ],
    }),
  );
  expect(d.ok).toBe(true);
});

test("a later APPROVED after COMMENT/REQUEST_CHANGES clears it", () => {
  const d = shouldMerge(
    baseState({
      fouineReviews: [
        { user: "fouine[bot]", state: "CHANGES_REQUESTED", submitted_at: "2026-01-01T00:00:00Z" },
        { user: "fouine[bot]", state: "APPROVED", submitted_at: "2026-01-02T00:00:00Z" },
      ],
    }),
  );
  expect(d.ok).toBe(true);
});

test("no fouine review at all blocks", () => {
  const d = shouldMerge(baseState({ fouineReviews: [] }));
  expect(d.ok).toBe(false);
});

test("a human CHANGES_REQUESTED blocks even with fouine APPROVED", () => {
  const d = shouldMerge(
    baseState({
      humanReviews: [{ user: "alice", state: "CHANGES_REQUESTED", submitted_at: "2026-01-01" }],
    }),
  );
  expect(d.ok).toBe(false);
});

test("a human's later APPROVED clears their own CHANGES_REQUESTED", () => {
  const d = shouldMerge(
    baseState({
      humanReviews: [
        { user: "alice", state: "CHANGES_REQUESTED", submitted_at: "2026-01-01T00:00:00Z" },
        { user: "alice", state: "APPROVED", submitted_at: "2026-01-02T00:00:00Z" },
      ],
    }),
  );
  expect(d.ok).toBe(true);
});

test("a human COMMENT review never blocks", () => {
  const d = shouldMerge(baseState({ humanReviews: [{ user: "alice", state: "COMMENT", submitted_at: "x" }] }));
  expect(d.ok).toBe(true);
});

test("neutral and skipped check conclusions count as passing", () => {
  const d = shouldMerge(
    baseState({
      checks: [
        { id: 2, name: "a", status: "completed", conclusion: "neutral" },
        { id: 3, name: "b", status: "completed", conclusion: "skipped" },
      ],
    }),
  );
  expect(d.ok).toBe(true);
});

test("a failed check blocks", () => {
  const d = shouldMerge(baseState({ checks: [{ id: 4, name: "ci", status: "completed", conclusion: "failure" }] }));
  expect(d.ok).toBe(false);
});

test("an in-progress check waits, doesn't block", () => {
  const d = shouldMerge(baseState({ checks: [{ id: 5, name: "ci", status: "in_progress", conclusion: null }] }));
  expect(d.ok).toBe(false);
  if (!d.ok) expect(d.wait).toBe(true);
});

test("a pending commit status waits", () => {
  const d = shouldMerge(baseState({ checks: [], statuses: [{ name: "ci/legacy", state: "pending" }] }));
  expect(d.ok).toBe(false);
  if (!d.ok) expect(d.wait).toBe(true);
});

test("a failed commit status blocks", () => {
  const d = shouldMerge(baseState({ checks: [], statuses: [{ name: "ci/legacy", state: "failure" }] }));
  expect(d.ok).toBe(false);
});

test("requiredChecks filters out a failing check that isn't required", () => {
  const d = shouldMerge(
    baseState({
      requiredChecks: ["required-ci"],
      checks: [
        { id: 8, name: "required-ci", status: "completed", conclusion: "success" },
        { id: 9, name: "flaky-optional", status: "completed", conclusion: "failure" },
      ],
    }),
  );
  expect(d.ok).toBe(true);
});

test("requiredChecks still blocks on a failing required check", () => {
  const d = shouldMerge(
    baseState({
      requiredChecks: ["required-ci"],
      checks: [{ id: 10, name: "required-ci", status: "completed", conclusion: "failure" }],
    }),
  );
  expect(d.ok).toBe(false);
});

test("latestFouineReview ignores PENDING and picks the newest", () => {
  const latest = latestFouineReview([
    { user: "fouine[bot]", state: "COMMENT", submitted_at: "2026-01-01T00:00:00Z" },
    { user: "fouine[bot]", state: "APPROVED", submitted_at: "2026-01-02T00:00:00Z" },
    { user: "fouine[bot]", state: "PENDING", submitted_at: null },
  ]);
  expect(latest?.state).toBe("APPROVED");
});

test("requiredChecks waits when a required check has not reported at all", () => {
  const d = shouldMerge(baseState({ checks: [], statuses: [], requiredChecks: ["required-ci"] }));
  expect(d.ok).toBe(false);
  if (!d.ok) expect(d.wait).toBe(true);
});

test("bot-authored PR with only fouine's approval is blocked", () => {
  const d = shouldMerge(baseState({ authorIsBot: true }));
  expect(d.ok).toBe(false);
  if (!d.ok) expect(d.wait).toBe(false);
});

test("bot-authored PR merges once a human has approved", () => {
  const d = shouldMerge(
    baseState({
      authorIsBot: true,
      humanReviews: [{ user: "alice", state: "APPROVED", submitted_at: "2026-01-01" }],
    }),
  );
  expect(d.ok).toBe(true);
});

test("bot-authored PR is blocked again if the approving human later requests changes", () => {
  const d = shouldMerge(
    baseState({
      authorIsBot: true,
      humanReviews: [
        { user: "alice", state: "APPROVED", submitted_at: "2026-01-01T00:00:00Z" },
        { user: "alice", state: "CHANGES_REQUESTED", submitted_at: "2026-01-02T00:00:00Z" },
      ],
    }),
  );
  expect(d.ok).toBe(false);
});

test("bot-authored PR is not satisfied by a human COMMENT-only review", () => {
  const d = shouldMerge(
    baseState({
      authorIsBot: true,
      humanReviews: [{ user: "alice", state: "COMMENT", submitted_at: "2026-01-01" }],
    }),
  );
  expect(d.ok).toBe(false);
});

test("isBotLogin", () => {
  expect(isBotLogin("fouine[bot]", undefined)).toBe(true);
  expect(isBotLogin("dependabot[bot]", undefined)).toBe(true);
  expect(isBotLogin("fouine-slug", "fouine-slug")).toBe(true);
  expect(isBotLogin("alice", "fouine-slug")).toBe(false);
  expect(isBotLogin(null, "fouine-slug")).toBe(false);
});

test("latestChecks keeps only the newest run per name", () => {
  const latest = latestChecks([
    { id: 2, name: "a", status: "completed", conclusion: "success" },
    { id: 1, name: "a", status: "completed", conclusion: "cancelled" },
    { id: 3, name: "b", status: "completed", conclusion: "success" },
  ]);
  expect(latest).toHaveLength(2);
  expect(latest.find((c) => c.name === "a")?.conclusion).toBe("success");
});

test("a cancelled run superseded by a successful one with the same name merges", () => {
  const d = shouldMerge(
    baseState({
      checks: [
        { id: 100, name: "fragment", status: "completed", conclusion: "cancelled" },
        { id: 101, name: "fragment", status: "completed", conclusion: "success" },
      ],
    }),
  );
  expect(d).toEqual({ ok: true });
});

test("a newer failed run blocks even after an older success", () => {
  const d = shouldMerge(
    baseState({
      checks: [
        { id: 100, name: "fragment", status: "completed", conclusion: "success" },
        { id: 101, name: "fragment", status: "completed", conclusion: "failure" },
      ],
    }),
  );
  expect(d.ok).toBe(false);
  if (!d.ok) expect(d.wait).toBe(false);
});

test("a newer still-running run waits even after an older success", () => {
  const d = shouldMerge(
    baseState({
      checks: [
        { id: 100, name: "fragment", status: "completed", conclusion: "success" },
        { id: 101, name: "fragment", status: "in_progress", conclusion: null },
      ],
    }),
  );
  expect(d.ok).toBe(false);
  if (!d.ok) expect(d.wait).toBe(true);
});
