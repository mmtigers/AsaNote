import { describe, expect, it } from "vitest";
import maps from "@/data/maps.json";
import { COUNTRIES, JAPAN, PREF_IDS, REGIONS } from "./origins";
import { JAPAN_MAP, countryMap, japanViewBox, projectToCountryMap, regionPoints } from "./maps";

describe("地図データ", () => {
  it("日本は47都道府県すべての形を持つ", () => {
    expect(Object.keys(JAPAN_MAP.prefs).sort()).toEqual([...PREF_IDS].sort());
    for (const id of PREF_IDS) expect(JAPAN_MAP.prefs[id]?.d.length, id).toBeGreaterThan(20);
  });

  it("日本以外の、選べる国すべての地図を持つ(日本は都道府県の地図)", () => {
    for (const c of COUNTRIES) {
      if (c.id === JAPAN) continue;
      const map = countryMap(c.id);
      expect(map, c.name).not.toBeNull();
      expect(map!.d.length, c.name).toBeGreaterThan(100);
      expect(map!.d, c.name).not.toContain("NaN");
    }
  });

  it("地図の大きさは、アプリに同梱できる範囲(約320KB のめやす)", () => {
    expect(JSON.stringify(maps).length).toBeLessThan(330_000);
  });

  it("国の中の産地の点は、その国の地図の枠のなかに入る", () => {
    for (const country of Object.keys(REGIONS)) {
      const map = countryMap(country)!;
      for (const p of regionPoints(country)) {
        expect(p.x, `${country} ${p.name}`).toBeGreaterThan(-5);
        expect(p.x, `${country} ${p.name}`).toBeLessThan(map.w + 5);
        expect(p.y, `${country} ${p.name}`).toBeGreaterThan(-5);
        expect(p.y, `${country} ${p.name}`).toBeLessThan(map.h + 5);
      }
    }
  });

  it("緯度が高いほど、上(y が小さい)に置く。東ほど右に置く", () => {
    const map = countryMap("250")!;
    const north = projectToCountryMap(map, 50, 2);
    const south = projectToCountryMap(map, 43, 2);
    expect(north.y).toBeLessThan(south.y);
    expect(projectToCountryMap(map, 46, 6).x).toBeGreaterThan(projectToCountryMap(map, 46, 0).x);
  });
});

describe("japanViewBox", () => {
  it("全国は地図全体", () => {
    expect(japanViewBox(null)).toBe(`0 0 ${JAPAN_MAP.w} ${JAPAN_MAP.h}`);
  });
  it("地方を選ぶと、全体より小さな範囲になる", () => {
    const [, , w, h] = japanViewBox(0).split(" ").map(Number);
    expect(w! * h!).toBeLessThan(JAPAN_MAP.w * JAPAN_MAP.h);
  });
});
