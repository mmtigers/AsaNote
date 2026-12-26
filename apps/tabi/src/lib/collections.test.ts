import { describe, expect, it } from "vitest";
import { COLLECTIONS as ALL, collectionProgress, completedPrefGroups, itemsByPref, itemsByRegion, itemsHitBy, matchItem } from "./collections";
import { place, visitOn } from "./testData";

const COLLECTIONS = ALL;
const sa = ALL[0]!;

describe("コレクションのデータ", () => {
  it("SA・PAは537か所、工場見学は161か所", () => {
    expect(sa.items.length).toBe(537);
    expect(COLLECTIONS[1]!.items.length).toBe(161);
  });
  it("地方ごとに分けても、数は変わらない", () => {
    expect(itemsByRegion(sa).reduce((n, r) => n + r.length, 0)).toBe(537);
  });
});

describe("一致", () => {
  const ebina = sa.items.find((it) => it[0] === "海老名SA")!;
  const mine = place({ id: "1", name: "海老名SA(下り)", pref: "14", visits: [visitOn("2026-01-01")] });
  it("都道府県が同じで、名前に項目のことばを含む場所が当たる", () => {
    expect(matchItem(ebina, [mine])?.id).toBe("1");
    expect(matchItem(ebina, [{ ...mine, pref: "13" }])).toBeNull();
  });
  it("行きたい・まだ行っていない場所は当たらない", () => {
    expect(matchItem(ebina, [{ ...mine, wanted: true }])).toBeNull();
    expect(matchItem(ebina, [{ ...mine, visits: [] }])).toBeNull();
  });
  it("進み具合は 埋まった枠 / 枠の数", () => {
    expect(collectionProgress(sa, [mine])).toEqual({ done: 1, total: 537 });
  });
  it("保存した場所が当たる項目を返す", () => {
    expect(itemsHitBy({ name: "海老名SA", pref: "14", country: "JP" }).map((h) => h.item[0])).toContain("海老名SA");
    expect(itemsHitBy({ name: "海老名SA", pref: null, country: "US" })).toEqual([]);
  });
  it("県の項目を全部埋めると数えられる", () => {
    const first = itemsByPref(sa.items)[0]!;
    const filled = first.items.map((it, i) => place({ id: `f${i}`, name: it[0], pref: it[1], visits: [visitOn("2026-01-01")] }));
    expect(completedPrefGroups(filled)).toBeGreaterThanOrEqual(1);
    expect(completedPrefGroups([])).toBe(0);
  });
});

describe("地名だけが同じ場所は、当てない", () => {
  const hits = (name: string, pref: string) => itemsHitBy({ name, pref, country: "JP" }).map((h) => h.item[0]);

  it("SA・PA は、名前が SA・PA のときだけ", () => {
    for (const [name, pref] of [
      ["姫路市宿泊型児童館 星の子館", "28"],
      ["姫路城", "28"],
      ["明石海峡大橋", "28"],
      ["廣田神社", "28"],
      ["海老名市立中央図書館", "14"],
    ] as const) {
      expect(hits(name, pref), name).toEqual([]);
    }
  });
  it("SA・PA のいろいろな書き方は当たる", () => {
    for (const name of ["姫路SA(下り)", "姫路サービスエリア (上り)", "山陽自動車道 姫路ＳＡ"]) expect(hits(name, "28"), name).toContain("姫路SA");
    expect(hits("EXPASA海老名(下り)", "14")).toContain("海老名SA");
    expect(hits("淡路島南PA", "28")).toEqual(["淡路島南PA"]);
    expect(hits("社パーキングエリア", "28")).toEqual(["社PA"]);
  });
  it("長い地名の SA・PA は、短い地名の枠にしない", () => {
    const longer = sa.items.find((it) => it[0] === "湾岸幕張PA")!;
    expect(hits("湾岸幕張PA", longer[1])).toEqual(["湾岸幕張PA"]);
  });
  it("工場見学は、地名だけでは当てない", () => {
    expect(hits("大山崎町歴史資料館", "27")).toEqual([]);
    expect(hits("富良野駅", "01")).toEqual([]);
    expect(hits("サントリー山崎蒸溜所", "27")).toEqual(["サントリー山崎"]);
    expect(hits("ニッカウヰスキー 余市蒸溜所", "01")).toEqual(["ニッカ余市"]);
    expect(hits("富良野チーズ工房", "01")).toEqual(["富良野チーズ"]);
  });
});
