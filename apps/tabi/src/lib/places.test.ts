import { describe, expect, it } from "vitest";
import { findSamePlace, isSamePlace, lastVisitedOn, normalizeName, sortByLastVisit, suggestPlaces, visitCount, wantedPlaces } from "./places";
import { place, visitOn } from "./testData";

describe("normalizeName", () => {
  it("全角半角・大文字小文字・空白をそろえる", () => {
    expect(normalizeName("ＳＡ　Ｅｂｉｎａ")).toBe(normalizeName("sa ebina"));
    expect(normalizeName("海老名 SA")).toBe("海老名sa");
  });
});

describe("isSamePlace", () => {
  const a = { name: "海老名SA", country: "JP", pref: "14", gPlaceId: null };
  it("場所のIDが同じなら、名前が違っても同じ場所", () => {
    expect(isSamePlace({ ...a, gPlaceId: "g1" }, { ...a, name: "えびな", gPlaceId: "g1" })).toBe(true);
    expect(isSamePlace({ ...a, gPlaceId: "g1" }, { ...a, gPlaceId: "g2" })).toBe(false);
  });
  it("IDがなければ、名前の正規化と都道府県で見る", () => {
    expect(isSamePlace(a, { ...a, name: "海老名ＳＡ" })).toBe(true);
    expect(isSamePlace(a, { ...a, pref: "13" })).toBe(false);
    expect(isSamePlace(a, { ...a, country: "US", pref: null })).toBe(false);
  });
});

describe("suggestPlaces", () => {
  const ps = [
    place({ id: "1", name: "姫路城", pref: "28", visits: [visitOn("2026-01-01")] }),
    place({ id: "2", name: "大阪城", pref: "27", visits: [visitOn("2026-01-02")] }),
    place({ id: "3", name: "城崎温泉", pref: "28", visits: [visitOn("2026-01-03")] }),
    place({ id: "4", name: "松江城", pref: "32", wanted: true }),
  ];
  it("前方一致を先に、部分一致を続けて出す。行きたいは含めない", () => {
    expect(suggestPlaces(ps, "城").map((p) => p.id)).toEqual(["3", "1", "2"]);
    expect(suggestPlaces(ps, "").length).toBe(0);
  });
});

describe("回数と並び", () => {
  it("同じ場所の同じ日が2件あっても1回と数える", () => {
    const p = place({ id: "1", name: "x", visits: [visitOn("2026-01-01"), visitOn("2026-01-01"), visitOn("2026-02-01")] });
    expect(visitCount(p)).toBe(2);
    expect(lastVisitedOn(p)).toBe("2026-02-01");
  });
  it("最後に行った日の新しい順に並べる", () => {
    const a = place({ id: "a", name: "A", visits: [visitOn("2026-01-01")] });
    const b = place({ id: "b", name: "B", visits: [visitOn("2026-03-01")] });
    expect(sortByLastVisit([a, b]).map((p) => p.id)).toEqual(["b", "a"]);
  });
  it("行きたいは足した日の新しい順", () => {
    const a = place({ id: "a", name: "A", wanted: true, createdAt: "2026-01-01T00:00:00Z" });
    const b = place({ id: "b", name: "B", wanted: true, createdAt: "2026-02-01T00:00:00Z" });
    expect(wantedPlaces([a, b]).map((p) => p.id)).toEqual(["b", "a"]);
  });
});

describe("findSamePlace(#616)", () => {
  const manual = place({ id: "m1", name: "海老名SA", pref: "14", visits: [visitOn("2026-01-01")] });
  const google = place({ id: "g1", name: "姫路城", pref: "28", gPlaceId: "G-HIME", visits: [visitOn("2026-01-01")] });
  const want = place({ id: "w1", name: "清水寺", pref: "26", wanted: true });
  const all = [manual, google, want];
  it("手で作った場所(IDなし)は、名前と都道府県が同じなら Google の候補とも同じ場所", () => {
    expect(findSamePlace(all, { name: "海老名ＳＡ", country: "JP", pref: "14", gPlaceId: "G-EBINA" })?.id).toBe("m1");
    expect(findSamePlace(all, { name: "海老名SA", country: "JP", pref: "13", gPlaceId: null })).toBeNull();
  });
  it("場所のIDがあれば、IDで見る", () => {
    expect(findSamePlace(all, { name: "ひめじじょう", country: "JP", pref: "28", gPlaceId: "G-HIME" })?.id).toBe("g1");
    expect(findSamePlace(all, { name: "姫路城", country: "JP", pref: "28", gPlaceId: "G-OTHER" })).toBeNull();
  });
  it("行きたいの場所は対象にしない", () => {
    expect(findSamePlace(all, { name: "清水寺", country: "JP", pref: "26", gPlaceId: null })).toBeNull();
  });
});
