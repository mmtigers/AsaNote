import { describe, expect, it } from "vitest";
import { exportText } from "./exportData";
import type { Item } from "./progress";

describe("exportText", () => {
  const item: Item = {
    id: "i1",
    title: "大掃除",
    month: 12,
    checks: [
      { id: "c1", itemId: "i1", year: 2025, text: "窓", sort: 0, doneOn: "2025-12-27", doneBy: null },
      { id: "c2", itemId: "i1", year: 2026, text: "窓", sort: 0, doneOn: null, doneBy: null },
    ],
    memos: { 2025: "雨の日に" },
  };

  it("項目を月の順に、年ごとにチェックとメモを並べる(新しい年が先)", () => {
    const out = JSON.parse(exportText([item], 2026));
    expect(out.app).toBe("いえノート");
    expect(out.items).toEqual([
      {
        title: "大掃除",
        month: 12,
        years: [
          { year: 2026, checks: [{ text: "窓", doneOn: null }], memo: "" },
          { year: 2025, checks: [{ text: "窓", doneOn: "2025-12-27" }], memo: "雨の日に" },
        ],
      },
    ]);
  });
});
