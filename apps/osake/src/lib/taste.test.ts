import { describe, expect, it } from "vitest";
import { LIKED } from "./kinds";
import { drink, tasting } from "./testData";
import {
  dotOffset,
  latestTastings,
  likedRemaining,
  nearestToPreference,
  preferenceOf,
  sideWord,
  sortByPreference,
  tastePoints,
} from "./taste";

describe("tastePoints(地図の点)", () => {
  it("お酒ごとに、その人の最新の記録 1つが点になる(5段階は 10〜90 に置く)", () => {
    const d = drink({ id: "d1", kind: "sake" });
    const ts = [
      tasting("d1", { id: "old", tastedOn: "2026-11-01", axis: 1, body: 1, rating: 3 }),
      tasting("d1", { id: "new", tastedOn: "2026-12-01", axis: 4, body: 2, rating: LIKED }),
    ];
    const pts = tastePoints([d], ts, "sake", "me");
    expect(pts).toHaveLength(1);
    expect(pts[0]).toMatchObject({ x: 70, y: 30 });
    expect(pts[0]?.tasting.id).toBe("new");
  });

  it("同じ日なら、あとから付けた記録が最新", () => {
    const d = drink({ id: "d1" });
    const ts = [
      tasting("d1", { id: "a", createdAt: "2026-12-01T09:00:00Z", axis: 1 }),
      tasting("d1", { id: "b", createdAt: "2026-12-01T20:00:00Z", axis: 5 }),
    ];
    expect(tastePoints([d], ts, "sake", "me")[0]?.tasting.id).toBe("b");
  });

  it("選んだ人の記録だけを使う(評価は人ごと。平均も上書きもしない)", () => {
    const d = drink({ id: "d1", shared: true });
    const ts = [
      tasting("d1", { createdBy: "me", axis: 4, rating: LIKED }),
      tasting("d1", { createdBy: "wife", axis: 2, rating: 3, tastedOn: "2026-12-09" }),
    ];
    expect(tastePoints([d], ts, "sake", "me")[0]).toMatchObject({ x: 70 });
    expect(tastePoints([d], ts, "sake", "wife")[0]).toMatchObject({ x: 30 });
    expect(tastePoints([d], ts, "sake", "dad")).toEqual([]);
  });

  it("種類でしぼる。記録のないお酒・見えないお酒の記録は点にならない", () => {
    const sake = drink({ id: "s", kind: "sake" });
    const wine = drink({ id: "w", kind: "wine" });
    const noRecord = drink({ id: "n", kind: "sake" });
    const ts = [tasting("s"), tasting("w"), tasting("hidden")];
    expect(tastePoints([sake, wine, noRecord], ts, "sake", "me").map((p) => p.drink.id)).toEqual(["s"]);
    expect(tastePoints([sake, wine, noRecord], ts, "wine", "me").map((p) => p.drink.id)).toEqual(["w"]);
  });

  it("latestTastings は、見えないお酒を含めない", () => {
    expect([...latestTastings([drink({ id: "a" })], [tasting("b")], "me").keys()]).toEqual([]);
  });
});

describe("好み", () => {
  const liked = (id: string, axis: 1 | 2 | 3 | 4 | 5, body: 1 | 2 | 3 | 4 | 5) => ({
    d: drink({ id, kind: "sake" }),
    t: tasting(id, { rating: LIKED, axis, body }),
  });
  const pointsOf = (items: ReturnType<typeof liked>[], extra: ReturnType<typeof tasting>[] = [], more: ReturnType<typeof drink>[] = []) =>
    tastePoints([...items.map((i) => i.d), ...more], [...items.map((i) => i.t), ...extra], "sake", "me");

  it("「また飲みたい」が3本たまるまでは出ない(あと〇本)", () => {
    const two = pointsOf([liked("a", 4, 2), liked("b", 4, 2)]);
    expect(preferenceOf(two, "sake")).toBeNull();
    expect(likedRemaining(two)).toBe(1);
    expect(likedRemaining([])).toBe(3);
  });

  it("評価が「ふつう」「もういい」の点は、好みに入れない", () => {
    const d = drink({ id: "x" });
    const pts = pointsOf([liked("a", 4, 2), liked("b", 4, 2)], [tasting("x", { rating: 2 })], [d]);
    expect(pts).toHaveLength(3);
    expect(preferenceOf(pts, "sake")).toBeNull();
  });

  it("3本以上で、x・y の平均が好みになる", () => {
    const pts = pointsOf([liked("a", 5, 1), liked("b", 4, 2), liked("c", 4, 3)]);
    const pref = preferenceOf(pts, "sake");
    expect(pref).not.toBeNull();
    expect(pref?.x).toBeCloseTo((90 + 70 + 70) / 3);
    expect(pref?.y).toBeCloseTo((10 + 30 + 50) / 3);
    expect(pref?.count).toBe(3);
  });

  it("好みのひとこと: 40 未満は左、60 より大きいと右、その間は「ふつう」", () => {
    expect(sideWord(39.9, ["甘口", "辛口"])).toBe("甘口");
    expect(sideWord(40, ["甘口", "辛口"])).toBe("ふつう");
    expect(sideWord(60, ["甘口", "辛口"])).toBe("ふつう");
    expect(sideWord(60.1, ["甘口", "辛口"])).toBe("辛口");
  });

  it("好みのひとこと(日本酒・ワイン・両方ふつう)", () => {
    expect(preferenceOf(pointsOf([liked("a", 4, 4), liked("b", 4, 4), liked("c", 5, 4)]), "sake")?.text).toBe("「辛口・しっかり」寄り");
    expect(preferenceOf(pointsOf([liked("a", 1, 1), liked("b", 2, 2), liked("c", 1, 2)]), "sake")?.text).toBe("「甘口・軽い」寄り");
    expect(preferenceOf(pointsOf([liked("a", 3, 3), liked("b", 3, 3), liked("c", 3, 3)]), "sake")?.text).toBe("「ふつう」あたり");
    expect(preferenceOf(pointsOf([liked("a", 5, 3), liked("b", 5, 3), liked("c", 4, 3)]), "sake")?.text).toBe("「辛口」寄り");
    // 種類が変わると、左右の言葉が変わる
    expect(preferenceOf(pointsOf([liked("a", 5, 3), liked("b", 5, 3), liked("c", 5, 3)]), "wine")?.text).toBe("「すっぱさ 強め」寄り");
  });

  it("いちばん好みに近い: 「また飲みたい」の点を、好みから近い順に3本", () => {
    const pts = pointsOf(
      [liked("a", 5, 1), liked("b", 4, 2), liked("c", 4, 3), liked("d", 1, 5)],
      [tasting("far", { rating: 2, axis: 4, body: 2 })],
      [drink({ id: "far" })],
    );
    const pref = preferenceOf(pts, "sake");
    expect(pref).not.toBeNull();
    const near = nearestToPreference(pts, pref!);
    expect(near).toHaveLength(3);
    expect(near.map((p) => p.drink.id)).not.toContain("far");
    expect(near.map((p) => p.drink.id)).not.toContain("d");
    const dist = near.map((p) => Math.hypot(p.x - pref!.x, p.y - pref!.y));
    expect(dist).toEqual([...dist].sort((x, y) => x - y));
    expect(nearestToPreference(pts, pref!, 1)).toHaveLength(1);
  });
});

describe("sortByPreference(味のめやすを好みに近い順に)", () => {
  const items = [
    { n: "far", axis: 1, body: 1 },
    { n: "near", axis: 4, body: 4 },
    { n: "mid", axis: 3, body: 3 },
    { n: "same", axis: 3, body: 3 },
  ] as const;
  const mutable = items.map((x) => ({ ...x, axis: x.axis as 1 | 2 | 3 | 4 | 5, body: x.body as 1 | 2 | 3 | 4 | 5 }));

  it("好みがなければ、渡した順のまま", () => {
    expect(sortByPreference(mutable, null).map((x) => x.n)).toEqual(["far", "near", "mid", "same"]);
  });

  it("好みに近い順。同じ距離なら渡した順", () => {
    const pref = { x: 70, y: 70, count: 3, text: "" };
    expect(sortByPreference(mutable, pref).map((x) => x.n)).toEqual(["near", "mid", "same", "far"]);
  });

  it("もとの配列は変えない", () => {
    const before = mutable.map((x) => x.n);
    sortByPreference(mutable, { x: 70, y: 70, count: 3, text: "" });
    expect(mutable.map((x) => x.n)).toEqual(before);
  });
});

describe("dotOffset", () => {
  it("同じ id なら同じずれ。ずれは -4〜4", () => {
    expect(dotOffset("abc")).toEqual(dotOffset("abc"));
    for (const id of ["a", "b", "aaaaaaaa-0000-0000-0000-0000000000a1", "ほげ", ""]) {
      const { dx, dy } = dotOffset(id);
      expect(dx).toBeGreaterThanOrEqual(-4);
      expect(dx).toBeLessThanOrEqual(4);
      expect(dy).toBeGreaterThanOrEqual(-4);
      expect(dy).toBeLessThanOrEqual(4);
    }
  });

  it("id が違えば、ずれが散らばる", () => {
    const seen = new Set(Array.from({ length: 30 }, (_, i) => JSON.stringify(dotOffset(`drink-${i}`))));
    expect(seen.size).toBeGreaterThan(5);
  });
});
