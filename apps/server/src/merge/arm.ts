// Arming a PR for the merger (#117), in one place so every path that arms —
// the pull_request webhook, `/fouine`, `/fouine skip nits` (#194) — applies the
// same conditions. Arming only records intent; it never evaluates. The review's
// approval (pull_request_review) kicks the first evaluation.

import type { RepoRow } from "@fouine/shared";
import { mergeArms } from "~/db";
import { resolveAutoMerge } from "~/settings";

// Arm (or re-arm) `pr` on `headSha` when the repo is enabled, opted into
// auto-merge, and the PR isn't a draft. `arm` replaces the row wholesale, so
// calling this on a new head naturally re-arms on the new SHA. Returns whether
// it armed.
export function armIfEligible(
  repo: Pick<RepoRow, "full_name" | "enabled" | "auto_merge"> | null | undefined,
  pr: { number: number; headSha: string; draft: boolean },
): boolean {
  if (!repo || !repo.enabled || !resolveAutoMerge(repo.auto_merge) || pr.draft) return false;
  mergeArms.arm.run({
    $repo: repo.full_name,
    $pr: pr.number,
    $sha: pr.headSha,
    $by: "fouine",
  });
  return true;
}
