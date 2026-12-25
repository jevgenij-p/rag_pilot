import type { ActivityLevel, ActivityResponse, AnswerResult, Conversation, DocumentInfo, Health, SettingsResponse, Source, Stage, StoredMessage } from "./types";

const KEY = "rag.apiKey";
export const getKey = () => localStorage.getItem(KEY);
export const setKey = (k: string) => localStorage.setItem(KEY, k);
export const clearKey = () => localStorage.removeItem(KEY);

export class AuthError extends Error {}

function headers(extra?: HeadersInit): Headers {
  const h = new Headers(extra);
  const k = getKey();
  if (k) h.set("Authorization", `Bearer ${k}`);
  return h;
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { ...init, headers: headers(init.headers) });
  if (res.status === 401) {
    clearKey();
    throw new AuthError("Invalid API key");
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(body.message ?? `Error ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export interface UploadItem {
  fileName: string; duplicate?: boolean; document?: DocumentInfo; error?: string;
}

export const api = {
  health: () => req<Health>("/api/health"),
  listDocuments: () => req<{ items: DocumentInfo[] }>("/api/documents").then((r) => r.items),
  upload: (files: File[]) => {
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f, f.name));
    return req<{ items: UploadItem[] }>("/api/documents", { method: "POST", body: fd }).then((r) => r.items);
  },
  deleteDocument: (id: string) => req<void>(`/api/documents/${id}`, { method: "DELETE" }),
  reindex: (id: string) => req<unknown>(`/api/documents/${id}/reindex`, { method: "POST" }),
  listConversations: () => req<{ items: Conversation[] }>("/api/conversations").then((r) => r.items),
  messages: (id: string) => req<{ items: StoredMessage[] }>(`/api/conversations/${id}/messages`).then((r) => r.items),
  deleteConversation: (id: string) => req<void>(`/api/conversations/${id}`, { method: "DELETE" }),
  query: (question: string) => req<AnswerResult>("/api/query", json({ question })),
  settings: () => req<SettingsResponse>("/api/settings"),
  activity: (limit: number, minLevel: ActivityLevel) =>
    req<ActivityResponse>(`/api/activity?limit=${limit}&minLevel=${minLevel}`),
};

/** Opens the original in a new tab (the key is sent in a header, not in the URL). */
export async function openOriginal(documentId: string, page?: number): Promise<void> {
  const win = window.open("", "_blank");
  const res = await fetch(`/api/documents/${documentId}/file`, { headers: headers() });
  if (!res.ok) {
    win?.close();
    throw new Error(`Could not open the file (${res.status})`);
  }
  const url = URL.createObjectURL(await res.blob());
  const target = page ? `${url}#page=${page}` : url;
  if (win) win.location.href = target;
  else window.open(target, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface ChatHandlers {
  onMeta: (m: { conversationId: string }) => void;
  onStage: (s: Stage) => void;
  onSources: (s: Source[]) => void;
  onDelta: (t: string) => void;
  onDone: (r: AnswerResult) => void;
  onError: (msg: string) => void;
}

/** POST /api/chat and parsing of the Server-Sent Events stream. */
export async function streamChat(body: { conversationId?: string; message: string }, h: ChatHandlers, signal?: AbortSignal) {
  const res = await fetch("/api/chat", { ...json(body), headers: headers({ "content-type": "application/json" }), signal });
  if (res.status === 401) {
    clearKey();
    throw new AuthError("Invalid API key");
  }
  if (!res.ok || !res.body) {
    const b = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(b.message ?? `Error ${res.status}`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const raw = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const event = /^event: (.*)$/m.exec(raw)?.[1];
      const data = /^data: (.*)$/m.exec(raw)?.[1];
      if (!event || !data) continue;
      const p = JSON.parse(data);
      if (event === "meta") h.onMeta(p);
      else if (event === "stage") h.onStage(p.stage);
      else if (event === "sources") h.onSources(p.sources);
      else if (event === "delta") h.onDelta(p.text);
      else if (event === "done") h.onDone(p.result);
      else if (event === "error") h.onError(p.message);
    }
  }
}
