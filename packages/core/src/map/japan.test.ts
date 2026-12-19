import { describe, expect, it } from "vitest";
import { JAPAN_MAP, PREF_IDS, REGIONS, boxOfPrefs, isPref, mainIslandBox, okinawaInset, prefBoxes, prefFullName, prefName, regionBox, regionIndexOfPref } from "./japan";

describe("日本地図(共通)", () => {
  it("47 都道府県の道筋と四角がそろっている", () => {
    expect(Object.keys(JAPAN_MAP.prefs).sort()).toEqual([...PREF_IDS]);
    for (const id of PREF_IDS) expect(JAPAN_MAP.prefs[id]?.d.length, id).toBeGreaterThan(10);
  });

  it("名前: 短い名前と正式な名前", () => {
    expect(prefName("26")).toBe("京都");
    expect(prefFullName("26")).toBe("京都府");
    expect(prefFullName("27")).toBe("大阪府");
    expect(prefFullName("13")).toBe("東京都");
    expect(prefFullName("01")).toBe("北海道");
    expect(prefFullName("14")).toBe("神奈川県");
    expect(prefFullName("99")).toBe("");
    expect(isPref("47")).toBe(true);
    expect(isPref("48")).toBe(false);
  });

  it("地方: 9つ(九州と沖縄は別)で、47県をちょうど1回ずつ含む", () => {
    expect(REGIONS).toHaveLength(9);
    expect(REGIONS.flatMap((r) => r.prefs)).toEqual([...PREF_IDS]);
    expect(regionIndexOfPref("46")).toBe(7);
    expect(regionIndexOfPref("47")).toBe(8);
    expect(regionIndexOfPref(null)).toBe(-1);
  });

  it("いちばん大きい島だけで四角を決める", () => {
    const small = "M0,0L2,0L2,2Z";
    const big = "M10,10L30,10L30,40L10,40Z";
    expect(mainIslandBox(small + big)).toEqual([10, 10, 30, 40]);
    expect(mainIslandBox("")).toBeNull();
  });

  it("沖縄は左上に移され、東京は本土だけで決まる", () => {
    const o = okinawaInset();
    expect(o.box[0]).toBe(10);
    expect(o.box[1]).toBe(84);
    expect(o.transform).toMatch(/^translate\(.+\) scale\(2\)$/);
    const boxes = prefBoxes();
    expect(boxes["47"]).toEqual(o.box);
    const tokyoAll = JAPAN_MAP.prefs["13"]!.bb;
    expect(boxes["13"]![3]).toBeLessThanOrEqual(tokyoAll[3]);
  });

  it("地方の表示範囲: 全国は47県の四角(余白つき)、地方はその県をすべて含む", () => {
    expect(regionBox(null)).toEqual(boxOfPrefs(PREF_IDS, 12));
    const all = regionBox(null, 0);
    for (const b of Object.values(prefBoxes())) {
      expect(b[0]).toBeGreaterThanOrEqual(all[0] - 1e-6);
      expect(b[2]).toBeLessThanOrEqual(all[0] + all[2] + 1e-6);
    }
    const kanto = regionBox(2, 0);
    const boxes = prefBoxes();
    for (const id of REGIONS[2]!.prefs) {
      const b = boxes[id]!;
      expect(b[0]).toBeGreaterThanOrEqual(kanto[0] - 1e-6);
      expect(b[2]).toBeLessThanOrEqual(kanto[0] + kanto[2] + 1e-6);
    }
    expect(boxOfPrefs([], 5)).toEqual([0, 0, JAPAN_MAP.w, JAPAN_MAP.h]);
  });
});
