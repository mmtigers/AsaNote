import { describe, expect, it } from "vitest";
import { computeBadges, newlyEarned, regionProgress } from "./badges";
import { place, visitOn } from "./testData";
import { REGIONS } from "@note/core/map/japan";

const get = (ps: ReturnType<typeof place>[], id: string) => computeBadges(ps, "me").find((b) => b.id === id)!;

describe("称号", () => {
  it("何もなければ、どれも取れていない", () => {
    expect(computeBadges([], "me").filter((b) => b.earned)).toEqual([]);
    expect(computeBadges([], "me").length).toBe(11);
  });
  it("1か所で「はじめの一歩」。現在値は目標を超えない", () => {
    const b = get([place({ id: "1", name: "x", pref: "13", visits: [visitOn("2026-01-01")] })], "first");
    expect(b.earned).toBe(true);
    expect(b.cur).toBe(1);
  });
  it("都道府県の数で 10県めぐり", () => {
    const ps = Array.from({ length: 10 }, (_, i) => place({ id: `p${i}`, name: `p${i}`, pref: String(i + 1).padStart(2, "0"), visits: [visitOn("2026-01-01")] }));
    expect(get(ps, "pref10").earned).toBe(true);
    expect(get(ps.slice(0, 9), "pref10")).toMatchObject({ earned: false, cur: 9 });
  });
  it("ひとつの地方を埋めると 地方コンプリート", () => {
    const shikoku = REGIONS.find((r) => r.name === "四国")!;
    const ps = shikoku.prefs.map((id) => place({ id, name: id, pref: id, visits: [visitOn("2026-01-01")] }));
    expect(get(ps, "reg1").earned).toBe(true);
    expect(regionProgress(ps).find((r) => r.name === "四国")).toMatchObject({ done: 4, total: 4 });
  });
  it("同じ場所に5回で おなじみさん / 家族みんなで10回 / 1年に10回", () => {
    const vs = Array.from({ length: 10 }, (_, i) => visitOn(`2026-0${(i % 9) + 1}-1${i}`, undefined, ["family"]));
    const p = place({ id: "1", name: "x", pref: "13", visits: vs });
    expect(get([p], "again").earned).toBe(true);
    expect(get([p], "fam10").earned).toBe(true);
    expect(get([p], "year10").earned).toBe(true);
  });
  it("自分が「また行きたい」にした場所の数 / 海外デビュー", () => {
    const ps = Array.from({ length: 10 }, (_, i) => place({ id: `p${i}`, name: `p${i}`, country: "US", visits: [visitOn("2026-01-01", 1)] }));
    expect(get(ps, "fav10").earned).toBe(true);
    expect(get(ps, "abroad").earned).toBe(true);
    expect(get(ps, "pref10").earned).toBe(false);
  });
  it("記録の前後で比べ、増えた称号だけを返す", () => {
    const before = [place({ id: "1", name: "x", pref: "13", visits: [visitOn("2026-01-01")] })];
    expect(newlyEarned([], before, "me").map((b) => b.id)).toEqual(["first"]);
    const after = [...before, place({ id: "2", name: "y", country: "US", visits: [visitOn("2026-02-01")] })];
    expect(newlyEarned(before, after, "me").map((b) => b.id)).toEqual(["abroad"]);
  });
});
