import { vacancies, type Db } from "@lanka/db";
import { parseFeed } from "./feed";

export async function importFeed(db: Db, json: string, source: string): Promise<number> {
  const items = parseFeed(json, source);
  if (items.length === 0) return 0;
  await db.insert(vacancies).values(items);
  return items.length;
}
