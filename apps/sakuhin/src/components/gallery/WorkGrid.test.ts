import { describe, expect, it } from "vitest";
import { frameWidthPercent, intoShelves } from "./WorkGrid";

describe("intoShelves(棚に2点ずつ)", () => {
  it("2点ずつ段に分け、最後の段は1点のこともある", () => {
    expect(intoShelves([1, 2, 3, 4, 5])).toEqual([[1, 2], [3, 4], [5]]);
    expect(intoShelves([])).toEqual([]);
  });
});

describe("frameWidthPercent(額縁の幅)", () => {
  it("横長は広く、縦長は細く、もっと縦長はさらに細く", () => {
    expect(frameWidthPercent(800, 600)).toBe(92);
    expect(frameWidthPercent(600, 800)).toBe(76);
    expect(frameWidthPercent(500, 800)).toBe(66);
  });
});
