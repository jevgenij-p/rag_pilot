import { useCallback, useEffect, useRef, useState } from "react";
import { api, openOriginal, type UploadItem } from "../api";
import { fileIcon, formatSize } from "../locator";
import type { DocStatus, DocumentInfo } from "../types";

const ACCEPT = ".pdf,.docx,.pptx,.xlsx,.csv,.txt,.md,.html,.htm,.png,.jpg,.jpeg,.tif,.tiff,.bmp,.webp";
const STATUS: Record<DocStatus, { text: string; cls: string }> = {
  queued: { text: "В очереди", cls: "st-wait" },
  processing: { text: "Индексация…", cls: "st-wait" },
  ready: { text: "Готов", cls: "st-ok" },
  failed: { text: "Ошибка", cls: "st-bad" },
  superseded: { text: "Старая версия", cls: "st-muted" },
  deleted: { text: "Удалён", cls: "st-muted" },
};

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
  // Пока есть документы в обработке — обновляем список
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
          <h2>Документы</h2>
          <div className="muted small">
            Готово к поиску: {ready.length} · фрагментов: {ready.reduce((s, d) => s + d.chunk_count, 0)}
          </div>
        </div>
        <input className="search" placeholder="Фильтр по имени…" value={filter} onChange={(e) => setFilter(e.target.value)} />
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
        <div className="drop-icon">⬆</div>
        <div><strong>{uploading ? "Загрузка…" : "Перетащите файлы сюда или нажмите для выбора"}</strong></div>
        <div className="small muted">PDF, DOCX, PPTX, XLSX, CSV, TXT, MD, HTML, изображения (OCR) · любой язык</div>
      </div>

      {report.length > 0 && (
        <ul className="report">
          {report.map((r, i) => (
            <li key={i} className={r.error ? "st-bad" : r.duplicate ? "st-muted" : "st-ok"}>
              {r.fileName}: {r.error ?? (r.duplicate ? "уже загружен (дубликат)" : "принят, индексируется")}
            </li>
          ))}
        </ul>
      )}

      <table className="table">
        <thead>
          <tr><th>Документ</th><th>Версия</th><th>Статус</th><th>Фрагменты</th><th>Размер</th><th>Загружен</th><th /></tr>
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
              <td>{formatSize(d.size_bytes)}</td>
              <td>{new Date(d.created_at).toLocaleString("ru-RU")}</td>
              <td className="actions">
                {(d.status === "ready" || d.status === "failed") && (
                  <button className="icon-btn" title="Переиндексировать" onClick={() => api.reindex(d.id).then(load)}>↻</button>
                )}
                <button
                  className="icon-btn"
                  title="Удалить"
                  onClick={() => confirm(`Удалить «${d.file_name}» и все его фрагменты?`) && api.deleteDocument(d.id).then(load)}
                >🗑</button>
              </td>
            </tr>
          ))}
          {!shown.length && (
            <tr><td colSpan={7} className="muted center">Документов нет — загрузите первые файлы.</td></tr>
          )}
        </tbody>
      </table>
    </main>
  );
}
