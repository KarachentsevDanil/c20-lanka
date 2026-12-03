import { companies, vacancies } from "@lanka/db";
import { startTestDb, type TestDb } from "@lanka/db/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { searchVacancies } from "./query";

// Ті самі вакансії, що в packages/db/test/seed/search-demo.sql.
const COMPANIES = [
  { id: 1, name: "Пікселька" },
  { id: 2, name: "Зерно Tech" },
  { id: 3, name: "Хмарка" },
];

const VACANCIES = [
  row(5310, 1, "Frontend Developer", "Київ", "2026-08-03"),
  row(5402, 1, "Frontend developer ", "Київ", "2026-08-15"),
  row(5521, 1, "Frontend  Developer", "Київ", "2026-08-27"),
  row(5604, 2, "Frontend Developer", "Київ", "2026-09-02"),
  row(5611, 2, "Frontend Developer", "Львів", "2026-09-03"),
  row(5620, 1, "Backend Developer", "Київ", "2026-09-04"),
  row(5633, 3, "Frontend Developer", "Київ", "2026-09-05", "closed"),
];

function row(
  id: number,
  companyId: number,
  title: string,
  city: string,
  publishedAt: string,
  status = "active",
) {
  return { id, companyId, title, city, status, source: "fixture", publishedAt: new Date(publishedAt) };
}

// Один рядок snapshot на вакансію: у диффі видно цілі рядки видачі.
expect.addSnapshotSerializer({
  test: (value) => typeof value === "object" && value !== null && "publishedAt" in value,
  serialize: (value) =>
    `{ ${Object.entries(value)
      .map(([key, field]) => `${JSON.stringify(key)}: ${JSON.stringify(field)}`)
      .join(", ")} }`,
});

describe("search", () => {
  let testDb: TestDb;

  beforeAll(async () => {
    testDb = await startTestDb();
    await testDb.db.insert(companies).values(COMPANIES);
    await testDb.db.insert(vacancies).values(VACANCIES);
  });

  afterAll(async () => {
    await testDb.stop();
  });

  it('"frontend developer" у Києві', async () => {
    const rows = await searchVacancies(testDb.db, { q: "frontend developer", city: "Київ" });
    expect(rows).toMatchSnapshot();
  });

  it("закриті вакансії не потрапляють у видачу", async () => {
    const rows = await searchVacancies(testDb.db, { q: "frontend developer", city: "Київ" });
    expect(rows.map((vacancy) => vacancy.id)).not.toContain(5633);
  });

  it("інше місто не потрапляє у видачу", async () => {
    const rows = await searchVacancies(testDb.db, { q: "frontend developer", city: "Львів" });
    expect(rows.map((vacancy) => vacancy.id)).toEqual([5611]);
  });

  it("регістр запиту не впливає на видачу", async () => {
    const lower = await searchVacancies(testDb.db, { q: "frontend developer", city: "Київ" });
    const upper = await searchVacancies(testDb.db, { q: "FRONTEND Developer", city: "Київ" });
    expect(upper).toEqual(lower);
  });

  it("новіші вакансії йдуть першими", async () => {
    const rows = await searchVacancies(testDb.db, { q: "developer", city: "Київ" });
    const dates = rows.map((vacancy) => vacancy.publishedAt);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("запит без збігів дає порожню видачу", async () => {
    const rows = await searchVacancies(testDb.db, { q: "водій", city: "Київ" });
    expect(rows).toEqual([]);
  });

  it("R1. company: лише вакансії цієї компанії", async () => {
    const rows = await searchVacancies(testDb.db, { q: "frontend developer", city: "Київ", company: "Зерно Tech" });
    expect(rows.map((vacancy) => vacancy.id)).toEqual([5604]);
  });

  it("R2. компанія без активних вакансій дає порожню видачу", async () => {
    const rows = await searchVacancies(testDb.db, { q: "frontend developer", city: "Київ", company: "Хмарка" });
    expect(rows).toEqual([]);
  });

  it("R3. назва компанії з іншим регістром не збігається", async () => {
    const rows = await searchVacancies(testDb.db, { q: "frontend developer", city: "Київ", company: "зерно tech" });
    expect(rows).toEqual([]);
  });
});
