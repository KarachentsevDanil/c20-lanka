import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestDb, type TestDb } from "../test/test-db";
import { applyMigrations } from "./migrate";

describe("applyMigrations", () => {
  let testDb: TestDb;

  beforeAll(async () => {
    testDb = await startTestDb();
  });

  afterAll(async () => {
    await testDb.stop();
  });

  it("повторний запуск нічого не застосовує", async () => {
    const lines: string[] = [];
    await applyMigrations(testDb.url, (line) => lines.push(line));
    expect(lines).toEqual(["Migrations complete!"]);
  });
});
