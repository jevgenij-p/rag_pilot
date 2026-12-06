import { NOT_FOUND_TOKEN } from "./prompts.js";

const MARKER_RE = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

/** Номера источников, упомянутых маркерами [n] или [n, m]. */
export function extractMarkers(text: string): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(MARKER_RE)) {
    for (const n of (m[1] ?? "").split(",")) out.add(Number(n.trim()));
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * Удаляет ссылки на несуществующие источники и служебный маркер отказа.
 * Возвращает очищенный текст и использованные номера.
 */
export function sanitizeAnswer(text: string, sourceCount: number): { text: string; used: number[] } {
  const valid = (n: number) => Number.isInteger(n) && n >= 1 && n <= sourceCount;
  const cleaned = text
    .split(NOT_FOUND_TOKEN)
    .join("")
    .replace(MARKER_RE, (_m, list: string) => {
      const ok = list.split(",").map((s) => Number(s.trim())).filter(valid);
      return ok.map((n) => `[${n}]`).join("");
    })
    .replace(/[ \t]+\n/g, "\n")
    .trim();
  return { text: cleaned, used: extractMarkers(cleaned) };
}

/**
 * Потоковый фильтр: придерживает начало ответа, пока оно может оказаться маркером
 * отказа, чтобы пользователь не увидел «[[NOT_FOUND]]» в чате.
 */
export class SentinelFilter {
  private buf = "";
  private passthrough = false;
  matched = false;

  constructor(
    private readonly token: string,
    private readonly emit: (s: string) => void,
  ) {}

  push(delta: string): void {
    if (this.passthrough) return this.emit(delta);
    this.buf += delta;
    const t = this.buf.trim();
    if (t === this.token) {
      this.matched = true;
      return;
    }
    if (this.token.startsWith(t) && !this.matched) return; // ещё может быть маркером
    if (this.matched && t.startsWith(this.token) && !t.slice(this.token.length).trim()) return;
    this.passthrough = true;
    this.matched = false;
    this.emit(this.buf);
    this.buf = "";
  }

  end(): void {
    if (!this.passthrough && !this.matched && this.buf) this.emit(this.buf);
    this.buf = "";
  }
}
