import { companies, vacancies, type Db } from "@lanka/db";
import { and, desc, eq, ilike, isNull } from "drizzle-orm";

export interface SearchParams {
  q: string;
  city: string;
}

export interface SearchRow {
  id: number;
  company: string;
  title: string;
  city: string;
  publishedAt: string;
}

// Запит ділимо на слова: кожне слово має бути в назві посади.
export async function searchVacancies(db: Db, { q, city }: SearchParams): Promise<SearchRow[]> {
  const words = q.trim().split(/\s+/).filter(Boolean);
  const rows = await db
    .select({
      id: vacancies.id,
      company: companies.name,
      title: vacancies.title,
      city: vacancies.city,
      publishedAt: vacancies.publishedAt,
    })
    .from(vacancies)
    .innerJoin(companies, eq(vacancies.companyId, companies.id))
    .where(
      and(
        eq(vacancies.status, "active"),
        isNull(vacancies.canonicalId),
        eq(vacancies.city, city),
        ...words.map((word) => ilike(vacancies.title, `%${word}%`)),
      ),
    )
    .orderBy(desc(vacancies.publishedAt));
  return rows.map((row) => ({ ...row, publishedAt: row.publishedAt.toISOString().slice(0, 10) }));
}
