import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { addHoliday, addReport, decideIncident, hire, markCare, markThanks, sampleState, setStatus, updateCompany, type KadenState } from "./state";
import { diffState, emptyLike, prepareForServer, type Op } from "./sync";

const TODAY = new Date(2026, 11, 4, 12);
const HOME = "aaaaaaaa-0000-4000-8000-000000000001";
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

function ready(): KadenState {
  return prepareForServer(sampleState(TODAY, () => `s${++n}`), uuid);
}

const tables = (ops: Op[]) => ops.map((o) => (o.kind === "updateHome" ? "home" : `${o.kind}:${o.table}`));

describe("diffState(サーバーへ送る変更)", () => {
  it("変わっていなければ何も送らない", () => {
    const s = ready();
    expect(diffState(HOME, s, s)).toEqual([]);
  });

  it("きろくは足すだけ。できごとが起きたら、きろくの後にできごとを足す", () => {
    const s = ready();
    const fridge = s.emps.find((e) => e.key === "fridge")!;
    const { state: next } = addReport(s, fridge.id, "tattle", addDays(TODAY, 40), "fridge_door", uuid);
    const ops = diffState(HOME, s, next);
    expect(tables(ops)).toEqual(["insert:kaden_reports", "insert:kaden_incidents"]);
    const report = (ops[0] as Extract<Op, { kind: "insert" }>).rows[0];
    expect(report).toMatchObject({ home_id: HOME, appliance_id: fridge.id, kind: "tattle", tk: "fridge_door" });
  });

  it("「おやすみ」は、同じ日の「がんばった」を消してから足す", () => {
    const s = ready();
    const washer = s.emps.find((e) => e.key === "washer")!;
    const next = addReport(s, washer.id, "off", TODAY, undefined, uuid).state;
    const ops = diffState(HOME, s, next);
    expect(tables(ops)).toEqual(["delete:kaden_reports", "insert:kaden_reports"]);
    expect((ops[1] as Extract<Op, { kind: "insert" }>).rows[0]).toMatchObject({ kind: "off", tk: null });
  });

  it("できごとの判断は pick だけを直す", () => {
    const s = ready();
    const inc = s.incidents[0]!;
    const ops = diffState(HOME, s, decideIncident(s, inc.id, 2));
    expect(ops).toEqual([{ kind: "update", table: "kaden_incidents", match: { id: inc.id }, values: { pick: 2 } }]);
  });

  it("家電を足すと insert、修理中にすると状態と日付を直す", () => {
    const s = ready();
    const r = hire(s, { key: "tv", year: 2025, usage: "normal", room: "living" }, uuid);
    expect(tables(diffState(HOME, s, r.state))).toEqual(["insert:kaden_appliances"]);
    const tv = r.emp;
    const ops = diffState(HOME, r.state, setStatus(r.state, tv.id, "hospital", TODAY));
    expect(ops).toEqual([
      { kind: "update", table: "kaden_appliances", match: { id: tv.id }, values: { year: 2025, usage: "normal", room: "living", status: "hospital", since: "2026-12-04" } },
    ]);
  });

  it("お手入れは、初めてなら insert、2回目からは日付だけ update", () => {
    const s = ready();
    const tv = s.emps.find((e) => e.key === "tv")!;
    const first = markCare(s, tv.id, "dust", TODAY);
    expect(diffState(HOME, s, first)).toEqual([
      { kind: "insert", table: "kaden_care", rows: [{ appliance_id: tv.id, care_key: "dust", home_id: HOME, last_done: "2026-12-04" }] },
    ]);
    const again = markCare(first, tv.id, "dust", addDays(TODAY, 1));
    expect(diffState(HOME, first, again)).toEqual([
      { kind: "update", table: "kaden_care", match: { appliance_id: tv.id, care_key: "dust" }, values: { last_done: "2026-12-05" } },
    ]);
  });

  it("うちのこと・旅行・ありがとう", () => {
    const s = ready();
    expect(tables(diffState(HOME, s, updateCompany(s, { wage: 1200 })))).toEqual(["home"]);
    expect(tables(diffState(HOME, s, addHoliday(s, "2026-12-28", "2026-12-30", uuid)))).toEqual(["insert:kaden_holidays"]);
    expect(diffState(HOME, s, markThanks(s, TODAY))).toEqual([{ kind: "insert", table: "kaden_thanks", rows: [{ home_id: HOME, month: "2026-12" }] }]);
  });

  it("空の家からの差は、家電を先に足す(外部キーの順)", () => {
    const s = ready();
    const ops = diffState(HOME, { ...emptyLike(s), company: s.company }, s);
    expect(tables(ops)[0]).toBe("insert:kaden_appliances");
    expect(tables(ops)).not.toContain("home");
  });
});

describe("prepareForServer(端末の記録をサーバーの形に整える)", () => {
  it("ID を UUID に付け替え、家電を指す行・お手入れのキーも一緒に付け替える", () => {
    const local = sampleState(TODAY, () => `x${++n}`);
    const p = prepareForServer(local, uuid);
    const uuidRe = /^[0-9a-f-]{36}$/;
    expect(p.sample).toBe(false);
    expect(p.emps.every((e) => uuidRe.test(e.id))).toBe(true);
    const ids = new Set(p.emps.map((e) => e.id));
    expect(p.reports.every((r) => ids.has(r.emp) && uuidRe.test(r.id))).toBe(true);
    expect(p.incidents.every((i) => ids.has(i.emp))).toBe(true);
    expect(Object.keys(p.care).every((k) => ids.has(k.split(":")[0]!))).toBe(true);
    expect(p.reports).toHaveLength(local.reports.length);
    expect(Object.keys(p.care)).toHaveLength(Object.keys(local.care).length);
  });

  it("UUID の ID はそのまま使う(何度整えても同じ)", () => {
    const once = ready();
    expect(prepareForServer(once, uuid)).toEqual(once);
  });

  it("サーバーの制約に合わない値を直し、合わない行を捨てる", () => {
    const s = sampleState(TODAY, () => `y${++n}`);
    const fridge = s.emps.find((e) => e.key === "fridge")!;
    const broken: KadenState = {
      ...s,
      company: { name: "   ", president: "あ".repeat(30), family: 12, wage: -5 },
      emps: s.emps.map((e) => (e.id === fridge.id ? { ...e, status: "hospital", since: null } : e.key === "tv" ? { ...e, since: "2026-01-01" } : e)),
      reports: [...s.reports, { id: "r-x", emp: "nobody", date: "2026-12-01", kind: "extra" }, { id: "r-y", emp: fridge.id, date: "2026-12-01", kind: "tattle" }],
      care: { ...s.care, [`${fridge.id}:nosuch`]: "2026-12-01", "nobody:filter": "2026-12-01" },
    };
    const p = prepareForServer(broken, uuid);
    expect(p.company).toEqual({ name: "わが家", president: "あ".repeat(20), family: 8, wage: 0 });
    const pf = p.emps.find((e) => e.key === "fridge")!;
    expect([pf.status, pf.since]).toEqual(["active", null]); // 日付の無い修理中は、使っている扱いに戻す
    expect(p.emps.find((e) => e.key === "tv")!.since).toBeNull(); // 使っている家電に日付は付けない
    expect(p.reports).toHaveLength(s.reports.length); // 指す家電が無い行・種類の無いひとことは捨てる
    expect(Object.keys(p.care)).toHaveLength(Object.keys(s.care).length);
  });
});
