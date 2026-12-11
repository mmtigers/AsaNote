import { describe, expect, it } from "vitest";
import {
  countriesByCount,
  dominantCountry,
  drankDrinks,
  monthGrid,
  monthKey,
  monthStats,
  originCounts,
  prefCount,
  searchDrinks,
  shiftMonth,
} from "./stats";
import { abroad, drink, japan, tasting } from "./testData";

describe("月とカレンダー", () => {
  it("monthKey / shiftMonth(年をまたぐ)", () => {
    expect(monthKey("2026-12-11")).toBe("2026-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-03", -14)).toBe("2025-01");
    expect(shiftMonth("2026-03", 0)).toBe("2026-03");
  });

  it("monthGrid: 日曜始まりで、1日の前の空きマスと日付", () => {
    const dec = monthGrid("2026-12"); // 2026-12-01 は火曜
    expect(dec.blanks).toBe(2);
    expect(dec.dates).toHaveLength(31);
    expect(dec.dates[0]).toBe("2026-12-01");
    expect(dec.dates[30]).toBe("2026-12-31");
    const feb = monthGrid("2027-02"); // 2027-02-01 は月曜
    expect(feb.blanks).toBe(1);
    expect(feb.dates).toHaveLength(28);
    expect(monthGrid("2028-02").dates).toHaveLength(29);
  });
});

describe("monthStats(今月の飲んだ日・量・杯数のめやす)", () => {
  it("同じ日の複数の記録は1日。塗りの濃さはその日の量の最大。杯数は 1 / 2.5 / 4 の合計", () => {
    const ts = [
      tasting("a", { tastedOn: "2026-12-03", cups: 1 }),
      tasting("b", { tastedOn: "2026-12-03", cups: 3 }),
      tasting("c", { tastedOn: "2026-12-10", cups: 2 }),
      tasting("d", { tastedOn: "2026-11-30", cups: 3 }),
    ];
    const s = monthStats(ts, "2026-12");
    expect(s.dayCount).toBe(2);
    expect(s.days.get("2026-12-03")).toBe(3);
    expect(s.days.get("2026-12-10")).toBe(2);
    expect(s.days.has("2026-11-30")).toBe(false);
    expect(s.cupsApprox).toBe(1 + 4 + 2.5);
  });

  it("記録がなければ 0", () => {
    expect(monthStats([], "2026-12")).toEqual({ days: new Map(), dayCount: 0, cupsApprox: 0 });
  });
});

describe("drankDrinks(飲んだお酒)", () => {
  const sake = drink({ id: "s", kind: "sake", name: "山のしずく" });
  const wine = drink({ id: "w", kind: "wine", name: "丘の赤" });
  const family = drink({ id: "f", kind: "sake", name: "雪あかり", shared: true, createdBy: "wife" });
  const unseen = drink({ id: "u", kind: "beer", name: "未記録" });
  const ts = [
    tasting("s", { tastedOn: "2026-11-01" }),
    tasting("s", { tastedOn: "2026-12-05" }),
    tasting("w", { tastedOn: "2026-12-09" }),
    tasting("f", { tastedOn: "2026-12-20", createdBy: "wife" }), // 家族の記録は、自分の「飲んだお酒」に入れない
    tasting("f", { tastedOn: "2026-12-01" }),
  ];

  it("自分が記録を付けたお酒を、最近飲んだ順に。回数と最後に飲んだ日つき", () => {
    const list = drankDrinks([sake, wine, family, unseen], ts, "me");
    expect(list.map((x) => x.drink.id)).toEqual(["w", "s", "f"]);
    expect(list.find((x) => x.drink.id === "s")).toMatchObject({ count: 2, lastOn: "2026-12-05" });
    expect(list.find((x) => x.drink.id === "f")).toMatchObject({ count: 1, lastOn: "2026-12-01" });
  });

  it("種類でしぼれる", () => {
    expect(drankDrinks([sake, wine, family], ts, "me", "wine").map((x) => x.drink.id)).toEqual(["w"]);
    expect(drankDrinks([sake, wine, family], ts, "me", "sake").map((x) => x.drink.id)).toEqual(["s", "f"]);
  });

  it("同じ日なら名前順", () => {
    const a = drink({ id: "a", name: "あ" });
    const b = drink({ id: "b", name: "い" });
    const same = [tasting("b", { tastedOn: "2026-12-01" }), tasting("a", { tastedOn: "2026-12-01" })];
    expect(drankDrinks([b, a], same, "me").map((x) => x.drink.id)).toEqual(["a", "b"]);
  });
});

describe("searchDrinks", () => {
  const items = [{ name: "山のしずく 純米吟醸" }, { name: "雪あかり 純米" }, { name: "港町12年" }];
  it("名前に文字を含むお酒", () => {
    expect(searchDrinks(items, "純米").map((x) => x.name)).toEqual(["山のしずく 純米吟醸", "雪あかり 純米"]);
    expect(searchDrinks(items, "ない")).toEqual([]);
  });
  it("空の文字(空白だけも)ではしぼらない", () => {
    expect(searchDrinks(items, "")).toHaveLength(3);
    expect(searchDrinks(items, "  ")).toHaveLength(3);
  });
});

describe("産地の数", () => {
  const drinks = [
    drink({ origin: japan("15") }),
    drink({ origin: japan("15") }),
    drink({ origin: japan("28") }),
    drink({ origin: japan("01") }),
    drink({ origin: abroad("250", "ボルドー") }),
    drink({ origin: abroad("250", "ボルドー") }),
    drink({ origin: abroad("250", "シャンパーニュ") }),
    drink({ origin: abroad("sct", "アイラ") }),
    drink({ origin: abroad("056") }),
    drink({}),
  ];

  it("国・都道府県・国の中の産地・地方ごとに本数を数える(産地のないお酒は数えない)", () => {
    const c = originCounts(drinks);
    expect(c.countries.get("392")).toBe(4);
    expect(c.countries.get("250")).toBe(3);
    expect(c.countries.get("sct")).toBe(1);
    expect(c.countries.get("056")).toBe(1);
    expect(c.prefs.get("15")).toBe(2);
    expect(c.prefs.get("28")).toBe(1);
    expect(prefCount(c)).toBe(3);
    expect(c.regions.get("250")?.get("ボルドー")).toBe(2);
    expect(c.regions.get("250")?.get("シャンパーニュ")).toBe(1);
    expect(c.regions.get("056")).toBeUndefined();
    expect(c.areas.get(3)).toBe(2); // 中部(新潟)
    expect(c.areas.get(4)).toBe(1); // 近畿(兵庫)
    expect(c.areas.get(0)).toBe(1); // 北海道
  });

  it("国のチップの並び: 本数の多い順。同じならリストの先の国", () => {
    const c = originCounts(drinks);
    expect(countriesByCount(c.countries)).toEqual([
      { id: "392", count: 4 },
      { id: "250", count: 3 },
      { id: "sct", count: 1 }, // スコットランドはベルギーより、リストの先
      { id: "056", count: 1 },
    ]);
  });

  it("その日のお酒の国: 本数がいちばん多い国。産地のないお酒だけなら null", () => {
    expect(dominantCountry([drink({ origin: abroad("250") }), drink({ origin: abroad("250") }), drink({ origin: japan("13") })])).toBe("250");
    expect(dominantCountry([drink({ origin: japan("13") }), drink({ origin: abroad("250") })])).toBe("392");
    expect(dominantCountry([drink({})])).toBeNull();
    expect(dominantCountry([])).toBeNull();
  });
});
