const WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

export interface Vacancy {
  id: number;
  companyId: number;
  title: string;
  city: string;
  publishedAt: Date;
}

export function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/\s+/g, " ").trim();
}

// Р3 зі spec.md: група транзитивна, вікно — від попередньої вакансії групи
export function assignCanonical(vacancies: Vacancy[]): Map<number, number> {
  const groups = new Map<string, Vacancy[]>();
  for (const v of vacancies) {
    const key = `${v.companyId}|${normalizeTitle(v.title)}|${v.city}`;
    groups.set(key, [...(groups.get(key) ?? []), v]);
  }
  const canonical = new Map<number, number>();
  for (const group of groups.values()) {
    // Р1: за однакової дати першою йде вакансія з меншим id
    group.sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime() || a.id - b.id);
    let head = group[0];
    for (let i = 1; i < group.length; i++) {
      const gap = group[i].publishedAt.getTime() - group[i - 1].publishedAt.getTime();
      if (gap > WINDOW_MS) head = group[i];
      else canonical.set(group[i].id, head.id);
    }
  }
  return canonical;
}
