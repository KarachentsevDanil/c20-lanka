import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { withDefaultUser } from "../src/client";
import { readArgs } from "./args";

const SCHEMA_MAIN = fileURLToPath(new URL("../schema-main.sql", import.meta.url));

const url = new URL(withDefaultUser(readArgs().databaseUrl));
const database = url.pathname.slice(1);
// Скрипт видаляє базу, тож працює лише з тестовою.
if (database !== "lanka_test") throw new Error(`Очікую базу lanka_test, отримав ${database}`);

const adminUrl = new URL(url);
adminUrl.pathname = "/postgres";
const admin = new pg.Client({ connectionString: adminUrl.toString() });
await admin.connect();
try {
  await admin.query("DROP DATABASE IF EXISTS lanka_test WITH (FORCE)");
  await admin.query("CREATE DATABASE lanka_test");
} finally {
  await admin.end();
}

const client = new pg.Client({ connectionString: url.toString() });
await client.connect();
try {
  await client.query(await readFile(SCHEMA_MAIN, "utf8"));
} finally {
  await client.end();
}
console.log("Database lanka_test recreated from main schema (0 rows in vacancies)");
