import { useState } from "react";

export function Composer({ busy, onSend, onStop }: { busy: boolean; onSend: (t: string) => void; onStop: () => void }) {
  const [text, setText] = useState("");
  const submit = () => {
    const t = text.trim();
    if (!t || busy) return;
    onSend(t);
    setText("");
  };
  return (
    <div className="composer-wrap">
      <div className="composer">
        <textarea
          rows={1}
          value={text}
          placeholder="Ask a question about your documents…  (Enter to send, Shift+Enter for a new line)"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        {busy ? (
          <button className="btn btn-secondary" onClick={onStop}>Stop</button>
        ) : (
          <button className="btn btn-primary" onClick={submit} disabled={!text.trim()}>Send</button>
        )}
      </div>
      <div className="small muted center">Answers are based only on the uploaded documents. Check important facts against the sources.</div>
    </div>
  );
}
