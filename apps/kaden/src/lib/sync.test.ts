import { describe, expect, it } from "vitest";
import { addEmp, addEvent, addPhoto, editEmp, editEvent, removeEmp, removeEvent, removePhoto, startState, updateCompany, type KadenState, type NewEvent } from "./state";
import { diffState, emptyLike, prepareForServer, type Op } from "./sync";

const HOME = "aaaaaaaa-0000-4000-8000-000000000001";
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const ev = (emp: string, kind: NewEvent["kind"], date: string, extra: Partial<NewEvent> = {}): NewEvent => ({
  emp, kind, date, memo: null, amount: null, shop: null, careKey: null, warrantyUntil: null, ...extra,
});

function ready(): KadenState {
  return prepareForServer(startState({ surname: "山田", family: 4, picks: [{ key: "fridge", year: 2019 }, { key: "aircon", year: 2018 }] }, () => `s${++n}`), uuid);
}
const label = (o: Op) => (o.kind === "updateHome" ? "home" : o.kind === "removeFiles" ? "removeFiles" : `${o.kind}:${o.table}`);

describe("diffState(サーバーへ送る変更)", () => {
  it("変わっていなければ何も送らない", () => {
    const s = ready();
    expect(diffState(HOME, s, s)).toEqual([]);
  });

  it("できごとを足すと、できごとの行を足す(家電の列は買った以外では触らない)", () => {
    const s = ready();
    const f = s.emps[0]!;
    const next = addEvent(s, ev(f.id, "care", "2026-12-01", { careKey: "pack", memo: "ふいた" }), uuid).state;
    const ops = diffState(HOME, s, next);
    expect(ops.map(label)).toEqual(["insert:kaden_events"]);
    expect((ops[0] as Extract<Op, { kind: "insert" }>).rows[0]).toMatchObject({ home_id: HOME, appliance_id: f.id, kind: "care", care_key: "pack", memo: "ふいた", amount: null, warranty_until: null });
  });

  it("買ったには金額・保証が付き、お手入れでは付かない", () => {
    const s = ready();
    const f = s.emps[0]!;
    const next = addEvent(s, ev(f.id, "bought", "2024-01-01", { amount: 90000, warrantyUntil: "2029-01-01", careKey: "pack" }), uuid).state;
    const row = (diffState(HOME, s, next)[0] as Extract<Op, { kind: "insert" }>).rows[0];
    expect(row).toMatchObject({ amount: 90000, warranty_until: "2029-01-01", care_key: null });
  });

  it("できごとの中身を直すと update だけを送る(種類・家電は直さない)", () => {
    const s0 = ready();
    const r = addEvent(s0, ev(s0.emps[0]!.id, "repaired", "2026-12-01", { amount: 1000 }), uuid);
    const next = editEvent(r.state, r.event.id, { amount: 3300, shop: "ホームセンター" });
    const ops = diffState(HOME, r.state, next);
    expect(ops).toEqual([{ kind: "update", table: "kaden_events", match: { id: r.event.id }, values: { date: "2026-12-01", memo: null, amount: 3300, shop: "ホームセンター", care_key: null, warranty_until: null } }]);
  });

  it("家電の呼び名・メーカー・型番を直せる。種類と番号は直さない", () => {
    const s = ready();
    const next = editEmp(s, s.emps[0]!.id, { name: "台所の冷蔵庫", maker: "〇〇", model: "R-1" });
    const ops = diffState(HOME, s, next);
    expect(ops).toHaveLength(1);
    expect((ops[0] as Extract<Op, { kind: "update" }>).values).toMatchObject({ name: "台所の冷蔵庫", maker: "〇〇", model: "R-1" });
    expect((ops[0] as Extract<Op, { kind: "update" }>).values).not.toHaveProperty("kind");
  });

  it("家電・できごと・写真は、この順に足す", () => {
    const s = ready();
    const a = addEmp(s, { key: "tv", year: 2024, usage: "normal", room: "living" }, uuid);
    const b = addEvent(a.state, ev(a.emp.id, "bought", "2024-01-01"), uuid);
    const c = addPhoto(b.state, { id: uuid(), event: b.event.id, path: "u/e/p.jpg" });
    expect(diffState(HOME, s, c).map(label)).toEqual(["insert:kaden_appliances", "insert:kaden_events", "insert:kaden_event_photos"]);
  });

  it("写真を外すと、実体 → 行の順。できごとごと消すときは、実体を消して、できごとの行だけ消す", () => {
    const s0 = ready();
    const r = addEvent(s0, ev(s0.emps[0]!.id, "bought", "2024-01-01"), uuid);
    const withPhoto = addPhoto(r.state, { id: "11111111-0000-4000-8000-000000000001", event: r.event.id, path: "u/e/p.jpg" });
    expect(diffState(HOME, withPhoto, removePhoto(withPhoto, "11111111-0000-4000-8000-000000000001")).map(label)).toEqual(["removeFiles", "delete:kaden_event_photos"]);
    expect(diffState(HOME, withPhoto, removeEvent(withPhoto, r.event.id)).map(label)).toEqual(["removeFiles", "delete:kaden_events"]);
  });

  it("家電を消すと、実体を消して家電の行だけ消す(下の行は外部キーで消える)", () => {
    const s0 = ready();
    const f = s0.emps[0]!;
    const r = addEvent(s0, ev(f.id, "bought", "2024-01-01"), uuid);
    const withPhoto = addPhoto(r.state, { id: uuid(), event: r.event.id, path: "u/e/p.jpg" });
    const ops = diffState(HOME, withPhoto, removeEmp(withPhoto, f.id));
    expect(ops.map(label)).toEqual(["removeFiles", "delete:kaden_events", "delete:kaden_appliances"]);
  });

  it("おうちの名前・家族の人数が変われば家の行を直す", () => {
    const s = ready();
    const ops = diffState(HOME, s, updateCompany(s, { family: 5 }));
    expect(ops).toEqual([{ kind: "updateHome", values: { name: "山田家", president: "山田", family: 5, wage: 1100 } }]);
  });
});

describe("prepareForServer(サーバーへ送る形に整える)", () => {
  it("短い ID は UUID に付け替え、できごとの指す先も一緒に付け替える", () => {
    const old = startState({ surname: "佐藤", family: 2, picks: [{ key: "washer", year: 2020 }] }, () => "short1");
    const withEvent = addEvent(old, ev("short1", "bought", "2024-01-01"), () => "shortEv").state;
    const s = prepareForServer(withEvent, uuid);
    expect(s.emps[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(s.events[0]!.emp).toBe(s.emps[0]!.id);
    expect(s.events[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("指す家電が無いできごと・知らない家電は捨て、写真は引き継がない。名前は制約の長さに切る", () => {
    const base = startState({ surname: "あ".repeat(30), family: 99, picks: [{ key: "tv", year: 2020 }] }, () => "t1");
    const dirty: KadenState = {
      ...base,
      emps: [...base.emps, { ...base.emps[0]!, id: "t2", key: "nope" as never }],
      events: [{ id: "x", emp: "ghost", kind: "care", date: "2026-01-01", memo: null, amount: null, shop: null, careKey: "x", warrantyUntil: null }],
      photos: [{ id: "p", event: "x", path: "a/b/c.jpg" }],
    };
    const s = prepareForServer(dirty, uuid);
    expect(s.emps).toHaveLength(1);
    expect(s.events).toHaveLength(0);
    expect(s.photos).toHaveLength(0);
    expect(s.company.name.length).toBeLessThanOrEqual(20);
    expect(s.company.family).toBe(8);
  });

  it("emptyLike は家の中身だけを空にする", () => {
    const s = ready();
    expect(emptyLike(s)).toMatchObject({ emps: [], events: [], photos: [], company: s.company });
  });
});
