import { describe, expect, it } from "vitest";
import { myRating, representative, stampLabel, stampStyle, stampTilt } from "./stamps";
import { place, visitOn } from "./testData";

describe("stampStyle", () => {
  it("自分の評価で色と枠が決まる", () => {
    expect(stampStyle(1)).toEqual({ ink: "shu", ring: "double" });
    expect(stampStyle(2)).toEqual({ ink: "ai", ring: "single" });
    expect(stampStyle(3)).toEqual({ ink: "sumi", ring: "dashed" });
    expect(stampStyle(null)).toEqual({ ink: "sumiLight", ring: "single" });
  });
});

describe("myRating", () => {
  it("最後に行った日の自分の評価を使う", () => {
    const p = place({ id: "1", name: "x", visits: [visitOn("2026-01-01", 3), visitOn("2026-05-01", 1)] });
    expect(myRating(p, "me")).toBe(1);
  });
  it("最後の記録に自分の評価が無ければ、さかのぼる。家族の評価は使わない", () => {
    const p = place({ id: "1", name: "x", visits: [visitOn("2026-01-01", 2), { ...visitOn("2026-05-01"), ratings: { other: 1 } }] });
    expect(myRating(p, "me")).toBe(2);
    expect(myRating(p, "nobody")).toBeNull();
  });
});

describe("stampTilt / stampLabel", () => {
  it("傾きは場所ごとに決まっていて ±4度に収まる", () => {
    for (const id of ["a", "bbbb", "uuid-1234", "z".repeat(40)]) {
      const t = stampTilt(id);
      expect(t).toBe(stampTilt(id));
      expect(Math.abs(t)).toBeLessThanOrEqual(4);
    }
  });
  it("長い名前は省略する", () => {
    expect(stampLabel("姫路城").text).toBe("姫路城");
    expect(stampLabel("ダイヤモンドヘッド展望台").text).toBe("ダイヤモンド…");
  });
});

describe("representative", () => {
  it("回数が多い場所。同じなら最近行った場所", () => {
    const a = place({ id: "a", name: "A", visits: [visitOn("2026-01-01"), visitOn("2026-01-02")] });
    const b = place({ id: "b", name: "B", visits: [visitOn("2026-03-01")] });
    const c = place({ id: "c", name: "C", visits: [visitOn("2026-04-01")] });
    expect(representative([a, b, c])?.id).toBe("a");
    expect(representative([b, c])?.id).toBe("c");
    expect(representative([])).toBeNull();
  });
});
