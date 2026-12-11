import { describe, expect, it } from "vitest";
import {
  AREAS,
  COUNTRIES,
  MAIN_COUNTRY_IDS,
  OTHER_COUNTRIES,
  PREF_IDS,
  PREF_NAMES,
  REGIONS,
  SCOTLAND,
  areaIndexOfPref,
  countryName,
  defaultCountry,
  flag,
  isValidOrigin,
  originText,
  prefName,
  regionsOf,
} from "./origins";

describe("origins", () => {
  it("国は重ならず、代表的な10か国と、ほかの国に分かれる", () => {
    expect(new Set(COUNTRIES.map((c) => c.id)).size).toBe(COUNTRIES.length);
    expect(MAIN_COUNTRY_IDS).toHaveLength(10);
    expect(OTHER_COUNTRIES.some((c) => MAIN_COUNTRY_IDS.includes(c.id))).toBe(false);
    expect(OTHER_COUNTRIES.length + MAIN_COUNTRY_IDS.length).toBe(COUNTRIES.length);
    // SPEC §4.1: スコットランドは「ほかの国」の先頭
    expect(OTHER_COUNTRIES[0]?.id).toBe(SCOTLAND);
  });

  it("国名と国旗", () => {
    expect(countryName("250")).toBe("フランス");
    expect(countryName(SCOTLAND)).toBe("スコットランド");
    expect(countryName("999")).toBe("");
    expect(countryName(null)).toBe("");
    expect(flag("392")).toBe("🇯🇵");
    expect(flag("826")).toBe("🇬🇧");
    expect(flag("999")).toBe("🏳️");
    expect(flag(null)).toBe("🏳️");
    // スコットランドの旗は 🏴 + tag 文字(gbsct)+ 終端
    expect([...flag(SCOTLAND)].map((c) => c.codePointAt(0)?.toString(16))).toEqual([
      "1f3f4", "e0067", "e0062", "e0073", "e0063", "e0074", "e007f",
    ]);
  });

  it("都道府県は47で、地方がすべてを1回ずつ覆う", () => {
    expect(PREF_NAMES).toHaveLength(47);
    expect(PREF_IDS[0]).toBe("01");
    expect(PREF_IDS[46]).toBe("47");
    expect(prefName("13")).toBe("東京");
    expect(prefName("28")).toBe("兵庫");
    expect(prefName("48")).toBe("");
    expect(prefName(null)).toBe("");
    const all = AREAS.flatMap((a) => a.prefs);
    expect(all).toEqual(PREF_IDS);
    expect(AREAS.map((a) => a.name)).toEqual(["北海道", "東北", "関東", "中部", "近畿", "中国", "四国", "九州・沖縄"]);
    expect(areaIndexOfPref("28")).toBe(4);
    expect(areaIndexOfPref("47")).toBe(7);
    expect(areaIndexOfPref(null)).toBe(-1);
  });

  it("産地の候補は SPEC §4.1 の表どおり(国ごとの数)", () => {
    const sizes = Object.fromEntries(Object.entries(REGIONS).map(([c, rs]) => [c, rs.length]));
    expect(sizes).toEqual({
      "250": 9, "380": 8, "724": 6, "276": 4, "620": 3, sct: 6, "826": 3,
      "840": 5, "036": 4, "554": 3, "152": 3, "032": 2, "710": 1,
    });
    for (const [country, regions] of Object.entries(REGIONS)) {
      expect(COUNTRIES.some((c) => c.id === country)).toBe(true);
      expect(new Set(regions.map((r) => r.name)).size).toBe(regions.length);
      for (const r of regions) {
        expect(Math.abs(r.lat)).toBeLessThanOrEqual(90);
        expect(Math.abs(r.lon)).toBeLessThanOrEqual(180);
      }
    }
    expect(regionsOf("250")[0]?.name).toBe("ボルドー");
    expect(regionsOf("392")).toEqual([]);
    expect(regionsOf(null)).toEqual([]);
  });

  it("日本酒は、国の既定が日本", () => {
    expect(defaultCountry("sake")).toBe("392");
    expect(defaultCountry("wine")).toBeNull();
  });

  it("産地の表示", () => {
    expect(originText({ country: "392", pref: "15", region: null })).toBe("新潟");
    expect(originText({ country: "392", pref: null, region: null })).toBe("日本");
    expect(originText({ country: "250", pref: null, region: "ボルドー" })).toBe("フランス・ボルドー");
    expect(originText({ country: "056", pref: null, region: null })).toBe("ベルギー");
    expect(originText({ country: SCOTLAND, pref: null, region: "アイラ" })).toBe("スコットランド・アイラ");
    expect(originText({ country: null, pref: null, region: null })).toBe("");
    expect(originText(null)).toBe("");
  });

  it("産地の組み合わせの検査", () => {
    const o = (country: string | null, pref: string | null = null, region: string | null = null) => ({ country, pref, region });
    expect(isValidOrigin(o(null))).toBe(true);
    expect(isValidOrigin(o("392", "13"))).toBe(true);
    expect(isValidOrigin(o("250", null, "ボルドー"))).toBe(true);
    expect(isValidOrigin(o("056"))).toBe(true);
    expect(isValidOrigin(o(null, "13"))).toBe(false);
    expect(isValidOrigin(o("250", "13"))).toBe(false);
    expect(isValidOrigin(o("392", "48"))).toBe(false);
    expect(isValidOrigin(o("250", null, "アイラ"))).toBe(false);
    expect(isValidOrigin(o(SCOTLAND, null, "アイラ"))).toBe(true);
    expect(isValidOrigin(o("999"))).toBe(false);
  });
});
