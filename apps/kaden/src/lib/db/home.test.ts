import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, type FakeSupabase } from "@note/core/platform/testing/fakeSupabase";

// 家の読み書き(#706)。店(store.test.ts)はここを偽物にしているので、行の形・消す順・途中の失敗はここで確かめる。
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.client }));

import { addEvent, addPhoto, removeEmp, removeEvent, startState, type KadenState } from "@/lib/state";
import { diffState } from "@/lib/sync";
import { applyOps, createHome, deleteHome, loadHome } from "./home";
import { PHOTO_BUCKET } from "./photos";

let fake: FakeSupabase;
let n = 0;
const PATH = "me/ev/ph.jpg";

beforeEach(() => {
  n = 0;
  const defaults = { created_at: () => `2026-12-19T00:00:${String(n++).padStart(2, "0")}Z` };
  const toHome = { column: "home_id", table: "kaden_homes", to: "id", onDelete: "cascade" } as const;
  fake = createFakeSupabase({
    tables: {
      kaden_homes: { keys: [["id"]], defaults },
      kaden_appliances: { keys: [["id"]], defaults, refs: [toHome] },
      kaden_events: { keys: [["id"]], defaults, refs: [toHome, { column: "appliance_id", table: "kaden_appliances", to: "id", onDelete: "cascade" }] },
      kaden_event_photos: { keys: [["id"]], defaults, refs: [toHome, { column: "event_id", table: "kaden_events", to: "id", onDelete: "cascade" }] },
    },
  });
  state.client = fake.client;
});

/** 冷蔵庫と、写真つきの「買った」が1件ある家。 */
function sample(): KadenState {
  const s = startState({ surname: "山田", family: 4, picks: [{ key: "fridge", year: 2020 }, { key: "aircon", year: 2018 }] });
  const { state: withEvent, event } = addEvent(s, { emp: s.emps[0]!.id, kind: "bought", date: "2026-12-01", memo: "駅前で", amount: 120000, shop: "電器店", careKey: null, warrantyUntil: "2027-12-01" });
  return addPhoto(withEvent, { id: "ph", event: event.id, path: PATH });
}

async function saved(): Promise<KadenState> {
  await createHome(sample(), "home-1");
  fake.files(PHOTO_BUCKET).add(PATH);
  return (await loadHome())!.state;
}
const send = (prev: KadenState, next: KadenState) => applyOps("home-1", diffState("home-1", prev, next));

describe("作る・読む", () => {
  it("作った家を読むと、家・家電・できごと・写真が同じ中身で戻る", async () => {
    const s = sample();
    await createHome(s, "home-1");
    const loaded = await loadHome();
    expect(loaded?.homeId).toBe("home-1");
    expect(loaded?.state.company).toEqual(s.company);
    expect(loaded?.state.emps).toMatchObject(s.emps.map(({ id, no, key, year }) => ({ id, no, key, year })));
    expect(loaded?.state.events).toEqual(s.events);
    expect(loaded?.state.photos).toEqual(s.photos);
  });

  it("家が無ければ null。2つあれば、先に作られた家を読む", async () => {
    expect(await loadHome()).toBeNull();
    await createHome(sample(), "home-b");
    await createHome(startState({ surname: "鈴木", family: 2, picks: [] }), "home-a");
    expect((await loadHome())?.homeId).toBe("home-b");
  });

  it("このバージョンが知らない種類の家電・できごとは、読み飛ばす(画面を壊さない)", async () => {
    await saved();
    fake.rows("kaden_appliances").push({ id: "a9", home_id: "home-1", no: 9, kind: "unknown", created_at: "z" });
    fake.rows("kaden_events").push({ id: "e9", home_id: "home-1", appliance_id: "a9", kind: "unknown", created_at: "z" });
    const loaded = await loadHome();
    expect(loaded?.state.emps).toHaveLength(2);
    expect(loaded?.state.events).toHaveLength(1);
  });

  it("途中で読めなければ、欠けた状態を返さずに失敗する", async () => {
    await saved();
    fake.failNext("kaden_events", "select");
    await expect(loadHome()).rejects.toBeTruthy();
  });
});

describe("変更を送る", () => {
  it("できごとを消すと、写真の実体と行も消える。家電は残る", async () => {
    const s = await saved();
    await send(s, removeEvent(s, s.events[0]!.id));
    expect(fake.rows("kaden_events")).toEqual([]);
    expect(fake.rows("kaden_event_photos")).toEqual([]);
    expect([...fake.files(PHOTO_BUCKET)]).toEqual([]);
    expect(fake.rows("kaden_appliances")).toHaveLength(2);
  });

  it("家電を消すと、その家電の行だけが消える", async () => {
    const s = await saved();
    await send(s, removeEmp(s, s.emps[0]!.id));
    expect(fake.rows("kaden_appliances").map((a) => a.kind)).toEqual(["aircon"]);
    expect(fake.rows("kaden_events")).toEqual([]);
  });

  it("写真の実体を消せなくても、行は消す(残った実体はサーバーの後片づけが拾う)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const s = await saved();
    fake.failNext(PHOTO_BUCKET, "remove");
    await send(s, removeEvent(s, s.events[0]!.id));
    expect(fake.rows("kaden_events")).toEqual([]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("途中で失敗したら、そこで止めて失敗を返す(あとの変更を送らない)", async () => {
    const s = await saved();
    fake.failNext("kaden_events", "delete");
    await expect(send(s, removeEmp(s, s.emps[0]!.id))).rejects.toBeTruthy();
    expect(fake.rows("kaden_appliances")).toHaveLength(2);
  });

  it("家を消すと、下の行も消える。消せなければ失敗を返す", async () => {
    await saved();
    fake.failNext("kaden_homes", "delete");
    await expect(deleteHome("home-1")).rejects.toBeTruthy();
    expect(fake.rows("kaden_homes")).toHaveLength(1);
    await deleteHome("home-1");
    expect(fake.rows("kaden_appliances")).toEqual([]);
  });
});
