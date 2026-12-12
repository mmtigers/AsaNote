import { describe, expect, it } from "vitest";
import { cityCounts, firstTimePrefsInYear, heatLevel, prefCounts, totals, yearList, yearSummary } from "./stats";
import { place, visitOn } from "./testData";

const ps = [
  place({ id: "1", name: "姫路城", pref: "28", city: "姫路市", visits: [visitOn("2025-03-01"), visitOn("2026-03-10")] }),
  place({ id: "2", name: "有馬温泉", pref: "28", city: "神戸市", visits: [visitOn("2026-03-10"), visitOn("2026-03-20")] }),
  place({ id: "3", name: "金閣寺", pref: "26", visits: [visitOn("2026-04-01")] }),
  place({ id: "4", name: "ワイキキ", country: "US", visits: [visitOn("2026-08-01")] }),
  place({ id: "5", name: "松江城", pref: "32", wanted: true }),
];

describe("heatLevel", () => {
  it("0 / 1 / 2〜3 / 4〜6 / 7以上の5段階", () => {
    expect([0, 1, 2, 3, 4, 6, 7, 20].map(heatLevel)).toEqual([0, 1, 2, 2, 3, 3, 4, 4]);
  });
});

describe("集計", () => {
  it("都道府県ごとの回数(行きたいは数えない)", () => {
    expect(prefCounts(ps)).toEqual({ "26": 1, "28": 4 });
  });
  it("同じ場所の同じ日は1回、別の場所の同じ日は別に数える", () => {
    const dup = [place({ id: "d", name: "d", pref: "13", visits: [visitOn("2026-01-01"), visitOn("2026-01-01")] })];
    expect(prefCounts(dup)).toEqual({ "13": 1 });
  });
  it("市区町村ごとの回数", () => {
    expect(cityCounts(ps, "28")).toEqual({ 姫路市: 2, 神戸市: 2 });
  });
  it("行った都道府県・場所・国の数", () => {
    expect(totals(ps)).toEqual({ prefs: 2, places: 4, countries: 1 });
  });
});

describe("年ごと", () => {
  it("年のチップ(新しい年が先)", () => {
    expect(yearList(ps)).toEqual([
      { year: 2026, visits: 5 },
      { year: 2025, visits: 1 },
    ]);
  });
  it("同じ月の同じ場所は1つにして、先の日を出す", () => {
    const y = yearSummary(ps, 2026);
    expect(y.visits).toBe(5);
    expect(y.places).toBe(4);
    expect(y.monthsFilled).toBe(3);
    const mar = y.months[2]!;
    expect(mar.placeIds.sort()).toEqual(["1", "2"]);
    expect(mar.firstDay).toBe("2026-03-10");
    expect(y.months[0]!.placeIds).toEqual([]);
  });
  it("その年に初めて行った県の数", () => {
    expect(firstTimePrefsInYear(ps, 2026)).toBe(1);
    expect(firstTimePrefsInYear(ps, 2025)).toBe(1);
  });
});
