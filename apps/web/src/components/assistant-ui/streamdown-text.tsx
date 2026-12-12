"use client";

import { StreamdownTextPrimitive } from "@assistant-ui/react-streamdown";
import { code } from "@streamdown/code";
import { memo } from "react";

// Streamdown + shiki, the same pair the old ai-elements chat rendered with, so
// answers keep their tables and their highlighted SQL. Themes match what
// code-block.tsx used before: one-light / one-dark-pro.
//
// Sized down to the dashboard's own scale through Streamdown's data-streamdown
// hooks (same approach as components/markdown.tsx): headings are a step or two
// above body, not the 20–24px document headings Streamdown ships with, inline
// code is a quiet chip, and tables read as data — tabular numbers, hairlines.
const PROSE = [
  "text-body leading-relaxed text-zinc-200",
  "[&_[data-streamdown=heading-1]]:mt-5 [&_[data-streamdown=heading-1]]:mb-2 [&_[data-streamdown=heading-1]]:text-title [&_[data-streamdown=heading-1]]:font-semibold",
  "[&_[data-streamdown=heading-2]]:mt-5 [&_[data-streamdown=heading-2]]:mb-1.5 [&_[data-streamdown=heading-2]]:text-body [&_[data-streamdown=heading-2]]:font-semibold [&_[data-streamdown=heading-2]]:text-zinc-100",
  "[&_[data-streamdown=heading-3]]:mt-4 [&_[data-streamdown=heading-3]]:mb-1 [&_[data-streamdown=heading-3]]:text-body [&_[data-streamdown=heading-3]]:font-medium",
  "[&_[data-streamdown=inline-code]]:rounded [&_[data-streamdown=inline-code]]:bg-zinc-800/70 [&_[data-streamdown=inline-code]]:px-1 [&_[data-streamdown=inline-code]]:py-0 [&_[data-streamdown=inline-code]]:font-mono [&_[data-streamdown=inline-code]]:text-[0.85em] [&_[data-streamdown=inline-code]]:text-zinc-200",
  "[&_[data-streamdown=strong]]:font-semibold [&_[data-streamdown=strong]]:text-zinc-100",
  "[&_[data-streamdown=link]]:text-ember-300 [&_[data-streamdown=link]]:underline-offset-2",
  "[&_table]:tabular-nums [&_table]:text-row [&_th]:text-meta [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-zinc-500",
].join(" ");

const StreamdownTextImpl = () => (
  <StreamdownTextPrimitive
    plugins={{ code }}
    shikiTheme={["one-light", "one-dark-pro"]}
    containerClassName={PROSE}
  />
);

export const StreamdownText = memo(StreamdownTextImpl);
