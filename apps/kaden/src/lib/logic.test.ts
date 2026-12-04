import { describe, expect, it } from "vitest";
import { careItems, careStatus } from "./care";
import { CATALOG, CATALOG_KEYS, INCIDENTS } from "./catalog";
import { rankOf, titleOf } from "./company";
import { addDays, daysBetween, ds, mdLabel } from "./dates";
import {
  addHoliday,
  addReport,
  decideIncident,
  hire,
  markCare,
  parseState,
  sampleState,
  setStatus,
  startState,
  type Emp,
  type KadenState,
} from "./state";
import { shareText, thanksItems, totalHours } from "./thanks";
import { badgeOf, dayHours, fmtH, hash, jitter, monthOf, starOf, stats, usualDay } from "./work";

const TODAY = new Date(2026, 11, 4, 12); // 2026-12-04(金)
let n = 0;
const seqId = () => `id${++n}`;

function home(picks: { key: Emp["key"]; year?: number }[] = [{ key: "washer" }], family = 4): KadenState {
  return startState({ surname: "テスト", family, picks: picks.map((p) => ({ key: p.key, year: p.year ?? 2022 })) }, seqId);
}

describe("dates", () => {
  it("日付の文字列・日数・表示", () => {
    expect(ds(TODAY)).toBe("2026-12-04");
    expect(ds(addDays(TODAY, 28))).toBe("2027-01-01");
    expect(daysBetween("2026-11-30", "2026-12-04")).toBe(4);
    expect(mdLabel("2026-01-09")).toBe("1月9日");
  });
});

describe("はたらき時間(SPEC §5)", () => {
  it("ハッシュとゆらぎは決まった値で、0.85〜1.15に収まる", () => {
    expect(hash("abc")).toBe(hash("abc"));
    for (let i = 0; i < 200; i++) {
      const j = jitter(`seed${i}`);
      expect(j).toBeGreaterThanOrEqual(0.85);
      expect(j).toBeLessThanOrEqual(1.15);
    }
  });

  it("24時間動く家電は毎日24時間で、札は「毎日おしごと」", () => {
    const s = home([{ key: "fridge" }]);
    const e = s.emps[0]!;
    expect(dayHours(s, e, TODAY)).toBe(24);
    const m = monthOf(s, e, TODAY);
    expect(m.sum).toBe(24 * 4);
    expect(badgeOf(s, e, m, TODAY).label).toBe("毎日おしごと");
  });

  it("いつもの量 = 目安 × 季節 × 家族 × 使い方", () => {
    const s = home([{ key: "aircon" }], 6);
    const e = { ...s.emps[0]!, usage: "high" as const };
    // 12月の係数6、家族6人で 1+0.1×2、多め1.5
    expect(usualDay(s, e, TODAY)).toBeCloseTo(1 * 6 * 1.2 * 1.5);
  });

  it("「がんばった」は追加時間を足し、「おやすみ」は0にする(同じ日は後のほうが残る)", () => {
    let s = home([{ key: "washer" }]);
    const e = s.emps[0]!;
    const before = dayHours(s, e, TODAY);
    s = addReport(s, e.id, "extra", TODAY, undefined, seqId).state;
    expect(dayHours(s, e, TODAY)).toBeCloseTo(before + 1);
    s = addReport(s, e.id, "off", TODAY, undefined, seqId).state;
    expect(dayHours(s, e, TODAY)).toBe(0);
    expect(s.reports.filter((r) => r.kind === "extra")).toHaveLength(0);
  });

  it("家族旅行・修理中は0(24時間の家電は旅行中も動く)", () => {
    let s = home([{ key: "washer" }, { key: "fridge" }]);
    s = addHoliday(s, "2026-12-03", "2026-12-05", seqId);
    expect(dayHours(s, s.emps[0]!, TODAY)).toBe(0);
    expect(dayHours(s, s.emps[1]!, TODAY)).toBe(24);
    expect(badgeOf(s, s.emps[0]!, monthOf(s, s.emps[0]!, TODAY), TODAY).label).toBe("旅行でおやすみ");
    s = setStatus(s, s.emps[1]!.id, "hospital", TODAY);
    expect(dayHours(s, s.emps[1]!, TODAY)).toBe(0);
    expect(badgeOf(s, s.emps[1]!, monthOf(s, s.emps[1]!, TODAY), TODAY).label).toBe("修理中");
  });

  it("季節家電は係数0の月は「季節おやすみ」", () => {
    const s = home([{ key: "fan" }]);
    expect(badgeOf(s, s.emps[0]!, monthOf(s, s.emps[0]!, TODAY), TODAY).label).toBe("季節おやすみ");
  });

  it("いつもの120%以上は「がんばりすぎ」で、きょうの主役になる", () => {
    let s = home([{ key: "washer" }, { key: "tv" }]);
    for (let i = 0; i < 4; i++) s = addReport(s, s.emps[0]!.id, "extra", addDays(TODAY, -i), undefined, seqId).state;
    const list = stats(s, TODAY);
    const w = list.find((x) => x.e.key === "washer")!;
    expect(w.b.label).toBe("がんばりすぎ");
    expect(starOf(list, TODAY)).toMatchObject({ overworked: true, star: { e: { key: "washer" } } });
  });

  it("時間の表示", () => {
    expect(fmtH(0)).toBe("0時間");
    expect(fmtH(0.25)).toBe("約15分");
    expect(fmtH(4.84)).toBe("約4.8時間");
    expect(fmtH(96, true)).toBe("96時間");
    expect(fmtH(1234)).toBe("約1,234時間");
  });
});

describe("できごと(SPEC §8)", () => {
  it("種のある「ちょっと困った」でできごとが起き、30日以内は同じものが起きない", () => {
    let s = home([{ key: "fridge" }]);
    const id = s.emps[0]!.id;
    const r1 = addReport(s, id, "tattle", TODAY, "fridge_door", seqId);
    expect(r1.incident?.tpl).toBe("door");
    s = r1.state;
    expect(addReport(s, id, "tattle", addDays(TODAY, 10), "fridge_door", seqId).incident).toBeNull();
    expect(addReport(s, id, "tattle", addDays(TODAY, 31), "fridge_door", seqId).incident?.tpl).toBe("door");
  });

  it("「いいところ」や種の無い記録では起きない。選ぶと後日談が決まる", () => {
    let s = home([{ key: "fridge" }]);
    const id = s.emps[0]!.id;
    expect(addReport(s, id, "tattle", TODAY, "fridge_good", seqId).incident).toBeNull();
    expect(addReport(s, id, "tattle", TODAY, "fridge_frost", seqId).incident).toBeNull();
    const r = addReport(s, id, "tattle", TODAY, "fridge_door", seqId);
    s = decideIncident(r.state, r.incident!.id, 3);
    expect(s.incidents[0]!.pick).toBe(3);
  });

  it("カタログの種は、すべて文面のあるできごとを指す", () => {
    for (const key of CATALOG_KEYS) {
      for (const t of CATALOG[key].tattles) {
        if ("inc" in t && t.inc) expect(INCIDENTS[t.inc].after).toHaveLength(4);
      }
    }
  });
});

describe("ありがとう・お手入れ・役職", () => {
  it("代わりにやった家事 = はたらき × 係数", () => {
    const s = home([{ key: "washer" }, { key: "dishwasher" }, { key: "tv" }]);
    const items = thanksItems(s, TODAY);
    expect(items.map((x) => x.e.key).sort()).toEqual(["dishwasher", "washer"]);
    const dw = items.find((x) => x.e.key === "dishwasher")!;
    expect(dw.hours).toBeCloseTo(monthOf(s, dw.e, TODAY).sum * 0.35);
    expect(totalHours(items)).toBeCloseTo(items[0]!.hours + items[1]!.hours);
    expect(shareText(s, TODAY)).toContain("テスト家の12月（4日まで）");
  });

  it("お手入れの状態", () => {
    expect(careStatus(0, 0)).toBe("done");
    expect(careStatus(31, 31 / 30)).toBe("due");
    expect(careStatus(24, 0.8)).toBe("soon");
    expect(careStatus(null, 0.8)).toBe("soon");
    expect(careStatus(3, 0.1)).toBe("ok");
    let s = home([{ key: "aircon" }, { key: "fan" }]);
    s = markCare(s, s.emps[0]!.id, "filter", addDays(TODAY, -40));
    const items = careItems(s, TODAY);
    expect(items).toHaveLength(1); // 扇風機は季節おやすみなので出さない
    expect(items[0]!).toMatchObject({ since: 40, status: "due" });
  });

  it("役職はうちに来てからの年数で決まり、季節家電はパート", () => {
    const s = home([{ key: "washer", year: 2026 }, { key: "washer", year: 2023 }, { key: "washer", year: 2020 }, { key: "washer", year: 2019 }, { key: "fan" }]);
    expect(s.emps.slice(0, 4).map((e) => rankOf(e, TODAY))).toEqual(["主任", "課長", "部長", "本部長"]);
    expect(titleOf(s.emps[0]!, TODAY)).toBe("お風呂・洗面部 主任");
    expect(titleOf(s.emps[4]!, TODAY)).toBe("パート");
  });

  it("家電をふやすと番号が続く", () => {
    const s = home([{ key: "washer" }]);
    const r = hire(s, { key: "tv", year: 2025, usage: "normal", room: "living" }, seqId);
    expect(r.emp.no).toBe(2);
    expect(r.state.emps).toHaveLength(2);
  });
});

describe("保存データの読み込み", () => {
  it("書き出したものを読み戻せる", () => {
    const s = sampleState(TODAY, seqId);
    expect(parseState(JSON.stringify(s))).toEqual(s);
  });

  it("プロトタイプ(v1)の形を読み、壊れた行は捨てる", () => {
    const v1 = {
      v: 1,
      company: { name: "佐藤家", president: "佐藤", family: 3, wage: 1200 },
      emps: [
        { id: "a", no: 1, key: "rice", year: 2020, usage: "high", room: "kitchen", status: "active", since: null },
        { id: "b", no: 2, key: "toaster", year: 2020 },
      ],
      reports: [{ id: "r", emp: "a", date: "2026-12-01", kind: "extra" }, { id: "x", emp: "a", date: "bad", kind: "extra" }],
      incidents: [{ id: "i", tpl: "rice", emp: "a", date: "2026-12-01", pick: 1 }],
      holidays: [],
      thanks: { "2026-11": true },
    };
    const s = parseState(JSON.stringify(v1))!;
    expect(s.v).toBe(2);
    expect(s.emps.map((e) => e.key)).toEqual(["rice"]);
    expect(s.reports).toHaveLength(1);
    expect(s.care).toEqual({});
    expect(s.company.family).toBe(3);
  });

  it("読めないものは null", () => {
    expect(parseState(null)).toBeNull();
    expect(parseState("{")).toBeNull();
    expect(parseState(JSON.stringify({ v: 9, emps: [] }))).toBeNull();
  });

  it("見本の家は今日のできごとを1件持つ", () => {
    const s = sampleState(TODAY, seqId);
    expect(s.sample).toBe(true);
    expect(s.incidents.filter((i) => i.pick === null)).toHaveLength(1);
  });
});
