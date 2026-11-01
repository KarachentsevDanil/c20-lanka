import { companies, vacancies } from "@lanka/db";
import { startTestDb, type TestDb } from "@lanka/db/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { importFeed } from "./importFeed";

describe("importFeed", () => {
  let testDb: TestDb;

  beforeAll(async () => {
    testDb = await startTestDb();
    await testDb.db.insert(companies).values({ id: 1, name: "Пікселька" });
  });

  afterAll(async () => {
    await testDb.stop();
  });

  it("зберігає записи фіду як активні вакансії", async () => {
    const feed = JSON.stringify([
      { companyId: 1, title: "QA Engineer", city: "Львів", publishedAt: "2026-09-01" },
    ]);
    expect(await importFeed(testDb.db, feed, "partner_feed")).toBe(1);

    const [saved] = await testDb.db.select().from(vacancies);
    expect(saved).toMatchObject({ title: "QA Engineer", status: "active", source: "partner_feed" });
  });

  it("порожній фід нічого не додає", async () => {
    expect(await importFeed(testDb.db, "[]", "partner_feed")).toBe(0);
  });
});
