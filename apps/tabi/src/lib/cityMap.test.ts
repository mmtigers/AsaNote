import { describe, expect, it } from "vitest";
import { PREF_IDS } from "@note/core/map/japan";
import { type CityMapData, loadCityMap, matchCounts } from "./cityMap";

const read = async (id: string): Promise<CityMapData> => {
  const d = await loadCityMap(id);
  if (!d) throw new Error(`${id} を読み込めません`);
  return d;
};

describe("市区町村の地図データ", () => {
  it("47県すべてあり、コードは県の番号で始まる", async () => {
    for (const id of PREF_IDS) {
      const d = await read(id);
      expect(d.cities.length, id).toBeGreaterThan(0);
      for (const c of d.cities) expect(c.c.startsWith(id), `${id} ${c.n}`).toBe(true);
      expect(d.cities.some((c) => c.d), id).toBe(true);
    }
  });

  it("政令指定都市は区をまとめた市になり、東京23区は区のまま", async () => {
    const hyogo = await read("28");
    expect(hyogo.cities.find((c) => c.n === "神戸市")?.c).toBe("28100");
    expect(hyogo.cities.some((c) => c.n === "東灘区")).toBe(false);
    const tokyo = await read("13");
    expect(tokyo.cities.some((c) => c.n === "渋谷区")).toBe(true);
  });

  it("県の番号からの読み込みと、変な番号の拒否", async () => {
    expect((await loadCityMap("28"))?.cities.length).toBeGreaterThan(30);
    expect(await loadCityMap("99")).toBeNull();
    expect(await loadCityMap("../x")).toBeNull();
  });

  it("名前ごとの回数を市区町村に当てはめ、地図にない名前は別に返す", async () => {
    const d = await read("28");
    const r = matchCounts(d, { 姫路市: 3, 神戸市: 1, どこか市: 2 });
    expect(r.byCode["28100"]).toBe(1);
    expect(Object.values(r.byCode)).toContain(3);
    expect(r.unmatched).toEqual(["どこか市"]);
  });
});
