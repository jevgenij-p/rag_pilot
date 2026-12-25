import { useEffect, useRef, useState } from "react";
import { AuthError, api, streamChat } from "../api";
import type { UiMessage } from "../types";
import { Composer } from "./Composer";
import { Message } from "./Message";
import { SourcesPanel } from "./SourcesPanel";

interface Props {
  conversationId?: string;
  onConversationCreated: (id: string) => void;
  onGoToDocuments: () => void;
}

const EXAMPLES = [
  "What delivery deadline does the contract specify?",
  "List the main obligations of the parties",
  "What penalties apply for late payment?",
];

export function ChatView({ conversationId, onConversationCreated, onGoToDocuments }: Props) {
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<{ id: string; n: number } | null>(null);
  const convRef = useRef(conversationId);
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!conversationId) return;
    api.messages(conversationId).then((items) => {
      const ms: UiMessage[] = items.map((m) => ({
        id: m.id, role: m.role, content: m.content, status: m.status ?? undefined,
        sources: m.sources ?? undefined, citations: m.citations ?? undefined, latencyMs: m.latency_ms ?? undefined,
      }));
      setMessages(ms);
      // Show the sources of the last answer
      const last = [...ms].reverse().find((m) => m.status === "answered" && m.citations?.length);
      if (last) setSelected({ id: last.id, n: last.citations![0]!.n });
    });
  }, [conversationId]);

  useEffect(() => {
    // A block, not an expression: in newer browsers scrollIntoView returns a Promise that React would treat as a cleanup
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const patchLast = (fn: (m: UiMessage) => UiMessage) =>
    setMessages((ms) => ms.map((m, i) => (i === ms.length - 1 ? fn(m) : m)));

  const send = async (text: string) => {
    const assistantId = crypto.randomUUID();
    setMessages((ms) => [
      ...ms,
      { id: crypto.randomUUID(), role: "user", content: text },
      { id: assistantId, role: "assistant", content: "", pending: true, stage: "search" },
    ]);
    setBusy(true);
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      await streamChat(
        { conversationId: convRef.current, message: text },
        {
          onMeta: ({ conversationId: id }) => {
            if (!convRef.current) {
              convRef.current = id;
              onConversationCreated(id);
            }
          },
          onStage: (stage) => patchLast((m) => ({ ...m, stage })),
          onSources: (sources) => patchLast((m) => ({ ...m, sources })),
          onDelta: (t) => patchLast((m) => ({ ...m, content: m.content + t })),
          onDone: (r) => {
            patchLast((m) => ({ ...m, pending: false, content: r.answer, status: r.status, sources: r.sources, citations: r.citations, latencyMs: r.latencyMs }));
            const first = r.citations[0];
            if (r.status === "answered" && first) setSelected({ id: assistantId, n: first.n });
          },
          onError: (msg) => patchLast((m) => ({ ...m, pending: false, status: "error", content: msg })),
        },
        ac.signal,
      );
    } catch (e) {
      if (e instanceof AuthError) location.reload();
      const msg = ac.signal.aborted ? "Request stopped" : e instanceof Error ? e.message : String(e);
      patchLast((m) => ({ ...m, pending: false, status: "error", content: msg }));
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const selMsg = selected ? messages.find((m) => m.id === selected.id) : undefined;

  return (
    <div className="chat-layout">
      <main className="chat">
        <div className="messages">
          {!messages.length && (
            <div className="empty">
              <img className="empty-icon" src="/brand/rag-pilot-icon.svg" alt="" width={56} height={56} />
              <h1>Ask about your documents</h1>
              <p className="muted">
                Answers are built only from the uploaded files and link to the document and the exact part.
                If the answer isn’t there, the system will honestly say “not found”.
              </p>
              <div className="examples">
                {EXAMPLES.map((e) => (
                  <button key={e} className="example" onClick={() => send(e)}>{e}</button>
                ))}
              </div>
              <button className="link" onClick={onGoToDocuments}>Upload documents →</button>
            </div>
          )}
          {messages.map((m) => (
            <Message
              key={m.id}
              m={m}
              activeN={selected?.id === m.id ? selected.n : undefined}
              onCite={(n) => setSelected({ id: m.id, n })}
            />
          ))}
          <div ref={endRef} />
        </div>
        <Composer busy={busy} onSend={send} onStop={() => abortRef.current?.abort()} />
      </main>
      {selMsg?.sources?.length ? (
        <SourcesPanel
          sources={selMsg.sources}
          citations={selMsg.citations ?? []}
          activeN={selected!.n}
          onSelect={(n) => setSelected({ id: selMsg.id, n })}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </div>
  );
}
