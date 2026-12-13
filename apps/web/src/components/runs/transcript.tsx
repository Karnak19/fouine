import { Bot, CircleAlert, ScrollText, Terminal, User } from "lucide-react";
import type { TranscriptDelta } from "@/lib/live";
import { cn } from "@/lib/utils";
import { EmptyState, ErrorState } from "@/components/empty-state";

// The opencode session behind a run, rendered as a quiet log: who spoke, what
// they said, which tools ran. The snapshot comes from /reviews/:id/session and
// is kept current by review:transcript deltas (see mergeDelta).

export interface Part {
  id?: string;
  type?: string;
  text?: string;
  tool?: string;
  state?: { status?: string; title?: string; output?: string; error?: string };
}
export interface Message {
  info?: { id?: string; role?: string; modelID?: string };
  parts?: Part[];
}
export interface Session {
  info?: {
    title?: string;
    model?: { id?: string; providerID?: string };
    cost?: number;
    tokens?: { input?: number; output?: number; reasoning?: number };
    time?: { created?: number; updated?: number };
  };
  messages?: Message[];
}

// Merge one delta into the cached session, immutably (react-query compares by
// reference). Returns null when the delta names a message the snapshot doesn't
// have and can't create — the caller then refetches rather than render a hole.
//
// A message-level delta (no `part`) legitimately introduces a new message, so
// it appends a shell. A part-level delta for an unknown message is the "we
// missed frames" case.
export function mergeDelta(session: Session, delta: TranscriptDelta): Session | null {
  const messages = session.messages ?? [];
  const idx = messages.findIndex((m) => m.info?.id === delta.messageId);

  if (!delta.part) {
    if (idx >= 0) return session;
    return {
      ...session,
      messages: [...messages, { info: { id: delta.messageId, role: delta.role }, parts: [] }],
    };
  }
  if (idx < 0) return null;

  const target = messages[idx]!;
  const parts = target.parts ?? [];
  const pIdx = parts.findIndex((p) => p.id === delta.part!.id);
  // Parts are replaced wholesale, not deep-merged: opencode republishes the
  // full accumulated part on each update, so the newest frame is complete.
  const nextParts = pIdx >= 0 ? parts.map((p, i) => (i === pIdx ? delta.part! : p)) : [...parts, delta.part];
  const nextMessages = [...messages];
  nextMessages[idx] = { ...target, parts: nextParts };
  return { ...session, messages: nextMessages };
}

/** The transcript body for every state: no session, loading, error, empty, messages. */
export function Transcript({
  hasSession,
  status,
  session,
  error,
  onRetry,
  retrying,
}: {
  /** The run has a session_id; without one there is nothing to fetch. */
  hasSession: boolean;
  status: string;
  session: Session | undefined;
  error: Error | null;
  onRetry: () => void;
  retrying: boolean;
}) {
  if (!hasSession)
    return (
      <EmptyState
        compact
        framed={false}
        icon={ScrollText}
        title={status === "pending" ? "Waiting for the session to start" : "No transcript"}
        hint={
          status === "pending"
            ? "The transcript streams in here as soon as the agent starts."
            : "This run ended before an opencode session was created."
        }
      />
    );
  if (error)
    return (
      <ErrorState
        framed={false}
        title="Couldn't load the transcript"
        cause={error}
        remedy="Transcripts are read from the opencode server. Check it's running, then retry."
        onRetry={onRetry}
        retrying={retrying}
      />
    );
  if (session == null) return <TranscriptSkeleton />;
  const messages = session.messages ?? [];
  if (messages.length === 0)
    return (
      <EmptyState
        compact
        framed={false}
        icon={ScrollText}
        title="Nothing in this session yet"
        hint={status === "running" ? "Messages stream in here as the agent works." : undefined}
      />
    );
  return (
    <div className="space-y-5 px-gutter py-4">
      {messages.map((m, i) => (
        <MessageView key={m.info?.id ?? `m-${i}`} m={m} />
      ))}
    </div>
  );
}

function TranscriptSkeleton() {
  const bar = "rounded bg-zinc-800/70 animate-pulse motion-reduce:animate-none";
  return (
    <div aria-busy="true" className="space-y-3 px-gutter py-4">
      <p className="text-label text-zinc-500">Loading the transcript from opencode…</p>
      <div className={cn(bar, "h-3 w-20")} />
      <div className={cn(bar, "h-12 w-full")} />
      <div className={cn(bar, "h-7 w-2/3")} />
      <div className={cn(bar, "h-7 w-1/2")} />
    </div>
  );
}

function MessageView({ m }: { m: Message }) {
  const isUser = m.info?.role === "user";
  const parts = (m.parts ?? []).filter((p) => p.type !== "step-start" && p.type !== "step-finish");
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-label font-medium text-zinc-500">
        {isUser ? <User size={12} aria-hidden /> : <Bot size={12} aria-hidden />}
        {isUser ? "Prompt" : "Agent"}
      </div>
      <div className="space-y-1.5">
        {parts.map((p, i) => (
          <PartView key={p.id ?? `${m.info?.id}-p-${i}`} p={p} />
        ))}
      </div>
    </div>
  );
}

const DETAILS = "rounded-md border border-zinc-800/70 bg-zinc-950/60 [&[open]>summary]:border-b [&[open]>summary]:border-zinc-800/70";
const SUMMARY =
  "flex cursor-pointer list-none items-center gap-2 rounded-md px-3 py-1.5 text-label focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden";

function PartView({ p }: { p: Part }) {
  switch (p.type) {
    case "text":
      return (
        <div className="max-h-80 overflow-auto rounded-md border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-row text-zinc-200 whitespace-pre-wrap">
          {p.text}
        </div>
      );
    case "reasoning":
      return (
        <details className={DETAILS}>
          <summary className={cn(SUMMARY, "text-zinc-500")}>Reasoning</summary>
          <pre className="max-h-60 overflow-auto px-3 py-2 font-sans text-label text-zinc-500 whitespace-pre-wrap">{p.text}</pre>
        </details>
      );
    case "tool":
      return (
        <details className={DETAILS}>
          <summary className={SUMMARY}>
            <Terminal size={12} className="shrink-0 text-zinc-500" aria-hidden />
            <span className="shrink-0 font-mono text-zinc-300">{p.tool}</span>
            {p.state?.title && <span className="min-w-0 truncate text-zinc-500">{p.state.title}</span>}
            {p.state?.status && (
              <span className={cn("ml-auto shrink-0", p.state.status === "error" ? "text-red-300" : "text-zinc-500")}>
                {p.state.status}
              </span>
            )}
          </summary>
          {p.state?.output && (
            <pre className="max-h-60 overflow-auto px-3 py-2 font-mono text-label text-zinc-400 whitespace-pre-wrap">
              {p.state.output}
            </pre>
          )}
          {p.state?.error && (
            <pre className="px-3 py-2 font-mono text-label text-red-300 whitespace-pre-wrap">{p.state.error}</pre>
          )}
        </details>
      );
    // A failed assistant turn (finish:"error") — provider auth, rate limit,
    // etc. — or, on OpenCode 2.4, a failed idle row from a run that never
    // reached the model (provider.no-route). A small red line instead of an
    // empty "Agent" bubble (see assessTurnOutcome in
    // apps/server/src/review/opencode.ts).
    case "error":
      return (
        <div className="flex items-start gap-1.5 text-label text-red-300">
          <CircleAlert size={12} className="mt-0.5 shrink-0" aria-hidden />
          <span className="break-words">{p.text}</span>
        </div>
      );
    default:
      return null;
  }
}
