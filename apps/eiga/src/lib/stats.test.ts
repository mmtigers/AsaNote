import { describe, expect, it } from "vitest";
import { numberWatches, watchYears, yearCount } from "./stats";
import { mkWatch } from "./fixtures";

describe("通し番号・年の本数", () => {
  const ws = [
    mkWatch("b", "1", { watchedOn: "2026-02-01", place: "theater" }),
    mkWatch("a", "2", { watchedOn: "2025-12-31" }),
    mkWatch("c", "1", { watchedOn: "2026-02-01", createdAt: "2026-02-02T00:00:00Z" }),
  ];
  it("観た日・作った順に1から", () => {
    expect(numberWatches(ws).map((w) => [w.id, w.no])).toEqual([["a", 1], ["c", 2], ["b", 3]]);
  });
  it("年の本数と、映画館・家の内訳", () => {
    expect(yearCount(ws, 2026)).toEqual({ total: 2, theater: 1, home: 1 });
    expect(yearCount(ws, 2024)).toEqual({ total: 0, theater: 0, home: 0 });
  });
  it("記録のある年は新しい順。今年は記録がなくても入る", () => {
    expect(watchYears(ws, 2027)).toEqual([2027, 2026, 2025]);
  });
});
