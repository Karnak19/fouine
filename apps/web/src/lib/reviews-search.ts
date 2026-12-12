import type { AgentKind } from "@fouine/shared";
import type { StatsRange } from "./api";
import { RANGES, STATUSES } from "./stats-search";

// The list can also show skipped runs (the server's /reviews schema accepts it);
// stats keeps the four outcome statuses only.
export const REVIEW_STATUSES = [...STATUSES, "skipped"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export const AGENT_KINDS = ["review", "refine", "implement", "improve"] as const satisfies readonly AgentKind[];

// Runs' (formerly Reviews') search-param schema and validator — same shapes as
// stats-search (imported, not duplicated), but runs has no default range:
// absent means "all time" here, unlike stats' 30d default.
//
// `pr`, `agent` and `group` arrived with the /runs route: the retired PR page
// (/repos/$owner/$name/pr/$n) redirects to /runs?repo=…&pr=…. Every field is
// optional, so every old /reviews?… link still validates to the same view.
export interface ReviewsSearch {
  status?: ReviewStatus;
  repo?: string;
  range?: StatsRange;
  // PR (or issue, for refine/implement) number. Only meaningful with `repo`.
  pr?: number;
  agent?: AgentKind;
  // "pr" folds the list under one heading per PR/issue — what the retired PR
  // detail page used to show. Absent means the flat list.
  group?: "pr";
}

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

// The router JSON-parses search values, so `?pr=12` arrives as 12; a quoted or
// hand-built link may still hand us "12". Accept both, positive integers only.
const posInt = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
};

export function validateReviewsSearch(raw: Record<string, unknown>): ReviewsSearch {
  return {
    status: REVIEW_STATUSES.find((s) => s === raw.status),
    repo: str(raw.repo),
    range: RANGES.find((r) => r === raw.range),
    pr: posInt(raw.pr),
    agent: AGENT_KINDS.find((a) => a === raw.agent),
    group: raw.group === "pr" ? "pr" : undefined,
  };
}
