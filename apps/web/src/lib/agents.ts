// The four agents and how a run's raw `trigger` rolls up into one of them.
// refine/implement/improve are their own agents; everything else (opened, push,
// reopened, /fouine, retry, ready_for_review) is review work.
// Shared by the agent chip and any screen that groups runs by agent.

export type AgentKey = "reviewer" | "improver" | "refiner" | "implementer";

export const AGENTS: Record<AgentKey, { name: string; description: string }> = {
  reviewer: {
    name: "Reviewer",
    description: "Reviews pull requests when they open, change, or get a /fouine comment.",
  },
  improver: {
    name: "Improver",
    description: "Revisits repos on its own schedule and follows up on past reviews.",
  },
  refiner: {
    name: "Refiner",
    description: "Tidies newly opened issues so they are clear enough to build from.",
  },
  implementer: {
    name: "Implementer",
    description: "Implements issues carrying the ready label and opens a pull request.",
  },
};

export function agentOf(trigger: string | null | undefined): AgentKey {
  if (trigger === "refine") return "refiner";
  if (trigger === "implement") return "implementer";
  if (trigger === "improve") return "improver";
  return "reviewer";
}
