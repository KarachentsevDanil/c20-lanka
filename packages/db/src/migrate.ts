import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { withDefaultUser } from "./client";
import { runSql } from "./sql";

const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations", import.meta.url));

// Застосовує SQL-міграції, яких ще немає в schema_migrations. Кожен файл — окрема транзакція.
export async function applyMigrations(
  url: string,
  log: (line: string) => void = () => {},
): Promise<void> {
  const client = new pg.Client({ connectionString: withDefaultUser(url) });
  await client.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);
    const { rows } = await client.query<{ name: string }>("SELECT name FROM schema_migrations");
    const applied = new Set(rows.map((row) => row.name));
    const files = await readdir(MIGRATIONS_DIR);
    const pending = files.filter((file) => file.endsWith(".sql") && !applied.has(file)).sort();

    if (pending.length > 0) log(`> Migrating files: ${pending.join(", ")}`);
    for (const file of pending) {
      const sql = await readFile(join(MIGRATIONS_DIR, file), "utf8");
      await client.query("BEGIN");
      try {
        for (const tag of await runSql(client, sql)) log(tag);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
    log("Migrations complete!");
  } finally {
    await client.end();
  }
}
