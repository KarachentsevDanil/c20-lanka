import { type AnyPgColumn, bigint, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const companies = pgTable("companies", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
  name: text("name").notNull(),
});

export const vacancies = pgTable("vacancies", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
  companyId: bigint("company_id", { mode: "number" })
    .notNull()
    .references(() => companies.id),
  title: text("title").notNull(),
  city: text("city").notNull(),
  status: text("status").notNull().default("active"),
  source: text("source").notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  canonicalId: bigint("canonical_id", { mode: "number" })
    .references((): AnyPgColumn => vacancies.id),
}, (t) => [
  index("vacancies_canonical_id_idx").on(t.canonicalId),
]);
