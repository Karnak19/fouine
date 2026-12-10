import type { AgentKind } from "./index";

// Which agent a reviews row belongs to, from its trigger. Same rule as the
// server's AGENT_SQL (apps/server/src/db.ts) and kindOf (server/internal.ts).
export function agentOf(trigger: string | null): AgentKind {
  return trigger === "refine" || trigger === "implement" || trigger === "improve"
    ? trigger
    : "review";
}
