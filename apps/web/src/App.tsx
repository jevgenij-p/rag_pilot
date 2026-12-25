import { useCallback, useEffect, useState } from "react";
import { api, clearKey, getKey } from "./api";
import { ActivityView } from "./components/ActivityView";
import { ChatView } from "./components/ChatView";
import { DocumentsView } from "./components/DocumentsView";
import { Login } from "./components/Login";
import { SettingsView } from "./components/SettingsView";
import { Sidebar } from "./components/Sidebar";
import type { Conversation, Health } from "./types";

export type View = "chat" | "documents" | "activity" | "settings";

/** Browser address: #/documents, #/activity, #/settings or #/c/<conversation id> — links can be shared. */
function readHash(): { view: View; id?: string } {
  const h = location.hash;
  if (h.startsWith("#/documents")) return { view: "documents" };
  if (h.startsWith("#/activity")) return { view: "activity" };
  if (h.startsWith("#/settings")) return { view: "settings" };
  const m = /^#\/c\/([0-9a-f-]{36})/.exec(h);
  return { view: "chat", id: m?.[1] };
}

export function App() {
  const initial = readHash();
  const [authed, setAuthed] = useState(!!getKey());
  const [view, setView] = useState<View>(initial.view);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(initial.id);

  useEffect(() => {
    const target = view !== "chat" ? `#/${view}` : conversationId ? `#/c/${conversationId}` : "#/";
    if (location.hash !== target) history.replaceState(null, "", target);
  }, [view, conversationId]);
  const [health, setHealth] = useState<Health | null>(null);

  const refreshConversations = useCallback(() => {
    api.listConversations().then(setConversations).catch(() => setAuthed(!!getKey()));
  }, []);

  useEffect(() => {
    if (!authed) return;
    refreshConversations();
    const tick = () => api.health().then(setHealth).catch(() => setHealth(null));
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, [authed, refreshConversations]);

  if (!authed) return <Login onLogin={() => setAuthed(true)} />;

  return (
    <div className="app">
      <Sidebar
        view={view}
        onView={setView}
        conversations={conversations}
        activeId={conversationId}
        onSelect={(id) => {
          setConversationId(id);
          setView("chat");
        }}
        onNew={() => {
          setConversationId(undefined);
          setView("chat");
        }}
        onDelete={async (id) => {
          await api.deleteConversation(id);
          if (id === conversationId) setConversationId(undefined);
          refreshConversations();
        }}
        health={health}
        onLogout={() => {
          clearKey();
          setAuthed(false);
        }}
      />
      {view === "chat" ? (
        <ChatView
          key={conversationId ?? "new"}
          conversationId={conversationId}
          onConversationCreated={(id) => {
            setConversationId(id);
            refreshConversations();
          }}
          onGoToDocuments={() => setView("documents")}
        />
      ) : view === "documents" ? (
        <DocumentsView />
      ) : view === "activity" ? (
        <ActivityView
          onOpenConversation={(id) => {
            setConversationId(id);
            setView("chat");
          }}
        />
      ) : (
        <SettingsView />
      )}
    </div>
  );
}
