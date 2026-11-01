import { readFile } from "node:fs/promises";
import pg from "pg";
import { withDefaultUser } from "../src/client";
import { runSql } from "../src/sql";
import { readArgs } from "./args";

const { databaseUrl, files } = readArgs();
if (files.length !== 1) throw new Error("Вкажи один файл: npm run db:seed:test -- <файл.sql>");

const client = new pg.Client({ connectionString: withDefaultUser(databaseUrl) });
await client.connect();
try {
  for (const tag of await runSql(client, await readFile(files[0], "utf8"))) console.log(tag);
} finally {
  await client.end();
}
