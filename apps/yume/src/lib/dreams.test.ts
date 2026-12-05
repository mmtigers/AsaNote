import { describe, expect, it } from "vitest";
import {
  UNDECIDED,
  ageOptions,
  bandOf,
  bandScale,
  colorOf,
  emojiOf,
  filterDreams,
  fulfilledDreams,
  groupDreams,
  labelText,
  layoutSky,
  planSky,
  sectionRange,
  targetYearOf,
  whenText,
  yearOptions,
  type AgePerson,
  type Dream,
  type DreamWhen,
} from "./dreams";

const Y = 2026;
const momo: AgePerson = { kind: "child", id: "c1", name: "ももちゃん", birthYear: 2020, currentAge: 6 };
const papa: AgePerson = { kind: "user", id: "u-papa", name: "パパ", birthYear: 1980, currentAge: 46 };
const people = [momo, papa];

function when(patch: Partial<DreamWhen>): DreamWhen {
  return { ...UNDECIDED, ...patch };
}

let seq = 0;
function dream(patch: Partial<Dream> = {}): Dream {
  seq += 1;
  return {
    id: `d${seq}`,
    createdBy: "u-mama",
    title: `ゆめ${seq}`,
    memo: "",
    label: "family",
    when: UNDECIDED,
    color: null,
    emoji: null,
    fulfilledOn: null,
    fulfilledNote: null,
    createdAt: `2026-01-01T00:00:${String(seq).padStart(2, "0")}Z`,
    ...patch,
  };
}

describe("目安の年と、いつごろの表示", () => {
  it("年はその年、年齢は生まれ年 + 年齢", () => {
    expect(targetYearOf(when({ kind: "year", year: 2030 }), people)).toBe(2030);
    expect(targetYearOf(when({ kind: "age", age: 8, childId: "c1" }), people)).toBe(2028);
    expect(targetYearOf(when({ kind: "age", age: 60, userId: "u-papa" }), people)).toBe(2040);
  });

  it("きっかけ・未定・相手が選べない年齢は、計算できない", () => {
    expect(targetYearOf(when({ kind: "trigger", trigger: "ボーナスが入ったら" }), people)).toBeNull();
    expect(targetYearOf(UNDECIDED, people)).toBeNull();
    expect(targetYearOf(when({ kind: "age", age: 8, childId: "gone" }), people)).toBeNull();
  });

  it("表示の文", () => {
    expect(whenText(when({ kind: "year", year: 2030 }), people)).toBe("2030年ごろ");
    expect(whenText(when({ kind: "age", age: 8, childId: "c1" }), people)).toBe("ももちゃんが8歳 → 2028年ごろ");
    expect(whenText(when({ kind: "age", age: 60, userId: "u-papa" }), people)).toBe("パパが60歳 → 2040年ごろ");
    expect(whenText(when({ kind: "age", age: 8, childId: "gone" }), people)).toBe("8歳になったら");
    expect(whenText(when({ kind: "trigger", trigger: "ボーナスが入ったら" }), people)).toBe("ボーナスが入ったら");
    expect(whenText(UNDECIDED, people)).toBe("いつか");
  });
});

describe("風船の色・絵・ラベル", () => {
  it("色を選ばなければ、誰の夢かで決まる色", () => {
    expect(colorOf({ color: null, label: "family" })).toBe("sky");
    expect(colorOf({ color: null, label: "couple" })).toBe("pink");
    expect(colorOf({ color: null, label: "self" })).toBe("yellow");
    expect(colorOf({ color: "green", label: "self" })).toBe("green");
  });

  it("絵が無ければ ✨", () => {
    expect(emojiOf({ emoji: null })).toBe("✨");
    expect(emojiOf({ emoji: "🏰" })).toBe("🏰");
  });

  it("「自分」は作った人の呼び名(無いときは「作った人」)", () => {
    const names = new Map([["u-mama", "ママ"]]);
    expect(labelText({ label: "self", createdBy: "u-mama" }, names)).toBe("ママ");
    expect(labelText({ label: "self", createdBy: "u-papa" }, names)).toBe("作った人");
    expect(labelText({ label: "family", createdBy: "u-mama" }, names)).toBe("家族みんな");
    expect(labelText({ label: "couple", createdBy: "u-mama" }, names)).toBe("夫婦");
  });
});

describe("filterDreams", () => {
  const items = [dream({ label: "family" }), dream({ label: "couple" }), dream({ label: "self" }), dream({ label: "self", createdBy: "u-papa" })];

  it("すべて・家族みんな・夫婦", () => {
    expect(filterDreams(items, "all", "u-mama")).toHaveLength(4);
    expect(filterDreams(items, "family", "u-mama").map((d) => d.label)).toEqual(["family"]);
    expect(filterDreams(items, "couple", "u-mama").map((d) => d.label)).toEqual(["couple"]);
  });

  it("「自分」は、ログイン中の人が作った「自分」のゆめだけ", () => {
    expect(filterDreams(items, "self", "u-mama")).toEqual([items[2]]);
    expect(filterDreams(items, "self", "u-papa")).toEqual([items[3]]);
  });
});

describe("時期の区切り", () => {
  it("今年と比べて決める。過ぎたものは「今年まで」", () => {
    expect(bandOf(2020, Y)).toBe("thisYear");
    expect(bandOf(2026, Y)).toBe("thisYear");
    expect(bandOf(2027, Y)).toBe("nextYear");
    expect(bandOf(2028, Y)).toBe("soon");
    expect(bandOf(2031, Y)).toBe("soon");
    expect(bandOf(2032, Y)).toBe("later");
    expect(bandOf(2036, Y)).toBe("later");
    expect(bandOf(2037, Y)).toBe("far");
  });

  it("見出しの年の範囲と、空の目盛り", () => {
    expect(sectionRange("thisYear", Y)).toBe("〜2026年");
    expect(sectionRange("nextYear", Y)).toBe("2027年");
    expect(sectionRange("soon", Y)).toBe("2028〜2031年");
    expect(sectionRange("later", Y)).toBe("2032〜2036年");
    expect(sectionRange("far", Y)).toBe("2037年〜");
    expect(sectionRange("trigger", Y)).toBe("");
    expect(bandScale("thisYear", Y)).toBe("〜2026");
    expect(bandScale("soon", Y)).toBe("2028〜");
    expect(bandScale("far", Y)).toBe("2037〜");
  });

  it("見出しの順に並べ、中は目安の年の近い順・同じ年は新しい順。項目の無い見出しは出さず、叶ったものは入れない", () => {
    const a = dream({ when: when({ kind: "year", year: 2030 }) });
    const b = dream({ when: when({ kind: "age", age: 8, childId: "c1" }) }); // 2028
    const c = dream({ when: when({ kind: "year", year: 2028 }) }); // b より新しい
    const d = dream({ when: when({ kind: "trigger", trigger: "家を買ったら" }) });
    const e = dream({ when: UNDECIDED });
    const f = dream({ when: when({ kind: "age", age: 8, childId: "gone" }) });
    const g = dream({ when: when({ kind: "year", year: 2020 }) });
    const done = dream({ when: when({ kind: "year", year: 2026 }), fulfilledOn: "2026-08-10" });
    const sections = groupDreams([a, b, c, d, e, f, g, done], people, Y);
    expect(sections.map((s) => s.key)).toEqual(["thisYear", "soon", "trigger", "undecided"]);
    expect(sections[0]!.dreams).toEqual([g]);
    expect(sections[1]!.dreams).toEqual([c, b, a]);
    expect(sections[2]!.dreams).toEqual([d]);
    expect(sections[3]!.dreams).toEqual([f, e]);
  });

  it("叶ったことは、叶った日の新しい順", () => {
    const a = dream({ fulfilledOn: "2026-01-02" });
    const b = dream({ fulfilledOn: "2026-08-10" });
    const c = dream();
    expect(fulfilledDreams([a, b, c])).toEqual([b, a]);
  });
});

describe("planSky", () => {
  it("空は目安の年の近い順に最大9個、地面は時期の無いゆめの新しい順に最大3個。残りは数だけ", () => {
    const dated = Array.from({ length: 11 }, (_, i) => dream({ when: when({ kind: "year", year: 2040 - i }) }));
    const undated = Array.from({ length: 4 }, () => dream({ when: UNDECIDED }));
    const done = dream({ fulfilledOn: "2026-05-05" });
    const plan = planSky([...dated, ...undated, done], people, Y);
    expect(plan.sky).toHaveLength(9);
    expect(plan.sky[0]!.dream).toBe(dated[10]);
    expect(plan.sky[0]!.band).toBe("soon");
    expect(plan.sky.some((s) => s.dream === dated[0])).toBe(false);
    expect(plan.ground).toEqual([undated[3], undated[2], undated[1]]);
    expect(plan.hidden).toBe(3);
    expect(plan.fulfilled).toBe(1);
  });

  it("叶ったゆめは、空にも地面にも出さない", () => {
    const plan = planSky([dream({ when: when({ kind: "year", year: 2027 }), fulfilledOn: "2026-01-01" })], people, Y);
    expect(plan.sky).toEqual([]);
    expect(plan.ground).toEqual([]);
    expect(plan.hidden).toBe(0);
  });

  it("同じ帯は名札が重ならない間隔、隣の帯は上の名札が下の玉にかからない間隔で置く", () => {
    const rows = [
      { id: "g1", row: -1 as const },
      { id: "g2", row: -1 as const },
      { id: "a", row: 0 as const },
      { id: "b", row: 1 as const },
      { id: "c", row: 2 as const },
      { id: "e", row: 3 as const },
      { id: "f", row: 4 as const },
      { id: "h", row: 4 as const },
    ];
    const spots = layoutSky(rows);
    for (const x of rows) {
      const sx = spots.get(x.id)!;
      expect(sx.lift).toBe(0);
      expect(sx.leftPercent).toBeGreaterThanOrEqual(x.row === -1 ? 44 : 26);
      expect(sx.leftPercent).toBeLessThanOrEqual(84);
      for (const y of rows) {
        if (x.id >= y.id) continue;
        const gap = Math.abs(sx.leftPercent - spots.get(y.id)!.leftPercent);
        if (x.row === y.row) expect(gap).toBeGreaterThanOrEqual(26);
        else if (Math.abs(x.row - y.row) === 1) expect(gap).toBeGreaterThanOrEqual(19);
      }
    }
    // 同じ並びなら、同じ位置。
    expect(layoutSky(rows)).toEqual(spots);
  });

  it("同じ帯に入りきらないときは、互い違いに上へずらす", () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({ id: `x${i}`, row: 2 as const }));
    const lifts = [...layoutSky(rows).values()].map((s) => s.lift);
    expect(lifts).toContain(14);
    expect(lifts).toContain(0);
  });
});

describe("足す画面の選択肢", () => {
  it("年は今年〜60年先", () => {
    const years = yearOptions(Y, null);
    expect(years[0]).toBe(2026);
    expect(years.at(-1)).toBe(2086);
    expect(years).toHaveLength(61);
  });

  it("年齢は今の年齢の次〜100歳", () => {
    const ages = ageOptions(momo, null);
    expect(ages[0]).toBe(7);
    expect(ages.at(-1)).toBe(100);
  });

  it("今の値が範囲の外でも、選択肢に残す(昔に足したゆめを直すとき)", () => {
    expect(yearOptions(Y, 2020)[0]).toBe(2020);
    expect(ageOptions(momo, 5)[0]).toBe(5);
  });
});
