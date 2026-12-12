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
    const filled = first.items.map((it, i) => place({ id: `f${i}`, name: it[2], pref: it[1], visits: [visitOn("2026-01-01")] }));
    expect(completedPrefGroups(filled)).toBeGreaterThanOrEqual(1);
    expect(completedPrefGroups([])).toBe(0);
  });
});
