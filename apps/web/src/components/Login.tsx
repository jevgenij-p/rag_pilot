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
      await api.listConversations(); // validates the key
      onLogin();
    } catch {
      clearKey();
      setError("Invalid key. Check API_KEY in the .env file.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand">
          <img src="/brand/rag-pilot-app-icon.svg" alt="" width={64} height={64} />
          <h1>RAG Pilot</h1>
        </div>
        <p className="muted">Answers only from your uploaded documents — with links to the source.</p>
        <label htmlFor="key">API key</label>
        <input id="key" type="password" autoFocus value={key} onChange={(e) => setValue(e.target.value)} placeholder="Paste your access key" />
        {error && <div className="form-error">{error}</div>}
        <button className="btn btn-primary" disabled={!key.trim() || busy}>{busy ? "Checking…" : "Sign in"}</button>
      </form>
    </div>
  );
}
