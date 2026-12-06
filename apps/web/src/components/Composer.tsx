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
          placeholder="Задайте вопрос по документам…  (Enter — отправить, Shift+Enter — новая строка)"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        {busy ? (
          <button className="btn btn-secondary" onClick={onStop}>Стоп</button>
        ) : (
          <button className="btn btn-primary" onClick={submit} disabled={!text.trim()}>Отправить</button>
        )}
      </div>
      <div className="small muted center">Ответы основаны только на загруженных документах. Проверяйте важные факты по ссылкам.</div>
    </div>
  );
}
