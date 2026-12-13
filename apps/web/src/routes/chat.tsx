import * as React from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { AssistantRuntimeProvider, AuiConfig, Suggestions, Tools, useAui } from "@assistant-ui/react";
import { AssistantChatTransport, useChatRuntime } from "@assistant-ui/react-ai-sdk";
import { Thread } from "@/components/assistant-ui/thread";
import { chatToolkit } from "@/components/assistant-ui/toolkit";
import { PageHeader } from "@/components/page-header";

// Questions the query_stats / render_chart tools answer from the reviews and
// findings tables (see SCHEMA_DOC in apps/server/src/chat/prompt.ts), each one
// something no single Stats panel already shows.
const SUGGESTIONS = [
  "Which repo cost the most in the last 7 days?",
  "Failure rate per model over the last 30 days",
  "Which files attract the most blocking findings?",
  "The five slowest reviews this week, with their PRs",
];

// Config is plain data, so it is built once rather than per render.
const CHAT_CONFIG = AuiConfig({ suggestions: Suggestions(SUGGESTIONS) });

// Full-height route (FULL_HEIGHT_ROUTES in components/shell.tsx): the header
// stays put, the thread viewport scrolls inside and the composer sticks to its
// bottom, so every box down to the thread must stay flex-1/min-h-0.
export default function ChatPage() {
  const runtime = useChatRuntime({
    transport: new AssistantChatTransport({ api: "/api/chat" }),
  });

  // `?q=` is a question handed over by the palette ("Ask fouine: …"). Send it
  // once, then drop it from the URL (replace) so a reload doesn't resend. The
  // ref guards StrictMode's double effect run; it resets once the param is
  // gone, so asking again from the palette while already here still sends.
  const { q } = useSearch({ strict: false }) as { q?: string };
  const navigate = useNavigate();
  const sent = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!q) {
      sent.current = null;
      return;
    }
    if (sent.current === q) return;
    sent.current = q;
    runtime.thread.append(q);
    void navigate({ to: "/chat", search: {}, replace: true });
  }, [q, runtime, navigate]);

  // The tool renderers, registered by name so the thread draws a query and a
  // chart instead of the generic tool fallback. `aui` and `config` are separate
  // props on the provider — the client carries the tools scope, the config the
  // suggestions — and neither replaces the other.
  const aui = useAui({ tools: Tools({ toolkit: chatToolkit }) });

  return (
    <AssistantRuntimeProvider runtime={runtime} aui={aui} config={CHAT_CONFIG}>
      <div className="flex min-h-0 flex-1 flex-col gap-6">
        <PageHeader
          className="shrink-0"
          title="Ask"
          meta="Answers come from read-only SQL over fouine's database. The query sits under each one."
        />
        <div className="min-h-0 w-full min-w-0 flex-1">
          <Thread />
        </div>
      </div>
    </AssistantRuntimeProvider>
  );
}
