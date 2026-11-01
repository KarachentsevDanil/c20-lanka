import type { Logger } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

export const LOCAL_TEST_URL = "postgres://localhost:5432/lanka_test";

// У CLAUDE.md адреса без користувача: у контейнері роль postgres, а не користувач ОС.
export function withDefaultUser(url: string): string {
  const parsed = new URL(url);
  if (!parsed.username) parsed.username = "postgres";
  return parsed.toString();
}

export function createDb(url: string, logger?: Logger): { db: Db; pool: pg.Pool } {
  const pool = new pg.Pool({ connectionString: withDefaultUser(url) });
  return { db: drizzle(pool, { schema, logger }), pool };
}
