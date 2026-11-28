import { describe, expect, it } from "vitest";
import type { Work } from "@/lib/db/works";
import { parseContext, siblingsOf } from "./workSiblings";

const w = (id: string, childId: string, madeOn: string, extra: Partial<Work> = {}) =>
  ({ id, childId, madeOn, createdAt: `${madeOn}T00:00:00Z`, isFeatured: false, keepOriginal: false, ...extra }) as Work;

const works = [
  w("a", "c1", "2026-11-20", { isFeatured: true }),
  w("b", "c1", "2026-05-08", { keepOriginal: true }),
  w("c", "c1", "2025-09-20", { isFeatured: true }),
  w("d", "c2", "2026-10-01", { isFeatured: true }),
];

describe("siblingsOf", () => {
  it("部屋から開いたら、同じ子どもの同じ年度", () => {
    expect(siblingsOf(works[1]!, works, "room").map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("常設展から開いたら、同じ子どもの常設展の作品(年度を問わない)", () => {
    expect(siblingsOf(works[0]!, works, "featured").map((x) => x.id)).toEqual(["a", "c"]);
  });

  it("実物保管から開いたら、同じ子どもの実物保管の作品", () => {
    expect(siblingsOf(works[1]!, works, "keep").map((x) => x.id)).toEqual(["b"]);
  });
});

describe("parseContext", () => {
  it("知らない値は部屋として扱う", () => {
    expect(parseContext("featured")).toBe("featured");
    expect(parseContext(null)).toBe("room");
    expect(parseContext("x")).toBe("room");
  });
});
