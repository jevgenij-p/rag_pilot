import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rename, rm, copyFile, unlink } from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";

export const storageRoot = path.resolve(config.STORAGE_DIR);

/** Безопасное имя файла для хранения (оригинальное имя хранится в БД). */
export function safeName(name: string): string {
  return name.replace(/[^\p{L}\p{N}._-]+/gu, "_").slice(0, 180) || "file";
}

export async function sha256File(p: string): Promise<string> {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(p)) h.update(chunk as Buffer);
  return h.digest("hex");
}

/** Перемещает загруженный файл в хранилище: <STORAGE_DIR>/<docId>/<имя>. Возвращает относительный путь. */
export async function storeOriginal(tmpPath: string, docId: string, fileName: string): Promise<string> {
  const rel = path.join(docId, safeName(fileName));
  const abs = path.join(storageRoot, rel);
  await mkdir(path.dirname(abs), { recursive: true });
  try {
    await rename(tmpPath, abs);
  } catch {
    await copyFile(tmpPath, abs); // другой диск/том
    await unlink(tmpPath);
  }
  return rel;
}

export function absPath(rel: string): string {
  const abs = path.resolve(storageRoot, rel);
  if (!abs.startsWith(storageRoot)) throw new Error("Недопустимый путь хранилища");
  return abs;
}

export async function removeOriginal(docId: string): Promise<void> {
  await rm(path.join(storageRoot, docId), { recursive: true, force: true });
}
