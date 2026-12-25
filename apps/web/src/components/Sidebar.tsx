import type { View } from "../App";
import type { Conversation, Health } from "../types";
import { ActivityIcon, ChatIcon, CloseIcon, DocumentIcon, SettingsIcon } from "./Icons";

interface Props {
  view: View;
  onView: (v: View) => void;
  conversations: Conversation[];
  activeId?: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  health: Health | null;
  onLogout: () => void;
}

export function Sidebar(p: Props) {
  const down = p.health
    ? (["db", "docling", "embed", "rerank"] as const).filter((k) => !p.health![k])
    : ["api"];
  return (
    <aside className="sidebar">
      <div className="brand"><img src="/brand/rag-pilot-logo.svg" alt="RAG Pilot" height={40} /></div>
      <button className="btn btn-primary btn-block" onClick={p.onNew}>+ New chat</button>
      <nav className="tabs">
        <button className={p.view === "chat" ? "tab active" : "tab"} onClick={() => p.onView("chat")}><ChatIcon /> Chat</button>
        <button className={p.view === "documents" ? "tab active" : "tab"} onClick={() => p.onView("documents")}><DocumentIcon /> Documents</button>
        <button className={p.view === "activity" ? "tab active" : "tab"} onClick={() => p.onView("activity")}><ActivityIcon /> Activity</button>
        <button className={p.view === "settings" ? "tab active" : "tab"} onClick={() => p.onView("settings")}><SettingsIcon /> Settings</button>
      </nav>
      <div className="section-title">History</div>
      <ul className="conv-list">
        {p.conversations.map((c) => (
          <li key={c.id} className={c.id === p.activeId ? "conv active" : "conv"} onClick={() => p.onSelect(c.id)} title={c.title}>
            <span className="conv-title">{c.title}</span>
            <button
              className="icon-btn"
              aria-label="Delete chat"
              onClick={(e) => {
                e.stopPropagation();
                if (confirm("Delete this chat?")) p.onDelete(c.id);
              }}
            ><CloseIcon size={16} /></button>
          </li>
        ))}
        {!p.conversations.length && <li className="muted small">No chats yet</li>}
      </ul>
      <div className="sidebar-footer">
        <div className="health" title={down.length ? `Unavailable: ${down.join(", ")}` : "All services are up"}>
          <span className={down.length ? "dot dot-bad" : "dot dot-ok"} />
          {down.length ? `Unavailable: ${down.join(", ")}` : p.health?.llm.model}
        </div>
        <button className="link" onClick={p.onLogout}>Sign out</button>
      </div>
    </aside>
  );
}
