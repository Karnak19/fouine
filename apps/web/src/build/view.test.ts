import { test, expect } from "bun:test";
import { buildView, promptToSend } from "@/build/view";

// #138: "The refinement came back with nothing to draw" appeared after a first
// build with no refine. These pin when the page may fall back and when not.

const first = { id: "a1", v: 1 };
const committed = { answer: first };

test("first build, nothing accepted yet: draw the answer, no fallback", () => {
  expect(buildView({ answer: first, committed: null, refineAsked: null })).toEqual({ showing: first, fallback: null });
});

test("a fresh object for the accepted message is not a refine", () => {
  // useChat returns a new object for the same message once the stream ends.
  const again = { id: "a1", v: 2 };
  const view = buildView({ answer: again, committed, refineAsked: null });
  expect(view.fallback).toBeNull();
  expect(view.showing).toBe(again);
});

test("a different message with no refine sent is ignored", () => {
  const stray = { id: "x9", v: 1 };
  expect(buildView({ answer: stray, committed, refineAsked: null })).toEqual({ showing: first, fallback: null });
});

test("a refine's answer draws with the accepted dashboard as fallback", () => {
  const refined = { id: "a2", v: 1 };
  expect(buildView({ answer: refined, committed, refineAsked: "add a cost chart" })).toEqual({
    showing: refined,
    fallback: committed,
  });
});

test("no answer in the thread keeps the accepted dashboard", () => {
  expect(buildView({ answer: undefined, committed, refineAsked: null })).toEqual({ showing: first, fallback: null });
});

test("empty or whitespace prompts, or a busy page, send nothing", () => {
  expect(promptToSend("", false)).toBeNull();
  expect(promptToSend("   \n ", false)).toBeNull();
  expect(promptToSend("cost per repo", true)).toBeNull();
  expect(promptToSend("  cost per repo \n", false)).toBe("cost per repo");
});
