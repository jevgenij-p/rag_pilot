// Мок API для разработки интерфейса без backend: node mock/mock-api.mjs (порт 8080).
// Данные вымышлены. Для скриншотов: /api/__setkey?to=<hash> сохраняет ключ «mock» и открывает нужный экран.
import http from "node:http";

const CONV = "3b1f8c2e-0d6a-4c1e-9a77-5a2f1c9e4b10";
const src = (n, fileName, locator, text, score, documentId) => ({ n, chunkId: 100 + n, documentId, fileName, version: 1, locator, text, score });
const sources = [
  src(1, "Договор_поставки_2026.docx", { page: 7, paragraph: 41, section: "5. Ответственность сторон > 5.2. Неустойка" },
    "За просрочку поставки Поставщик уплачивает Покупателю неустойку в размере 0,1 % от стоимости непоставленного в срок Товара за каждый день просрочки, но не более 10 % от стоимости партии.", 0.94, "d1"),
  src(2, "Реестр_платежей.xlsx", { sheet: "2026", rowStart: 12, rowEnd: 12, cellRange: "A12:F12" },
    "Столбцы: Поставка | Тип | Сумма, руб. | Дата\nПоставка: 418; Тип: Неустойка; Сумма, руб.: 12 400; Дата: 2026-10-14", 0.88, "d2"),
  src(3, "Supply_Agreement_EN.pdf", { page: 4, section: "Liability" },
    "The Supplier shall pay a penalty of 0.1% of the value of undelivered goods per day of delay.", 0.61, "d3"),
];
const messages = [
  { id: "m1", role: "user", content: "Какая неустойка за просрочку поставки и сколько начислено по поставке № 418?", status: null, sources: null, citations: null, latency_ms: null, created_at: "2026-12-06T10:00:00Z" },
  { id: "m2", role: "assistant", content: "За просрочку поставки поставщик уплачивает неустойку 0,1 % от стоимости непоставленного товара за каждый день просрочки, но не более 10 % от стоимости партии [1][3].\nПо поставке № 418 начислена неустойка 12 400 руб. [2]",
    status: "answered", sources, citations: [{ n: 1, quote: "неустойку в размере 0,1 % от стоимости непоставленного в срок Товара за каждый день просрочки, но не более 10 % от стоимости партии" }, { n: 2, quote: "Поставка: 418; Тип: Неустойка; Сумма, руб.: 12 400" }, { n: 3 }], latency_ms: 4200, created_at: "2026-12-06T10:00:05Z" },
  { id: "m3", role: "user", content: "Какой гарантийный срок на серверное оборудование?", status: null, sources: null, citations: null, latency_ms: null, created_at: "2026-12-06T10:01:00Z" },
  { id: "m4", role: "assistant", content: "В загруженных документах информация не найдена.", status: "not_found", sources: [], citations: [], latency_ms: 900, created_at: "2026-12-06T10:01:01Z" },
];
const doc = (id, file_name, status, chunk_count, size_bytes, version = 1, error = null) => ({
  id, file_name, file_type: file_name.split(".").pop(), mime: null, size_bytes, version, status, error, page_count: null, chunk_count,
  created_at: "2026-12-05T15:20:00Z", updated_at: "2026-12-05T15:21:00Z",
  indexing_started_at: status === "processing" ? new Date(Date.now() - 95_000).toISOString() : null,
  index_ms: status === "ready" ? chunk_count * 1400 : null });
const documents = [
  doc("d1", "Договор_поставки_2026.docx", "ready", 48, 182_000, 3),
  doc("d2", "Реестр_платежей.xlsx", "ready", 120, 96_000),
  doc("d3", "Supply_Agreement_EN.pdf", "ready", 35, 1_240_000),
  doc("d4", "Регламент_закупок.pdf", "processing", 0, 3_400_000),
  doc("d5", "Скан_акта_сверки.jpg", "failed", 0, 850_000, 1, "В документе не найден текст (возможно, скан низкого качества)"),
];

const tei = (model_id, max_input_length, max_batch_tokens, max_client_batch_size) => ({
  model_id, model_dtype: "float32", max_input_length, max_batch_tokens, max_batch_requests: 4, max_client_batch_size, auto_truncate: true, version: "1.8.3" });
const defaults = {
  OCR_LANGS: "", CHUNK_MAX_TOKENS: 450, CHUNK_OVERLAP_TOKENS: 60, EMBED_BATCH: 16, DOCLING_TIMEOUT_MS: 3600000, MAX_UPLOAD_MB: 50,
  WORKER_POLL_MS: 2000, RETRIEVE_CANDIDATES: 40, RERANK_TOP_N: 6, MIN_RERANK_SCORE: 0.2, STRICT_CITATIONS: true, QUERY_REWRITE: true,
  LLM_PROVIDER: "anthropic", LLM_MODEL: "claude-opus-5-5", LLM_EFFORT: "low", LLM_MAX_TOKENS: 8000, OPENAI_BASE_URL_SET: false,
  DOCLING_DO_OCR: true, DOCLING_TABLE_MODE: "accurate", RRF_K: 60, FULLTEXT_CONFIG: "simple", TEI_TIMEOUT_MS: 120000 };
// Предупреждение для демонстрации: кандидатов больше, чем принимает rerank за один запрос
const settings = {
  startedAt: "2026-12-06T09:00:00Z",
  values: { ...defaults, OCR_LANGS: "ru,en", RETRIEVE_CANDIDATES: 80 },
  defaults,
  services: { embed: tei("BAAI/bge-m3", 4096, 4096, 32), rerank: tei("BAAI/bge-reranker-v2-m3", 2048, 2048, 64),
    docling: { "docling-serve": "1.43.0", docling: "2.159.0" }, hnswEfSearch: 40 },
  warnings: [
    { code: "rerank_client_batch", key: "RETRIEVE_CANDIDATES", value: 80, limit: 64 },
    { code: "hnsw_ef_search", key: "RETRIEVE_CANDIDATES", value: 80, limit: 40 },
  ],
};

const json = (res, code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  if (p === "/api/__setkey") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end(`<script>localStorage.setItem("rag.apiKey","mock-key-0123456789");location.replace("/${url.searchParams.get("to") ?? ""}")</script>`);
  }
  if (p === "/api/health") return json(res, 200, { ok: true, db: true, docling: true, embed: true, rerank: true, llm: { provider: "anthropic", model: "claude-opus-5-5" } });
  if (p === "/api/conversations") return json(res, 200, { items: [
    { id: CONV, title: "Неустойка по договору поставки", created_at: "", updated_at: "" },
    { id: "a0000000-0000-4000-8000-000000000002", title: "Сроки оплаты по договорам 2026", created_at: "", updated_at: "" },
    { id: "a0000000-0000-4000-8000-000000000003", title: "Who signs purchase orders?", created_at: "", updated_at: "" } ] });
  if (p.startsWith("/api/conversations/") && p.endsWith("/messages")) return json(res, 200, { items: p.includes(CONV) ? messages : [] });
  if (p === "/api/documents" && req.method === "GET") return json(res, 200, { items: documents });
  if (p === "/api/settings") return json(res, 200, settings);
  if (p === "/api/chat" && req.method === "POST") {
    res.writeHead(200, { "content-type": "text/event-stream" });
    const send = (e, d) => res.write(`event: ${e}\ndata: ${JSON.stringify(d)}\n\n`);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    send("meta", { conversationId: CONV });
    send("stage", { type: "stage", stage: "search" }); await wait(600);
    send("sources", { type: "sources", sources });
    send("stage", { type: "stage", stage: "generate" });
    for (const w of messages[1].content.split(" ")) { send("delta", { type: "delta", text: w + " " }); await wait(40); }
    send("done", { result: { status: "answered", answer: messages[1].content, sources, citations: messages[1].citations, searchQuery: "", topScore: 0.94, model: "mock", latencyMs: 2100 } });
    return res.end();
  }
  json(res, 404, { error: "not_found" });
}).listen(8080, () => console.log("mock API: http://localhost:8080"));
