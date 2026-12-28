import { readFile } from "node:fs/promises";
import { config, ocrLangs } from "../config.js";
import type { Block, FileType, Locator, ParsedDocument, TableRow } from "../types.js";

/** Minimal DoclingDocument (json_content) shape needed for traversal. */
interface Ref { $ref: string }
interface Prov { page_no?: number }
interface DocItem {
  self_ref?: string;
  label?: string;
  text?: string;
  level?: number;
  /** "furniture": page headers/footers, e.g. DOCX headers and footers, which come with the plain "text" label */
  content_layer?: string;
  prov?: Prov[];
  children?: Ref[];
  data?: { grid?: { text?: string }[][] };
}
export interface DoclingJson {
  body?: { children?: Ref[] };
  texts?: DocItem[];
  tables?: DocItem[];
  groups?: DocItem[];
  pictures?: DocItem[];
  pages?: Record<string, unknown>;
}

const SKIP = new Set(["page_header", "page_footer"]);
const HEADING = new Set(["title", "section_header"]);

function resolve(doc: DoclingJson, ref: string): DocItem | undefined {
  const [, coll, idx] = ref.split("/"); // "#/texts/12"
  const list = (doc as Record<string, unknown>)[coll ?? ""];
  return Array.isArray(list) ? (list[Number(idx)] as DocItem | undefined) : undefined;
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Walks the DoclingDocument tree in reading order and turns it into blocks
 * with locators (page, slide, paragraph number). Pure function — covered by tests.
 */
export function doclingToBlocks(doc: DoclingJson, fileType: FileType): ParsedDocument {
  const blocks: Block[] = [];
  let paragraph = 0;
  const pageLoc = (item: DocItem): Locator => {
    const p = item.prov?.[0]?.page_no;
    if (p === undefined) return {};
    return fileType === "pptx" ? { slide: p } : { page: p };
  };

  const visit = (refs: Ref[] | undefined): void => {
    for (const r of refs ?? []) {
      const item = resolve(doc, r.$ref);
      if (!item) continue;
      const label = item.label ?? "";
      if (SKIP.has(label) || item.content_layer === "furniture") continue;

      if (r.$ref.startsWith("#/tables/")) {
        const grid = item.data?.grid ?? [];
        const rows = grid.map((row) => row.map((c) => clean(c.text ?? "")));
        if (rows.length > 0) {
          const header = `| ${(rows[0] ?? []).join(" | ")} |`;
          const body: TableRow[] = rows.slice(1).map((cells, i) => ({
            text: `| ${cells.join(" | ")} |`,
            loc: { ...pageLoc(item), rowStart: i + 2, rowEnd: i + 2 },
          }));
          blocks.push({ kind: "table", header, rows: body, loc: pageLoc(item) });
        }
        continue; // table cells are not visited again
      }

      const text = clean(item.text ?? "");
      if (text) {
        if (HEADING.has(label)) {
          blocks.push({ kind: "heading", text, level: label === "title" ? 0 : Math.max(1, item.level ?? 1), loc: pageLoc(item) });
        } else {
          paragraph += 1;
          const prefix = label === "list_item" ? "- " : "";
          blocks.push({ kind: "text", text: prefix + text, loc: { ...pageLoc(item), paragraph } });
        }
      }
      visit(item.children);
    }
  };

  visit(doc.body?.children);
  const pageCount = doc.pages ? Object.keys(doc.pages).length : undefined;
  return { blocks, pageCount };
}

interface DoclingResponse {
  status?: string;
  errors?: unknown[];
  document?: { json_content?: DoclingJson };
}

/** Docling conversion options (shown on the Settings page). */
export const DOCLING_OPTIONS = { doOcr: true, tableMode: "accurate" } as const;

interface DoclingTask {
  task_id: string;
  task_status: "pending" | "started" | "success" | "partial_success" | "failure" | "skipped";
  error_message?: string | null;
  failure?: { message?: string } | null;
}

/** Called after every status poll: time since submission and whether the task is still queued in Docling. */
export type DoclingProgress = (elapsedMs: number, queued: boolean) => void;

/** Pause between status polls. Docling Serve effectively ignores ?wait= and responds
 *  immediately — without a pause the client sends hundreds of requests per second. */
const POLL_INTERVAL_MS = 2000;

async function doclingFetch(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${config.DOCLING_URL}${path}`, init);
  } catch (e) {
    // Network-level failure ("fetch failed"): the container is stopped, restarting or was killed for lack of memory
    throw new Error(`Docling is not reachable (${e instanceof Error ? e.message : String(e)}); is the container running?`);
  }
  if (!res.ok) throw new Error(`Docling: HTTP ${res.status} ${await res.text().catch(() => "")}`.slice(0, 500));
  return res;
}

/**
 * Sends a file to Docling Serve and returns blocks.
 * Async API (task -> status polling -> result): the synchronous /v1/convert/file keeps
 * one HTTP request open for the whole conversion, and fetch aborts it after 300 s without headers
 * ("fetch failed"), while OCR of a scan on CPU takes tens of minutes.
 */
export async function parseWithDocling(
  filePath: string,
  fileName: string,
  fileType: FileType,
  onProgress?: DoclingProgress,
): Promise<ParsedDocument> {
  const form = new FormData();
  form.append("files", new Blob([await readFile(filePath)]), fileName);
  form.append("to_formats", "json");
  form.append("image_export_mode", "placeholder");
  form.append("do_ocr", String(DOCLING_OPTIONS.doOcr));
  form.append("table_mode", DOCLING_OPTIONS.tableMode);
  for (const l of ocrLangs) form.append("ocr_lang", l);

  const submitted = Date.now();
  let task = (await (await doclingFetch("/v1/convert/file/async", { method: "POST", body: form })).json()) as DoclingTask;
  const deadline = submitted + config.DOCLING_TIMEOUT_MS;
  while (task.task_status === "pending" || task.task_status === "started") {
    if (Date.now() > deadline) {
      throw new Error(`Docling: conversion did not finish within ${Math.round(config.DOCLING_TIMEOUT_MS / 60000)} min (DOCLING_TIMEOUT_MS)`);
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    task = (await (await doclingFetch(`/v1/status/poll/${task.task_id}`)).json()) as DoclingTask;
    onProgress?.(Date.now() - submitted, task.task_status === "pending");
  }
  if (task.task_status !== "success" && task.task_status !== "partial_success") {
    const why = task.failure?.message ?? task.error_message ?? task.task_status;
    throw new Error(`Docling failed to parse the file: ${why}`.slice(0, 500));
  }
  const body = (await (await doclingFetch(`/v1/result/${task.task_id}`)).json()) as DoclingResponse;
  if (body.status === "failure" || !body.document?.json_content) {
    throw new Error(`Docling failed to parse the file: ${JSON.stringify(body.errors ?? []).slice(0, 400)}`);
  }
  return doclingToBlocks(body.document.json_content, fileType);
}
