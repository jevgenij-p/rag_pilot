import type { UiMessage } from "../types";

const STAGE_TEXT = { rewrite: "Уточняю вопрос…", search: "Ищу в документах…", generate: "Формирую ответ…" };

interface Props {
  m: UiMessage;
  activeN?: number;
  onCite: (n: number) => void;
}

/** Текст ответа: маркеры [n] превращаются в кликабельные ссылки на источники. */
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
          <button key={i} className={n === activeN ? "cite active" : "cite"} onClick={() => onCite(n)} title="Показать источник">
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
            <strong>Не найдено в документах</strong>
            <div>{m.content}</div>
            <div className="small muted">Переформулируйте вопрос или загрузите документ, где есть ответ.</div>
          </div>
        ) : m.status === "error" ? (
          <div className="notice notice-error"><strong>Ошибка</strong><div>{m.content}</div></div>
        ) : (
          <>
            {m.content ? <AnswerText text={m.content} activeN={activeN} onCite={onCite} valid={valid} /> : null}
            {m.pending && <div className="stage"><span className="spinner" />{STAGE_TEXT[m.stage ?? "search"]}</div>}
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
            {m.latencyMs !== undefined && <span className="small muted">{(m.latencyMs / 1000).toFixed(1)} с</span>}
          </div>
        )}
      </div>
    </div>
  );
}
