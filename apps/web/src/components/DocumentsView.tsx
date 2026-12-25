import { useCallback, useEffect, useRef, useState } from "react";
import { api, openOriginal, type UploadItem } from "../api";
import { fileIcon, formatDuration, formatSize } from "../locator";
import type { DocStatus, DocumentInfo } from "../types";
import { ReindexIcon, TrashIcon, UploadIcon } from "./Icons";

const ACCEPT = ".pdf,.docx,.pptx,.xlsx,.csv,.txt,.md,.html,.htm,.png,.jpg,.jpeg,.tif,.tiff,.bmp,.webp";
const STATUS: Record<DocStatus, { text: string; cls: string }> = {
  queued: { text: "Queued", cls: "st-wait" },
  processing: { text: "Indexing…", cls: "st-wait" },
  ready: { text: "Ready", cls: "st-ok" },
  failed: { text: "Failed", cls: "st-bad" },
  superseded: { text: "Old version", cls: "st-muted" },
  deleted: { text: "Deleted", cls: "st-muted" },
};

/** Ready — duration of the successful indexing; processing — elapsed time so far (the list refreshes every 3 s). */
function indexTime(d: DocumentInfo) {
  if (d.status === "processing" && d.indexing_started_at) {
    return <span className="muted">{formatDuration(Date.now() - Date.parse(d.indexing_started_at))}…</span>;
  }
  return d.index_ms !== null ? formatDuration(d.index_ms) : "—";
}

export function DocumentsView() {
  const [docs, setDocs] = useState<DocumentInfo[]>([]);
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [report, setReport] = useState<UploadItem[]>([]);
  const [filter, setFilter] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(() => api.listDocuments().then(setDocs).catch(() => {}), []);
  useEffect(() => {
    load();
  }, [load]);
  // Refresh the list while some documents are still processing
  useEffect(() => {
    if (!docs.some((d) => d.status === "queued" || d.status === "processing")) return;
    const t = setTimeout(load, 3000);
    return () => clearTimeout(t);
  }, [docs, load]);

  const upload = async (files: File[]) => {
    if (!files.length) return;
    setUploading(true);
    try {
      setReport(await api.upload(files));
      await load();
    } catch (e) {
      setReport([{ fileName: "—", error: e instanceof Error ? e.message : String(e) }]);
    } finally {
      setUploading(false);
    }
  };

  const shown = docs.filter((d) => d.file_name.toLowerCase().includes(filter.toLowerCase()));
  const ready = docs.filter((d) => d.status === "ready");

  return (
    <main className="docs">
      <header className="docs-head">
        <div>
          <h2>Documents</h2>
          <div className="muted small">
            Ready for search: {ready.length} · chunks: {ready.reduce((s, d) => s + d.chunk_count, 0)}
          </div>
        </div>
        <input className="search" placeholder="Filter by name…" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </header>

      <div
        className={drag ? "dropzone drag" : "dropzone"}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          upload([...e.dataTransfer.files]);
        }}
        onClick={() => input.current?.click()}
      >
        <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={(e) => upload([...(e.target.files ?? [])])} />
        <div className="drop-icon"><UploadIcon size={28} /></div>
        <div><strong>{uploading ? "Uploading…" : "Drop files here or click to browse"}</strong></div>
        <div className="small muted">PDF, DOCX, PPTX, XLSX, CSV, TXT, MD, HTML, images (OCR) · any language</div>
      </div>

      {report.length > 0 && (
        <ul className="report">
          {report.map((r, i) => (
            <li key={i} className={r.error ? "st-bad" : r.duplicate ? "st-muted" : "st-ok"}>
              {r.fileName}: {r.error ?? (r.duplicate ? "already uploaded (duplicate)" : "accepted, indexing")}
            </li>
          ))}
        </ul>
      )}

      <table className="table">
        <thead>
          <tr>
            <th>Document</th><th title="Version">Ver.</th><th>Status</th><th>Chunks</th><th>Size</th>
            <th title="Indexing time of the last successful run">Indexed in</th><th>Uploaded</th><th />
          </tr>
        </thead>
        <tbody>
          {shown.map((d) => (
            <tr key={d.id}>
              <td>
                <span className="ficon">{fileIcon(d.file_name)}</span>{" "}
                <button className="link" onClick={() => openOriginal(d.id)}>{d.file_name}</button>
                {d.error && <div className="small st-bad" title={d.error}>{d.error.slice(0, 120)}</div>}
              </td>
              <td>v{d.version}</td>
              <td><span className={`status ${STATUS[d.status].cls}`}>{STATUS[d.status].text}</span></td>
              <td>{d.chunk_count || "—"}</td>
              <td className="nowrap">{formatSize(d.size_bytes)}</td>
              <td className="nowrap">{indexTime(d)}</td>
              <td className="nowrap">{new Date(d.created_at).toLocaleString("en-GB")}</td>
              <td className="actions">
                {(d.status === "ready" || d.status === "failed") && (
                  <button className="icon-btn" title="Reindex" aria-label="Reindex" onClick={() => api.reindex(d.id).then(load)}><ReindexIcon size={17} /></button>
                )}
                <button
                  className="icon-btn"
                  title="Delete"
                  aria-label="Delete"
                  onClick={() => confirm(`Delete “${d.file_name}” and all its chunks?`) && api.deleteDocument(d.id).then(load)}
                ><TrashIcon size={17} /></button>
              </td>
            </tr>
          ))}
          {!shown.length && (
            <tr><td colSpan={8} className="muted center">No documents yet — upload your first files.</td></tr>
          )}
        </tbody>
      </table>
    </main>
  );
}
