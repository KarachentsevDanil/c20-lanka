import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { createDb, type Db } from "../src/client";
import { applyMigrations } from "../src/migrate";

export interface TestDb {
  db: Db;
  url: string;
  stop(): Promise<void>;
}

// Postgres 16 у Testcontainers (потрібен Docker), усі міграції з packages/db/migrations.
export async function startTestDb(): Promise<TestDb> {
  const container = await new PostgreSqlContainer("postgres:16").start();
  const url = container.getConnectionUri();
  await applyMigrations(url);
  const { db, pool } = createDb(url);
  return {
    db,
    url,
    stop: async () => {
      await pool.end();
      await container.stop();
    },
  };
}
