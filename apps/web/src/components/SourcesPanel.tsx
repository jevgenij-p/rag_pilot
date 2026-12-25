import { useEffect, useRef, useState } from "react";
import { openOriginal } from "../api";
import { fileIcon, formatLocator } from "../locator";
import type { Citation, Source } from "../types";
import { CloseIcon } from "./Icons";

interface Props {
  sources: Source[];
  citations: Citation[];
  activeN: number;
  onSelect: (n: number) => void;
  onClose: () => void;
}

/** Highlights the verbatim quote inside the excerpt. */
function Highlighted({ text, quote }: { text: string; quote?: string }) {
  const q = quote?.trim();
  const i = q ? text.indexOf(q) : -1;
  if (!q || i < 0) return <>{text}</>;
  return (<>{text.slice(0, i)}<mark>{q}</mark>{text.slice(i + q.length)}</>);
}

export function SourcesPanel({ sources, citations, activeN, onSelect, onClose }: Props) {
  const [error, setError] = useState("");
  const activeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeN]);
  const cited = new Set(citations.map((c) => c.n));

  return (
    <aside className="sources">
      <div className="sources-head">
        <strong>Sources</strong>
        <button className="icon-btn" onClick={onClose} aria-label="Close"><CloseIcon /></button>
      </div>
      {error && <div className="form-error">{error}</div>}
      {sources.map((s) => {
        const quote = citations.find((c) => c.n === s.n && c.quote)?.quote;
        const active = s.n === activeN;
        return (
          <div key={s.n} ref={active ? activeRef : undefined} className={active ? "source-card active" : "source-card"} onClick={() => onSelect(s.n)}>
            <div className="source-top">
              <span className="num">{s.n}</span>
              <span className="ficon">{fileIcon(s.fileName)}</span>
              <span className="fname" title={s.fileName}>{s.fileName}</span>
              {s.version > 1 && <span className="tag">v{s.version}</span>}
            </div>
            <div className="loc">{formatLocator(s.locator) || "whole document"}</div>
            {s.locator.section && <div className="loc small">§ {s.locator.section}</div>}
            <div className="score" title={`Relevance ${s.score}`}>
              <div className="bar" style={{ width: `${Math.round(s.score * 100)}%` }} />
            </div>
            {!cited.has(s.n) && <div className="small muted">retrieved but not cited in the answer</div>}
            {active && (
              <>
                <div className="excerpt"><Highlighted text={s.text} quote={quote} /></div>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    openOriginal(s.documentId, s.locator.page).catch((err) => setError(String(err.message ?? err)));
                  }}
                >
                  Open original{s.locator.page ? ` (p. ${s.locator.page})` : ""}
                </button>
              </>
            )}
          </div>
        );
      })}
    </aside>
  );
}
