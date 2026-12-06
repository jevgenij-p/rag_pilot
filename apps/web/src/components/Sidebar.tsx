import type { View } from "../App";
import type { Conversation, Health } from "../types";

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
      <div className="brand"><span className="logo">R</span> RAG Pilot</div>
      <button className="btn btn-primary btn-block" onClick={p.onNew}>+ Новый диалог</button>
      <nav className="tabs">
        <button className={p.view === "chat" ? "tab active" : "tab"} onClick={() => p.onView("chat")}>💬 Чат</button>
        <button className={p.view === "documents" ? "tab active" : "tab"} onClick={() => p.onView("documents")}>📄 Документы</button>
      </nav>
      <div className="section-title">История</div>
      <ul className="conv-list">
        {p.conversations.map((c) => (
          <li key={c.id} className={c.id === p.activeId ? "conv active" : "conv"} onClick={() => p.onSelect(c.id)} title={c.title}>
            <span className="conv-title">{c.title}</span>
            <button
              className="icon-btn"
              aria-label="Удалить диалог"
              onClick={(e) => {
                e.stopPropagation();
                if (confirm("Удалить диалог?")) p.onDelete(c.id);
              }}
            >×</button>
          </li>
        ))}
        {!p.conversations.length && <li className="muted small">Диалогов пока нет</li>}
      </ul>
      <div className="sidebar-footer">
        <div className="health" title={down.length ? `Недоступно: ${down.join(", ")}` : "Все сервисы работают"}>
          <span className={down.length ? "dot dot-bad" : "dot dot-ok"} />
          {down.length ? `Недоступно: ${down.join(", ")}` : p.health?.llm.model}
        </div>
        <button className="link" onClick={p.onLogout}>Выйти</button>
      </div>
    </aside>
  );
}
