import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { formatDuration } from "../locator";
import type { ActivityEvent, ActivityLevel, ActivityResponse } from "../types";

const REFRESH_MS = 3000;
const LEVEL: Record<ActivityLevel, { text: string; cls: string }> = {
  info: { text: "Info", cls: "st-muted" },
  warn: { text: "Warning", cls: "st-wait" },
  error: { text: "Error", cls: "st-bad" },
};
const SOURCE = { api: "API", worker: "Worker" } as const;

function when(iso: string): string {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString("en-GB")
    : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** What the indexing worker is doing right now (from its heartbeat row). */
function WorkerStatusLine({ data }: { data: ActivityResponse }) {
  const now = Date.parse(data.serverTime);
  const alive = data.workers.filter((w) => w.alive);
  if (!data.workers.length) {
    return (
      <div className="activity-status">
        <span className="dot dot-bad" />
        <div>
          <strong>Indexing worker has not been started</strong>
          <div className="small muted">Uploaded documents stay queued until the worker runs.</div>
        </div>
      </div>
    );
  }
  if (!alive.length) {
    const last = Math.max(...data.workers.map((w) => Date.parse(w.heartbeatAt)));
    return (
      <div className="activity-status">
        <span className="dot dot-bad" />
        <div>
          <strong>Indexing worker is not responding</strong>
          <div className="small muted">Last seen {formatDuration(now - last)} ago. Uploaded documents stay queued until it is restarted.</div>
        </div>
      </div>
    );
  }
  return (
    <>
      {alive.map((w) => (
        <div key={w.workerId} className="activity-status">
          <span className={w.activity ? "dot dot-busy" : "dot dot-ok"} />
          <div>
            <strong>{w.activity ?? "Indexing worker is idle"}</strong>
            {w.activity && w.activityStartedAt && <span className="muted"> · {formatDuration(now - Date.parse(w.activityStartedAt))}</span>}
            <div className="small muted">
              Worker <span className="mono">{w.workerId}</span> · running for {formatDuration(now - Date.parse(w.startedAt))}
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

function EventRow({ e, onOpenConversation }: { e: ActivityEvent; onOpenConversation: (id: string) => void }) {
  return (
    <tr className={e.level === "info" ? undefined : `row-${e.level}`}>
      <td className="nowrap small">{when(e.createdAt)}</td>
      <td className="nowrap"><span className={`status ${LEVEL[e.level].cls}`}>{LEVEL[e.level].text}</span></td>
      <td className="nowrap small muted">{SOURCE[e.source]}</td>
      <td>
        {e.message}
        {e.conversationId && (
          <> <button className="link small" onClick={() => onOpenConversation(e.conversationId!)}>Open chat</button></>
        )}
      </td>
    </tr>
  );
}

export function ActivityView({ onOpenConversation }: { onOpenConversation: (id: string) => void }) {
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(50);
  const [minLevel, setMinLevel] = useState<ActivityLevel>("info");
  const [auto, setAuto] = useState(true);

  const load = useCallback(
    () =>
      api.activity(limit, minLevel).then(
        (d) => {
          setData(d);
          setError(null);
        },
        (e) => setError(e instanceof Error ? e.message : String(e)),
      ),
    [limit, minLevel],
  );
  useEffect(() => {
    load();
  }, [load]);
  // Live refresh while the tab is visible
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [auto, load]);

  return (
    <main className="docs">
      <div className="docs-head">
        <div>
          <h2>Activity</h2>
          <div className="muted small">What the system is doing: indexing progress, uploads, questions and errors. Newest first.</div>
        </div>
        <div className="controls">
          <select value={minLevel} onChange={(e) => setMinLevel(e.target.value as ActivityLevel)} aria-label="Level">
            <option value="info">All messages</option>
            <option value="warn">Warnings and errors</option>
            <option value="error">Errors only</option>
          </select>
          <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} aria-label="Number of messages">
            <option value={20}>Last 20</option>
            <option value={50}>Last 50</option>
          </select>
          <label className="small nowrap">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto-refresh
          </label>
          <button className="btn btn-secondary btn-sm" onClick={load}>Refresh</button>
        </div>
      </div>

      {error && <div className="notice notice-error"><strong>Error</strong><div>{error}</div></div>}
      {data && <WorkerStatusLine data={data} />}

      {data && (
        <table className="table">
          <thead>
            <tr><th>Time</th><th>Level</th><th>Source</th><th>Message</th></tr>
          </thead>
          <tbody>
            {data.events.map((e) => <EventRow key={e.id} e={e} onOpenConversation={onOpenConversation} />)}
            {!data.events.length && (
              <tr><td colSpan={4} className="center muted">No messages yet</td></tr>
            )}
          </tbody>
        </table>
      )}
    </main>
  );
}
