import { describe, expect, it } from "vitest";
import { parseFeed } from "./feed";

const VALID = { companyId: 1, title: "QA Engineer", city: "Львів", publishedAt: "2026-09-01" };

describe("parseFeed", () => {
  it("розбирає запис фіду й додає джерело", () => {
    expect(parseFeed(JSON.stringify([VALID]), "partner_feed")).toEqual([
      {
        companyId: 1,
        title: "QA Engineer",
        city: "Львів",
        source: "partner_feed",
        publishedAt: new Date("2026-09-01"),
      },
    ]);
  });

  it("пропускає запис без назви", () => {
    const withoutTitle = { ...VALID, title: undefined };
    expect(parseFeed(JSON.stringify([withoutTitle, VALID]), "partner_feed")).toHaveLength(1);
  });

  it("пропускає запис із поганою датою", () => {
    const bad = { ...VALID, publishedAt: "вчора" };
    expect(parseFeed(JSON.stringify([bad]), "partner_feed")).toEqual([]);
  });
});
