import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, type FakeSupabase } from "@note/core/platform/testing/fakeSupabase";

// 記録する・消す・共有する(#706)。サーバーだけを偽物にして、画面の値とサーバーの行の両方を確かめる。
const state = vi.hoisted(() => ({ client: null as unknown, resize: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.client }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@note/core/platform/useToday", () => ({ useToday: () => "2026-12-19" }));
vi.mock("@note/core/family/db/groups", () => ({ getGroupMembers: () => Promise.resolve([]), getMyGroup: () => Promise.resolve(null) }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "me" } }, loading: false }) }));
vi.mock("@/lib/imageResize", async (orig) => ({ ...(await orig<typeof import("@/lib/imageResize")>()), resizeToJpeg: state.resize }));

import { PHOTO_BUCKET } from "./photoPath";
import { newDraft, type RecordDraft } from "./record";
import { useOsake, type RecordIds } from "./useOsake";

let fake: FakeSupabase;
const photo = new Blob(["x"], { type: "image/png" });
const draft = (over: Partial<RecordDraft> = {}): RecordDraft => ({ ...newDraft("2026-12-19"), name: "山の雫", rating: 3, body: 3, axis: 3, ...over });

beforeEach(() => {
  state.resize.mockReset().mockImplementation(async (b: Blob) => b);
  let n = 0;
  const created = { created_by: () => "me", created_at: () => `2026-12-19T00:00:${String(n++).padStart(2, "0")}Z` };
  fake = createFakeSupabase({
    tables: {
      osake_drinks: { keys: [["id"]], defaults: { id: () => crypto.randomUUID(), ...created } },
      osake_tastings: {
        keys: [["id"]],
        defaults: { id: () => crypto.randomUUID(), ...created },
        refs: [{ column: "drink_id", table: "osake_drinks", to: "id", onDelete: "cascade" }],
      },
    },
  });
  state.client = fake.client;
});

async function setup() {
  const hook = renderHook(() => useOsake());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook.result;
}
type Hook = Awaited<ReturnType<typeof setup>>;
/** 入力の画面を1回開いた分の id。やり直しでは同じものを渡す。 */
const openForm = (): RecordIds => ({ drinkId: crypto.randomUUID(), tastingId: crypto.randomUUID() });
const record = (hook: Hook, d: RecordDraft, p: Blob | null = null, ids = openForm()) => act(() => hook.current.record(d, p, ids));

describe("record(記録する)", () => {
  it("新しいお酒は登録してから記録し、同じ名前なら2杯目は同じお酒に足す", async () => {
    const hook = await setup();
    expect(await record(hook, draft())).toMatchObject({ name: "山の雫" });
    await record(hook, draft({ memo: "2回目" }));
    expect(fake.rows("osake_drinks")).toHaveLength(1);
    expect(fake.rows("osake_tastings")).toHaveLength(2);
    expect(hook.current.drinks).toHaveLength(1);
    expect(hook.current.tastings).toHaveLength(2);
    expect(hook.current.error).toBeNull();
  });

  it("写真は自分のフォルダに置き、記録の行から指す", async () => {
    const hook = await setup();
    await record(hook, draft(), photo);
    const row = fake.rows("osake_tastings")[0]!;
    expect(row.photo_path).toBe(`me/${row.drink_id}/${row.id}.jpg`);
    expect([...fake.files(PHOTO_BUCKET)]).toEqual([row.photo_path]);
  });

  it("読めない写真なら、何も書き込まずに知らせる。写真を外してやり直しても、お酒は1つだけ", async () => {
    state.resize.mockRejectedValueOnce(new Error("decode failed"));
    const hook = await setup();
    expect(await record(hook, draft(), photo)).toBeNull();
    expect(hook.current.error).toBe("写真を読み込めませんでした");
    expect(fake.rows("osake_drinks")).toHaveLength(0);

    await record(hook, draft());
    expect(fake.rows("osake_drinks")).toHaveLength(1);
    expect(fake.rows("osake_tastings")).toHaveLength(1);
  });

  it("写真を置けなかったら記録も作らず、失敗を知らせる。やり直しても、お酒は1つだけ", async () => {
    const hook = await setup();
    fake.failNext(PHOTO_BUCKET, "upload");
    expect(await record(hook, draft(), photo)).toBeNull();
    expect(hook.current.error).toBeTruthy();
    expect(fake.rows("osake_tastings")).toHaveLength(0);

    await record(hook, draft(), photo);
    expect(fake.rows("osake_drinks")).toHaveLength(1);
    expect(fake.rows("osake_tastings")).toHaveLength(1);
  });

  it("記録の行を作れなかったら、置いた写真を消して、失敗を知らせる", async () => {
    const hook = await setup();
    fake.failNext("osake_tastings", "insert");
    expect(await record(hook, draft(), photo)).toBeNull();
    expect([...fake.files(PHOTO_BUCKET)]).toEqual([]);
    expect(hook.current.error).toBeTruthy();
    expect(hook.current.tastings).toEqual([]);
  });

  describe("保存できたのに応答だけが届かなかったあとの、やり直し(#733)", () => {
    it("お酒も記録も1件のままで、直した入力が残る。写真も残る", async () => {
      const hook = await setup();
      const ids = openForm();
      fake.failNext("osake_tastings", "insert", { afterWrite: true });
      expect(await record(hook, draft(), photo, ids)).toBeNull();
      // 行は入っているので、写真を消さない。
      expect([...fake.files(PHOTO_BUCKET)]).toEqual([fake.rows("osake_tastings")[0]!.photo_path]);

      expect(await record(hook, draft({ memo: "直した" }), photo, ids)).not.toBeNull();
      expect(fake.rows("osake_drinks")).toHaveLength(1);
      expect(fake.rows("osake_tastings")).toEqual([expect.objectContaining({ id: ids.tastingId, memo: "直した" })]);
      expect([...fake.files(PHOTO_BUCKET)]).toEqual([fake.rows("osake_tastings")[0]!.photo_path]);
      expect(hook.current.tastings).toHaveLength(1);
      expect(hook.current.error).toBeNull();
    });

    it("お酒の登録の応答が届かず、読み直しもできなかったときも、お酒は1つ。名前を直していれば、その名前になる", async () => {
      const hook = await setup();
      const ids = openForm();
      fake.failNext("osake_drinks", "insert", { afterWrite: true });
      fake.failNext("osake_drinks", "select");
      expect(await record(hook, draft(), null, ids)).toBeNull();
      expect(hook.current.drinks).toEqual([]);

      await record(hook, draft({ name: "山の雪" }), null, ids);
      expect(fake.rows("osake_drinks").map((d) => d.name)).toEqual(["山の雪"]);
      expect(fake.rows("osake_tastings")).toHaveLength(1);
      expect(hook.current.drinks.map((d) => d.name)).toEqual(["山の雪"]);
    });

    it("やり直しの前に別のお酒を選び直したら、記録はそのお酒に1件だけ付く", async () => {
      const hook = await setup();
      const other = await record(hook, draft({ name: "海の音" }));
      const ids = openForm();
      fake.failNext("osake_tastings", "insert", { afterWrite: true });
      await record(hook, draft(), null, ids);
      await record(hook, draft({ drinkId: other!.id, name: other!.name }), null, ids);
      expect(fake.rows("osake_tastings").filter((t) => t.id === ids.tastingId).map((t) => t.drink_id)).toEqual([other!.id]);
      expect(fake.rows("osake_tastings")).toHaveLength(2);
    });

    it("写真を置いた応答が届かなかったときは、置き直して保存できる", async () => {
      const hook = await setup();
      const ids = openForm();
      fake.failNext(PHOTO_BUCKET, "upload", { afterWrite: true });
      expect(await record(hook, draft(), photo, ids)).toBeNull();
      expect(await record(hook, draft(), photo, ids)).not.toBeNull();
      expect(fake.rows("osake_tastings")).toHaveLength(1);
      expect([...fake.files(PHOTO_BUCKET)]).toEqual([fake.rows("osake_tastings")[0]!.photo_path]);
    });
  });

  it("入力に不足があれば、何も書き込まない", async () => {
    const hook = await setup();
    expect(await record(hook, draft({ rating: null }))).toBeNull();
    expect(hook.current.error).toBe("「どうだった?」を選んでください");
    expect(fake.rows("osake_drinks")).toHaveLength(0);
  });
});

describe("消す・共有する", () => {
  async function withOne() {
    const hook = await setup();
    const drink = await record(hook, draft(), photo);
    return { hook, drinkId: drink!.id, tastingId: hook.current.tastings[0]!.id };
  }

  it("お酒を消すと、記録と写真も消える", async () => {
    const { hook, drinkId } = await withOne();
    expect(await act(() => hook.current.removeDrink(drinkId))).toBe(true);
    expect(hook.current.drinks).toEqual([]);
    expect(hook.current.tastings).toEqual([]);
    expect(fake.rows("osake_tastings")).toEqual([]);
    expect([...fake.files(PHOTO_BUCKET)]).toEqual([]);
  });

  it("消せなかったら、画面にも写真にも残し、失敗を知らせる", async () => {
    const { hook, drinkId, tastingId } = await withOne();
    fake.failNext("osake_drinks", "delete");
    expect(await act(() => hook.current.removeDrink(drinkId))).toBe(false);
    fake.failNext("osake_tastings", "delete");
    expect(await act(() => hook.current.removeTasting(tastingId))).toBe(false);
    expect(hook.current.error).toBeTruthy();
    expect(hook.current.drinks).toHaveLength(1);
    expect(hook.current.tastings).toHaveLength(1);
    expect(fake.files(PHOTO_BUCKET).size).toBe(1);
  });

  it("記録を1件消しても、お酒は残る", async () => {
    const { hook, tastingId } = await withOne();
    expect(await act(() => hook.current.removeTasting(tastingId))).toBe(true);
    expect(hook.current.tastings).toEqual([]);
    expect(hook.current.drinks).toHaveLength(1);
    expect([...fake.files(PHOTO_BUCKET)]).toEqual([]);
  });

  it("共有の切り替えに失敗したら、画面の値を変えない", async () => {
    const { hook, drinkId } = await withOne();
    fake.failNext("osake_drinks", "update");
    expect(await act(() => hook.current.toggleShared(drinkId, true))).toBe(false);
    expect(hook.current.drinks[0]!.shared).toBe(false);
    expect(await act(() => hook.current.toggleShared(drinkId, true))).toBe(true);
    expect(hook.current.drinks[0]!.shared).toBe(true);
    expect(fake.rows("osake_drinks")[0]!.shared).toBe(true);
  });
});
