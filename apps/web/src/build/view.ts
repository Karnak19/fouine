// Which dashboard the build page draws, and whether it is drawn as "a refine
// that came back empty, here is the previous one" (#138). Pure, so the test
// can pin the two conditions down without a stream.
//
// The bug: the warning used to fire whenever the latest assistant message was
// a different OBJECT from the accepted one. useChat hands back a fresh object
// for the same message after a stream finishes, so a first build with no
// refine could be told "the refinement came back with nothing to draw". Now
// messages are compared by id, and the warning needs a refine that was really
// sent: `refineAsked` is set by submit() only when a dashboard was already
// accepted, and cleared when an answer is accepted, stopped or wiped.

interface Identified {
  id: string;
}

export interface BuildView<M extends Identified, C extends { answer: M }> {
  /** The message to draw. */
  showing: M | undefined;
  /** The accepted dashboard to fall back to while (or if) a refine has nothing to draw. */
  fallback: C | null;
}

export function buildView<M extends Identified, C extends { answer: M }>({
  answer,
  committed,
  refineAsked,
}: {
  /** The latest assistant message in the thread. */
  answer: M | undefined;
  committed: C | null;
  /** The refine prompt in flight or last sent, or null when none was. */
  refineAsked: string | null;
}): BuildView<M, C> {
  if (!committed) return { showing: answer, fallback: null };
  // Same message as the accepted one (possibly a newer object for it): draw
  // the newest object, nothing to fall back to.
  if (!answer || answer.id === committed.answer.id) return { showing: answer ?? committed.answer, fallback: null };
  // A different message, and a refine was sent: it is the refine's answer.
  if (refineAsked) return { showing: answer, fallback: committed };
  // A different message nobody asked for: ignore it, keep the accepted one.
  return { showing: committed.answer, fallback: null };
}

/** The prompt to send, or null when there is nothing to send (#138: no empty requests). */
export function promptToSend(text: string, busy: boolean): string | null {
  const prompt = text.trim();
  return prompt && !busy ? prompt : null;
}
