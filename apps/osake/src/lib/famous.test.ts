import { describe, expect, it } from "vitest";
import { FAMOUS_DRINKS, NEAR_BADGES, drankNameSet, famousProgress, famousToConsider, normalizeName } from "./famous";
import { KINDS } from "./kinds";
import { REGIONS, isValidOrigin } from "./origins";
import { drink } from "./testData";

describe("FAMOUS_DRINKS(有名なお酒のリスト)", () => {
  it("種類ごとに 10〜15本。名前も id も重ならない", () => {
    for (const k of KINDS) {
      const n = FAMOUS_DRINKS.filter((f) => f.kind === k).length;
      expect(n, k).toBeGreaterThanOrEqual(10);
      expect(n, k).toBeLessThanOrEqual(15);
    }
    expect(new Set(FAMOUS_DRINKS.map((f) => f.id)).size).toBe(FAMOUS_DRINKS.length);
    expect(new Set(FAMOUS_DRINKS.map((f) => normalizeName(f.name))).size).toBe(FAMOUS_DRINKS.length);
  });

  it("産地は正しい組み合わせで、ワインの色はワインだけに付く", () => {
    for (const f of FAMOUS_DRINKS) {
      expect(isValidOrigin(f.origin), f.name).toBe(true);
      expect(f.origin.country, f.name).not.toBeNull();
      if (f.origin.region) expect(REGIONS[f.origin.country ?? ""]?.some((r) => r.name === f.origin.region), f.name).toBe(true);
      expect(f.wineColor !== null, f.name).toBe(f.kind === "wine");
      expect(f.note.length, f.name).toBeGreaterThan(0);
    }
  });

  it("日本酒は日本だけ", () => {
    for (const f of FAMOUS_DRINKS.filter((x) => x.kind === "sake")) expect(f.origin.country).toBe("392");
  });
});

describe("名前の一致(空白・全角半角・大文字小文字を無視)", () => {
  it("normalizeName", () => {
    expect(normalizeName("ヱビス ビール")).toBe(normalizeName("ヱビスビール"));
    expect(normalizeName("ＩＰＡ")).toBe(normalizeName("ipa"));
    expect(normalizeName("ギネス　")).toBe("ギネス");
  });

  it("drankNameSet で、記録済みの名前を集める", () => {
    const set = drankNameSet([{ name: "ギネス" }, { name: "山崎 " }]);
    expect(set.has(normalizeName("山崎"))).toBe(true);
    expect(set.has(normalizeName("白州"))).toBe(false);
  });
});

describe("「飲みたい」の一覧", () => {
  const none = new Set<string>();

  it("記録したお酒は一覧から消える。〇 / 〇本 の数も変わる", () => {
    const all = famousToConsider(none, "all", {});
    expect(all).toHaveLength(FAMOUS_DRINKS.length);
    const drank = drankNameSet([drink({ name: "ギネス" }), drink({ name: "ヱビス ビール" })]);
    const left = famousToConsider(drank, "all", {});
    expect(left).toHaveLength(FAMOUS_DRINKS.length - 2);
    expect(left.some((e) => e.drink.name === "ギネス")).toBe(false);
    expect(famousProgress(drank, "all")).toEqual({ drunk: 2, total: FAMOUS_DRINKS.length });
    expect(famousProgress(drank, "beer").drunk).toBe(2);
    expect(famousProgress(drank, "sake").drunk).toBe(0);
  });

  it("好みがなければ、リストの順。すべて のときは種類ごとにまとめる", () => {
    const all = famousToConsider(none, "all", {});
    expect(all.every((e) => !e.near)).toBe(true);
    const kindsInOrder = all.map((e) => e.drink.kind);
    const collapsed = kindsInOrder.filter((k, i) => k !== kindsInOrder[i - 1]);
    expect(collapsed).toEqual([...KINDS]);
    const sake = famousToConsider(none, "sake", {});
    expect(sake.map((e) => e.drink.id)).toEqual(FAMOUS_DRINKS.filter((f) => f.kind === "sake").map((f) => f.id));
  });

  it("好みがあれば、好みに近い順で、上位3本に near が付く", () => {
    // 辛口(x=90)・しっかり(y=90)が好き
    const pref = { x: 90, y: 90, count: 3, text: "" };
    const list = famousToConsider(none, "sake", { sake: pref });
    expect(list).toHaveLength(10);
    expect(list.filter((e) => e.near)).toHaveLength(NEAR_BADGES);
    expect(list.slice(0, NEAR_BADGES).every((e) => e.near)).toBe(true);
    // いちばん近いのは 菊正宗 上撰(辛口5・しっかり4)
    expect(list[0]?.drink.name).toBe("菊正宗 上撰");
    const dist = (e: (typeof list)[number]) => Math.hypot(e.drink.axis * 20 - 10 - 90, e.drink.body * 20 - 10 - 90);
    const ds = list.map(dist);
    expect(ds).toEqual([...ds].sort((a, b) => a - b));
  });

  it("すべて のときは、種類ごとにその種類の好みで並べる(好みがない種類は札なし)", () => {
    const pref = { x: 10, y: 10, count: 3, text: "" };
    const all = famousToConsider(none, "all", { beer: pref });
    expect(all.filter((e) => e.near).every((e) => e.drink.kind === "beer")).toBe(true);
    expect(all.filter((e) => e.near)).toHaveLength(NEAR_BADGES);
  });

  it("全部飲んだら、空になる", () => {
    const drank = drankNameSet(FAMOUS_DRINKS.filter((f) => f.kind === "wine"));
    expect(famousToConsider(drank, "wine", {})).toEqual([]);
    expect(famousProgress(drank, "wine")).toEqual({ drunk: 10, total: 10 });
  });
});
