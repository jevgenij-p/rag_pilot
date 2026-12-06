import { readFile } from "node:fs/promises";
import { config, ocrLangs } from "../config.js";
import type { Block, FileType, Locator, ParsedDocument, TableRow } from "../types.js";

/** Минимальное описание DoclingDocument (json_content), нужное для обхода. */
interface Ref { $ref: string }
interface Prov { page_no?: number }
interface DocItem {
  self_ref?: string;
  label?: string;
  text?: string;
  level?: number;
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
 * Обходит дерево DoclingDocument в порядке чтения и превращает его в блоки
 * с локаторами (страница, слайд, номер абзаца). Чистая функция — покрыта тестами.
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
      if (SKIP.has(label)) continue;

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
        continue; // ячейки таблицы не обходим повторно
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

/** Отправляет файл в Docling Serve и возвращает блоки. */
export async function parseWithDocling(filePath: string, fileName: string, fileType: FileType): Promise<ParsedDocument> {
  const form = new FormData();
  form.append("files", new Blob([await readFile(filePath)]), fileName);
  form.append("to_formats", "json");
  form.append("image_export_mode", "placeholder");
  form.append("do_ocr", "true");
  form.append("table_mode", "accurate");
  for (const l of ocrLangs) form.append("ocr_lang", l);

  const res = await fetch(`${config.DOCLING_URL}/v1/convert/file`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(config.DOCLING_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Docling: HTTP ${res.status} ${await res.text().catch(() => "")}`.slice(0, 500));
  const body = (await res.json()) as DoclingResponse;
  if (body.status === "failure" || !body.document?.json_content) {
    throw new Error(`Docling не смог разобрать файл: ${JSON.stringify(body.errors ?? []).slice(0, 400)}`);
  }
  return doclingToBlocks(body.document.json_content, fileType);
}
