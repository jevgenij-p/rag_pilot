/**
 * Прогон тестового набора eval/questions.csv (разделитель «;»):
 *   question;expected_file;has_answer
 * Результаты: eval/results-<время>.csv + сводные метрики и подсказка по порогу MIN_RERANK_SCORE.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./db.js";
import { answer } from "./rag/answer.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const evalDir = path.resolve(here, "../../../eval");
const file = process.argv[2] ?? path.join(evalDir, "questions.csv");

const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)} %` : "—");

async function main() {
  const lines = (await readFile(file, "utf8")).replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  const rows = lines.slice(1).map((l) => {
    const [question = "", expected_file = "", has_answer = "1"] = l.split(";");
    return { question: question.trim(), expected: expected_file.trim(), hasAnswer: has_answer.trim() === "1" };
  });

  const out = [["question", "has_answer", "expected_file", "status", "expected_found", "top_score", "sources", "answer", "latency_ms", "correct_manual"].join(";")];
  let withAns = 0, hit = 0, falseRefusal = 0, noAns = 0, correctRefusal = 0, latency = 0;
  const scoresPos: number[] = [], scoresNeg: number[] = [];

  for (const r of rows) {
    const res = await answer(r.question);
    const files = res.sources.map((s) => s.fileName);
    const found = r.expected ? files.includes(r.expected) : false;
    const top = Number(res.topScore.toFixed(4));
    latency += res.latencyMs;
    if (r.hasAnswer) {
      withAns++;
      if (found) hit++;
      if (res.status === "not_found") falseRefusal++;
      scoresPos.push(top);
    } else {
      noAns++;
      if (res.status === "not_found") correctRefusal++;
      scoresNeg.push(top);
    }
    out.push([r.question, r.hasAnswer ? 1 : 0, r.expected, res.status, r.expected ? Number(found) : "", top,
      res.sources.map((s) => `${s.fileName} (${s.score})`).join(", "), res.answer, res.latencyMs, ""].map(csvCell).join(";"));
    console.log(`${res.status.padEnd(9)} ${String(res.latencyMs).padStart(6)} ms  ${r.question}`);
  }

  const outFile = path.join(evalDir, `results-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`);
  await writeFile(outFile, "\uFEFF" + out.join("\n"), "utf8");
  const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!.toFixed(3) : "—");
  console.log(`
Нужный документ найден:   ${pct(hit, withAns)}   (цель ≥ 80 %)
Ложные отказы:            ${pct(falseRefusal, withAns)}   (цель ≤ 15 %)
Честные отказы:           ${pct(correctRefusal, noAns)}   (цель ≥ 80 %)
Среднее время ответа:     ${rows.length ? Math.round(latency / rows.length) : 0} мс
Медиана top score: с ответом ${med(scoresPos)}, без ответа ${med(scoresNeg)} — порог MIN_RERANK_SCORE ставьте между ними.
Результаты: ${outFile} — заполните столбец correct_manual (1/0).`);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
