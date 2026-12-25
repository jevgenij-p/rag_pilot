import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./db.js";

const here = path.dirname(fileURLToPath(import.meta.url));
// src/ or dist/ -> repository root -> db/migrations
const dir = process.env.MIGRATIONS_DIR ?? path.resolve(here, "../../../db/migrations");

const migrationFiles = async () => (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();

/**
 * Migration files not yet applied to the database. Only the API applies migrations (on startup);
 * the worker waits until this list is empty, otherwise it may start on an outdated schema.
 */
export async function pendingMigrations(): Promise<string[]> {
  const table = await pool.query<{ t: string | null }>("SELECT to_regclass('schema_migrations') AS t");
  const done = new Set<string>();
  if (table.rows[0]?.t) {
    for (const r of (await pool.query<{ name: string }>("SELECT name FROM schema_migrations")).rows) done.add(r.name);
  }
  return (await migrationFiles()).filter((f) => !done.has(f));
}

export async function migrate(): Promise<void> {
  await pool.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const done = new Set((await pool.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  for (const f of await migrationFiles()) {
    if (done.has(f)) continue;
    const sql = await readFile(path.join(dir, f), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations(name) VALUES ($1)", [f]);
      await client.query("COMMIT");
      console.log(`migration applied: ${f}`);
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  migrate()
    .then(() => pool.end())
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
