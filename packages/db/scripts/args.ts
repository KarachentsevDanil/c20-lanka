import { parseArgs } from "node:util";
import { LOCAL_TEST_URL } from "../src/client";

export function readArgs(): { databaseUrl: string; files: string[] } {
  const { values, positionals } = parseArgs({
    options: { "database-url": { type: "string" } },
    allowPositionals: true,
  });
  return {
    databaseUrl: values["database-url"] ?? process.env.DATABASE_URL ?? LOCAL_TEST_URL,
    files: positionals,
  };
}
