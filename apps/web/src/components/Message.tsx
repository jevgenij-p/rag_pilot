import type { UiMessage } from "../types";

const STAGE_TEXT = { rewrite: "Refining the question…", search: "Searching documents…", generate: "Writing the answer…" };

interface Props {
  m: UiMessage;
  activeN?: number;
  onCite: (n: number) => void;
}

/** Answer text: [n] markers become clickable links to sources. */
function AnswerText({ text, activeN, onCite, valid }: { text: string; activeN?: number; onCite: (n: number) => void; valid: Set<number> }) {
  const parts = text.split(/(\[\d+\])/g);
  return (
    <div className="answer-text">
      {parts.map((p, i) => {
        const m = /^\[(\d+)\]$/.exec(p);
        if (!m) return <span key={i}>{p}</span>;
        const n = Number(m[1]);
        if (!valid.has(n)) return null;
        return (
          <button key={i} className={n === activeN ? "cite active" : "cite"} onClick={() => onCite(n)} title="Show source">
            {n}
          </button>
        );
      })}
    </div>
  );
}

export function Message({ m, activeN, onCite }: Props) {
  if (m.role === "user") return <div className="msg msg-user"><div className="bubble">{m.content}</div></div>;

  const valid = new Set((m.sources ?? []).map((s) => s.n));
  return (
    <div className="msg msg-assistant">
      <div className="avatar">R</div>
      <div className="msg-body">
        {m.status === "not_found" ? (
          <div className="notice notice-warn">
            <strong>Not found in the documents</strong>
            <div>{m.content}</div>
            <div className="small muted">Rephrase the question or upload a document that contains the answer.</div>
          </div>
        ) : m.status === "error" ? (
          <div className="notice notice-error"><strong>Error</strong><div>{m.content}</div></div>
        ) : (
          <>
            {m.content ? <AnswerText text={m.content} activeN={activeN} onCite={onCite} valid={valid} /> : null}
            {m.pending && <div className="stage"><img className="loader" src="/brand/rag-pilot-loader.svg" alt="" width={24} height={24} />{STAGE_TEXT[m.stage ?? "search"]}</div>}
          </>
        )}
        {!m.pending && m.status === "answered" && (
          <div className="msg-meta">
            {(m.citations ?? []).map((c) => {
              const s = m.sources?.find((x) => x.n === c.n);
              return s ? (
                <button key={c.n} className={c.n === activeN ? "source-chip active" : "source-chip"} onClick={() => onCite(c.n)}>
                  <b>[{c.n}]</b> {s.fileName}
                </button>
              ) : null;
            })}
            {m.latencyMs !== undefined && <span className="small muted">{(m.latencyMs / 1000).toFixed(1)} s</span>}
          </div>
        )}
      </div>
    </div>
  );
}
