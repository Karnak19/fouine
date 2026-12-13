import { agentOf as sharedAgentOf } from "@fouine/shared/agent";
import type { AgentKind } from "@fouine/shared";

// Display metadata for the four agents. The keys are the shared `AgentKind`
// (review | refine | implement | improve), the same values the server's
// AGENT_SQL and the `agent` filter on /api/reviews use, so a screen never has
// to translate between two spellings. Only the display names are nouns.

export type { AgentKind };

export const AGENTS: Record<AgentKind, { name: string; description: string }> = {
  review: {
    name: "Reviewer",
    description: "Reviews pull requests when they open, change, or get a /fouine comment.",
  },
  improve: {
    name: "Improver",
    description: "Revisits repos on its own schedule and follows up on past reviews.",
  },
  refine: {
    name: "Refiner",
    description: "Tidies newly opened issues so they are clear enough to build from.",
  },
  implement: {
    name: "Implementer",
    description: "Implements issues carrying the ready label and opens a pull request.",
  },
};

/** Which agent a run belongs to, from its raw trigger. Re-exported from @fouine/shared. */
export function agentOf(trigger: string | null | undefined): AgentKind {
  return sharedAgentOf(trigger ?? null);
}
