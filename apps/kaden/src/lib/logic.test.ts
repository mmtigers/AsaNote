import { describe, expect, it } from "vitest";
import { careItems, dueCount } from "./care";
import { CATALOG, CATALOG_KEYS, EVENT_KINDS, isEventKind } from "./catalog";
import { rankOf } from "./company";
import { ageYears, currentEmps, goneEmps, lastCare, repairCount, sinceYear, statusAt, statusOf, totalCost, warrantyOf } from "./events";
import { addEmp, addEvent, editEvent, parseState, parseStateChecked, removeEmp, removeEvent, removePhoto, addPhoto, startState, type KadenState, type NewEvent } from "./state";
import { badgeOf, dayHours, fmtH, monthOf, stats, usualDay } from "./work";

const TODAY = new Date(2026, 11, 4, 12);
let n = 0;
const id = () => `id${++n}`;

const ev = (emp: string, kind: NewEvent["kind"], date: string, extra: Partial<NewEvent> = {}): NewEvent => ({
  emp, kind, date, memo: null, amount: null, shop: null, careKey: null, warrantyUntil: null, ...extra,
});

function home(): KadenState {
  return startState(
    { surname: "山田", family: 4, picks: [{ key: "fridge", year: 2019 }, { key: "aircon", year: 2018 }, { key: "washer", year: 2020 }] },
    id,
  );
}
const empOf = (s: KadenState, key: string) => s.emps.find((e) => e.key === key)!;

describe("カタログ", () => {
  it("どの家電にもお手入れが1つ以上ある", () => {
    for (const k of CATALOG_KEYS) expect(CATALOG[k].care.length, k).toBeGreaterThan(0);
  });
  it("できごとの種類は5つ", () => {
    expect(Object.keys(EVENT_KINDS)).toEqual(["bought", "care", "broke", "repaired", "disposed"]);
    expect(isEventKind("care")).toBe(true);
    expect(isEventKind("sold")).toBe(false);
  });
});

describe("家電の「いま」はできごとから決まる", () => {
  it("何も無ければ使用中", () => {
    const s = home();
    expect(statusOf(s, empOf(s, "fridge").id)).toBe("using");
  });

  it("こわれた→故障中、なおした→使用中に戻る", () => {
    let s = home();
    const a = empOf(s, "aircon");
    s = addEvent(s, ev(a.id, "broke", "2026-12-01"), id).state;
    expect(statusOf(s, a.id)).toBe("broken");
    s = addEvent(s, ev(a.id, "repaired", "2026-12-03", { amount: 12000 }), id).state;
    expect(statusOf(s, a.id)).toBe("using");
  });

  it("同じ日にこわれた・なおしたがあれば、なおったとみなす", () => {
    const evs = [ev("x", "broke", "2026-12-01"), ev("x", "repaired", "2026-12-01")].map((e, i) => ({ id: String(i), ...e }));
    expect(statusAt(evs)).toBe("using");
  });

  it("もう一度こわれたら、また故障中", () => {
    const evs = [ev("x", "broke", "2026-01-01"), ev("x", "repaired", "2026-01-05"), ev("x", "broke", "2026-06-01")].map((e, i) => ({ id: String(i), ...e }));
    expect(statusAt(evs)).toBe("broken");
    expect(statusAt(evs, "2026-03-01")).toBe("using");
  });

  it("手放したら gone。一覧(いま)から外れ、手放した一覧に入る", () => {
    let s = home();
    const w = empOf(s, "washer");
    s = addEvent(s, ev(w.id, "disposed", "2026-11-30"), id).state;
    expect(statusOf(s, w.id)).toBe("gone");
    expect(currentEmps(s).map((e) => e.key)).toEqual(["fridge", "aircon"]);
    expect(goneEmps(s).map((e) => e.key)).toEqual(["washer"]);
  });
});

describe("年数・お金・保証", () => {
  it("年数は、いちばん古い「買った」の年から。無ければ家電に入れた年から", () => {
    let s = home();
    const f = empOf(s, "fridge");
    expect(sinceYear(s, f)).toBe(2019);
    expect(ageYears(s, f, TODAY)).toBe(7);
    s = addEvent(s, ev(f.id, "bought", "2021-04-10"), id).state;
    s = addEvent(s, ev(f.id, "bought", "2023-02-01"), id).state;
    expect(sinceYear(s, f)).toBe(2021);
    expect(ageYears(s, f, TODAY)).toBe(5);
  });

  it("手放した家電の年数は、手放した年で止まる", () => {
    let s = home();
    const f = empOf(s, "fridge");
    s = addEvent(s, ev(f.id, "disposed", "2024-05-01"), id).state;
    expect(ageYears(s, f, TODAY)).toBe(5);
  });

  it("金額は、買った・なおしたの合計だけ数える", () => {
    const list = [
      ev("x", "bought", "2020-01-01", { amount: 100000 }),
      ev("x", "repaired", "2024-01-01", { amount: 8800 }),
      ev("x", "care", "2024-02-01"),
      ev("x", "broke", "2024-01-01"),
    ].map((e, i) => ({ id: String(i), ...e }));
    expect(totalCost(list)).toBe(108800);
    expect(repairCount(list)).toBe(1);
  });

  it("保証は、いちばん新しい「買った」の期限", () => {
    const list = [
      ev("x", "bought", "2020-01-01", { warrantyUntil: "2022-01-01" }),
      ev("x", "bought", "2024-01-01", { warrantyUntil: "2029-01-01" }),
    ].map((e, i) => ({ id: String(i), ...e }));
    expect(warrantyOf(list)).toBe("2029-01-01");
    expect(warrantyOf([])).toBeNull();
  });
});

describe("お手入れ", () => {
  it("前回は、そのお手入れの最新の日", () => {
    let s = home();
    const a = empOf(s, "aircon");
    s = addEvent(s, ev(a.id, "care", "2026-10-01", { careKey: "filter" }), id).state;
    s = addEvent(s, ev(a.id, "care", "2026-11-20", { careKey: "filter" }), id).state;
    expect(lastCare(s, a.id, "filter")).toBe("2026-11-20");
    expect(lastCare(s, a.id, "other")).toBeNull();
  });

  it("目安を過ぎると「お手入れどき」。やると「きょうやった」", () => {
    let s = home();
    const a = empOf(s, "aircon");
    s = addEvent(s, ev(a.id, "care", "2026-10-01", { careKey: "filter" }), id).state; // 64日前 / 目安30日
    expect(careItems(s, TODAY).find((x) => x.e.id === a.id)!.status).toBe("due");
    expect(dueCount(s, TODAY)).toBeGreaterThanOrEqual(1);
    s = addEvent(s, ev(a.id, "care", "2026-12-04", { careKey: "filter" }), id).state;
    expect(careItems(s, TODAY).find((x) => x.e.id === a.id)!.status).toBe("done");
  });

  it("故障中・手放した家電は、お手入れの一覧に出ない", () => {
    let s = home();
    const a = empOf(s, "aircon");
    const w = empOf(s, "washer");
    s = addEvent(s, ev(a.id, "broke", "2026-12-01"), id).state;
    s = addEvent(s, ev(w.id, "disposed", "2026-12-01"), id).state;
    expect(careItems(s, TODAY).map((x) => x.e.key)).toEqual(["fridge"]);
  });
});

describe("今月のはたらき(目安)", () => {
  it("冷蔵庫は24時間。こわれている間と、手放したあとは0", () => {
    let s = home();
    const f = empOf(s, "fridge");
    expect(dayHours(s, f, TODAY)).toBe(24);
    s = addEvent(s, ev(f.id, "broke", "2026-12-02"), id).state;
    expect(dayHours(s, f, TODAY)).toBe(0);
    expect(dayHours(s, f, new Date(2026, 11, 1, 12))).toBe(24);
    expect(badgeOf(s, f, monthOf(s, f, TODAY), TODAY).label).toBe("故障中");
    s = addEvent(s, ev(f.id, "repaired", "2026-12-03"), id).state;
    expect(dayHours(s, f, TODAY)).toBe(24);
  });

  it("同じ入力なら、いつ計算しても同じ時間", () => {
    const s = home();
    const a = empOf(s, "aircon");
    expect(dayHours(s, a, TODAY)).toBe(dayHours(s, a, TODAY));
    expect(usualDay(s, a, TODAY)).toBeGreaterThan(0);
  });

  it("手放した家電は、はたらき一覧に出ない", () => {
    let s = home();
    s = addEvent(s, ev(empOf(s, "washer").id, "disposed", "2026-12-01"), id).state;
    expect(stats(s, TODAY).map((x) => x.e.key)).not.toContain("washer");
  });

  it("時間の表示", () => {
    expect(fmtH(0)).toBe("0時間");
    expect(fmtH(0.5)).toBe("約30分");
    expect(fmtH(12.34)).toBe("約12時間");
    expect(fmtH(24, true)).toBe("24時間");
  });

  it("役職は年数で決まる(裏の設定)", () => {
    const s = home();
    expect(rankOf(empOf(s, "fridge"), TODAY)).toBe("本部長");
  });
});

describe("操作", () => {
  it("家電をふやす: 番号は最大+1", () => {
    const s = home();
    const { state, emp } = addEmp(s, { key: "tv", year: 2024, usage: "normal", room: "living", name: "  寝室のテレビ " }, id);
    expect(emp.no).toBe(4);
    expect(emp.name).toBe("寝室のテレビ");
    expect(state.emps).toHaveLength(4);
  });

  it("できごとを直す・消す(消すと写真も消える)", () => {
    let s = home();
    const f = empOf(s, "fridge");
    const { state, event } = addEvent(s, ev(f.id, "bought", "2024-01-01"), id);
    s = addPhoto(state, { id: "p1", event: event.id, path: "u/e/p1.jpg" });
    s = editEvent(s, event.id, { memo: "メモ", amount: 5000 });
    expect(s.events[0]).toMatchObject({ memo: "メモ", amount: 5000 });
    expect(removePhoto(s, "p1").photos).toHaveLength(0);
    const gone = removeEvent(s, event.id);
    expect(gone.events).toHaveLength(0);
    expect(gone.photos).toHaveLength(0);
  });

  it("家電を消すと、その家電の履歴と写真も消える", () => {
    let s = home();
    const f = empOf(s, "fridge");
    const a = empOf(s, "aircon");
    const r1 = addEvent(s, ev(f.id, "bought", "2024-01-01"), id);
    s = addEvent(r1.state, ev(a.id, "bought", "2024-01-01"), id).state;
    s = addPhoto(s, { id: "p1", event: r1.event.id, path: "u/e/p1.jpg" });
    const after = removeEmp(s, f.id);
    expect(after.emps.map((e) => e.key)).toEqual(["aircon", "washer"]);
    expect(after.events).toHaveLength(1);
    expect(after.photos).toHaveLength(0);
  });
});

describe("parseState(端末・書き出しの読み込み)", () => {
  it("壊れた文字・知らない形は null", () => {
    expect(parseState(null)).toBeNull();
    expect(parseState("{")).toBeNull();
    expect(parseState(JSON.stringify({ v: 9, emps: [] }))).toBeNull();
  });

  it("v0.2 の記録は、家電だけを取り込む(きろく・できごと・ありがとうは捨てる。買い替えた家電も入れない)", () => {
    const v2 = {
      v: 2,
      sample: false,
      company: { name: "佐藤家", president: "佐藤", family: 3, wage: 1200 },
      emps: [
        { id: "a", no: 1, key: "washer", year: 2020, usage: "high", room: "bath", status: "active", since: null },
        { id: "b", no: 2, key: "tv", year: 2010, usage: "normal", room: "living", status: "retired", since: "2025-01-01" },
        { id: "c", no: 3, key: "unknown", year: 2020 },
      ],
      reports: [{ id: "r", emp: "a", date: "2026-01-01", kind: "extra" }],
      incidents: [],
      holidays: [],
      thanks: { "2026-01": true },
      care: { "a:tub": "2026-01-01" },
    };
    const s = parseState(JSON.stringify(v2))!;
    expect(s.v).toBe(3);
    expect(s.emps.map((e) => e.key)).toEqual(["washer"]);
    expect(s.events).toEqual([]);
    expect(s.company.name).toBe("佐藤家");
  });

  it("v0.3 の書き出しは、できごとまで読める。おかしな行は捨てる", () => {
    const s0 = home();
    const f = empOf(s0, "fridge");
    const s1 = addEvent(s0, ev(f.id, "bought", "2024-01-01", { amount: 90000, warrantyUntil: "2029-01-01", shop: "〇〇電器" }), id).state;
    const json = JSON.parse(JSON.stringify(s1));
    json.events.push({ id: "bad1", emp: f.id, kind: "sold", date: "2024-01-01" }, { id: "bad2", emp: "nobody", kind: "care", date: "2024-01-01" }, { id: "bad3", emp: f.id, kind: "care", date: "2024/01/01" });
    const s2 = parseState(JSON.stringify(json))!;
    expect(s2.events).toHaveLength(1);
    expect(s2.events[0]).toMatchObject({ amount: 90000, shop: "〇〇電器", warrantyUntil: "2029-01-01" });
  });

  it("金額は、買った・なおしたのとき以外は持たない", () => {
    const s0 = home();
    const f = empOf(s0, "fridge");
    const json = JSON.parse(JSON.stringify(s0));
    json.events = [{ id: "e1", emp: f.id, kind: "care", date: "2024-01-01", amount: 100, careKey: "pack", warrantyUntil: "2029-01-01" }];
    const s = parseState(JSON.stringify(json))!;
    expect(s.events[0]).toMatchObject({ amount: null, careKey: "pack", warrantyUntil: null });
  });

  // サーバーが受け付けない日付があると、読み込みの途中で書き込みが失敗する。送る前に、理由をつけて止める(#482・#483)。
  describe("サーバーが受け付けない日付があれば、理由をつけて止める", () => {
    const withEvent = (patch: Record<string, unknown>) => {
      const s0 = home();
      const f = empOf(s0, "fridge");
      const json = JSON.parse(JSON.stringify(s0));
      json.events = [{ id: "e1", emp: f.id, kind: "bought", date: "2024-01-01", ...patch }];
      return JSON.stringify(json);
    };

    it.each(["1999-12-31", "2101-01-01", "2023-02-30"])("できごとの日付 %s", (date) => {
      const r = parseStateChecked(withEvent({ date }));
      expect(r.ok).toBe(false);
      expect(!r.ok && r.reason).toContain(`「${date}」`);
      expect(!r.ok && r.reason).toContain("2000年1月1日〜2100年12月31日");
      expect(parseState(withEvent({ date }))).toBeNull();
    });

    it("保証の期限", () => {
      const r = parseStateChecked(withEvent({ warrantyUntil: "2201-01-01" }));
      expect(r.ok).toBe(false);
      expect(!r.ok && r.reason).toContain("2000年1月1日〜2200年12月31日");
    });

    it("範囲の両端は読める", () => {
      expect(parseStateChecked(withEvent({ date: "2000-01-01", warrantyUntil: "2200-12-31" })).ok).toBe(true);
      expect(parseStateChecked(withEvent({ date: "2100-12-31" })).ok).toBe(true);
    });

    it("読めない文字は、全部コピーされているかを確かめる知らせ", () => {
      expect(parseStateChecked("{")).toEqual({ ok: false, reason: "読み込めませんでした。全部コピーされているか確かめてください" });
    });
  });
});
