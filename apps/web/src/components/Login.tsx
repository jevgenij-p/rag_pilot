import { useState } from "react";
import { api, clearKey, setKey } from "../api";

export function Login({ onLogin }: { onLogin: () => void }) {
  const [key, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setKey(key.trim());
    try {
      await api.listConversations(); // проверка ключа
      onLogin();
    } catch {
      clearKey();
      setError("Ключ не подошёл. Проверьте API_KEY в файле .env.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="brand brand-lg"><span className="logo">R</span> RAG Pilot</div>
        <p className="muted">Ответы только по загруженным документам — со ссылками на источник.</p>
        <label htmlFor="key">API-ключ</label>
        <input id="key" type="password" autoFocus value={key} onChange={(e) => setValue(e.target.value)} placeholder="Вставьте ключ доступа" />
        {error && <div className="form-error">{error}</div>}
        <button className="btn btn-primary" disabled={!key.trim() || busy}>{busy ? "Проверка…" : "Войти"}</button>
      </form>
    </div>
  );
}
