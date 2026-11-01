import { expect, it } from "vitest";
import { assignCanonical, type Vacancy } from "./dedup";

function vacancy(fields: Partial<Omit<Vacancy, "publishedAt">> & { id: number; publishedAt?: string }): Vacancy {
  const { publishedAt = "2026-09-01", ...rest } = fields;
  return { companyId: 1, title: "Frontend Developer", city: "Київ", ...rest, publishedAt: new Date(publishedAt) };
}

it("1. регістр у назві не впливає на групування", () => {
  const result = assignCanonical([
    vacancy({ id: 1, title: "Frontend Developer" }),
    vacancy({ id: 2, title: "FRONTEND developer" }),
  ]);
  expect(result.get(2)).toBe(1);
});
