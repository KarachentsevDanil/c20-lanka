import type { SearchRow } from "@lanka/search";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "./app";

const ROWS: SearchRow[] = [
  { id: 5310, company: "Пікселька", title: "Frontend Developer", city: "Київ", publishedAt: "2026-08-03" },
];

describe("GET /search", () => {
  it("передає q і city у пошук і повертає видачу", async () => {
    const search = vi.fn().mockResolvedValue(ROWS);
    const response = await buildApp({ search }).inject({
      url: "/search",
      query: { q: "frontend developer", city: "Київ" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(ROWS);
    expect(search).toHaveBeenCalledWith({ q: "frontend developer", city: "Київ" });
  });

  it("без q відповідає 400 і не запускає пошук", async () => {
    const search = vi.fn();
    const response = await buildApp({ search }).inject({ url: "/search", query: { city: "Київ" } });
    expect(response.statusCode).toBe(400);
    expect(search).not.toHaveBeenCalled();
  });

  it("без city відповідає 400 і не запускає пошук", async () => {
    const search = vi.fn();
    const response = await buildApp({ search }).inject({ url: "/search", query: { q: "qa" } });
    expect(response.statusCode).toBe(400);
    expect(search).not.toHaveBeenCalled();
  });

  it("R1. передає company у пошук", async () => {
    const search = vi.fn().mockResolvedValue(ROWS);
    const response = await buildApp({ search }).inject({
      url: "/search",
      query: { q: "frontend developer", city: "Київ", company: "Пікселька" },
    });
    expect(response.statusCode).toBe(200);
    expect(search).toHaveBeenCalledWith({ q: "frontend developer", city: "Київ", company: "Пікселька" });
  });

  it("R2. компанія без вакансій: 200 і порожня видача", async () => {
    const search = vi.fn().mockResolvedValue([]);
    const response = await buildApp({ search }).inject({
      url: "/search",
      query: { q: "frontend developer", city: "Київ", company: "Хмарка" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });

  it("R3. передає company у пошук без зміни регістру", async () => {
    const search = vi.fn().mockResolvedValue([]);
    await buildApp({ search }).inject({
      url: "/search",
      query: { q: "frontend developer", city: "Київ", company: "зерно tech" },
    });
    expect(search).toHaveBeenCalledWith({ q: "frontend developer", city: "Київ", company: "зерно tech" });
  });
});

describe("GET /health", () => {
  it("відповідає ok", async () => {
    const response = await buildApp({ search: vi.fn() }).inject({ url: "/health" });
    expect(response.json()).toEqual({ status: "ok" });
  });
});
