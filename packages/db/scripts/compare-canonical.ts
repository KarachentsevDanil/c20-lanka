import { assignCanonical } from "@lanka/search";
import { createDb } from "../src/client";
import { vacancies } from "../src/schema";
import { readArgs } from "./args";

// Звіряє canonical_id у базі з результатом assignCanonical на тих самих вакансіях.
const { db, pool } = createDb(readArgs().databaseUrl);
try {
  const rows = await db.select().from(vacancies);
  const expected = assignCanonical(rows);
  const mismatches = rows.filter((row) => (row.canonicalId ?? undefined) !== expected.get(row.id));
  const withCanonical = rows.filter((row) => row.canonicalId !== null).length;

  console.log(
    `checked ${rows.length} vacancies: ${withCanonical} with canonical_id, ` +
      `${mismatches.length} mismatches with assignCanonical`,
  );
  for (const row of mismatches) {
    console.log(`  ${row.id}: db ${row.canonicalId}, code ${expected.get(row.id) ?? null}`);
  }
  if (mismatches.length > 0) process.exitCode = 1;
} finally {
  await pool.end();
}
