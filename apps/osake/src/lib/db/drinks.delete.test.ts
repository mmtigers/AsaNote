import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, type FakeSupabase } from "@note/core/platform/testing/fakeSupabase";

// 消すときの順番: 行を先に消し、消せたら写真を消す。写真の削除の失敗は報告する(#492)。
const state = vi.hoisted(() => ({ client: null as unknown, report: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.client }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: state.report }));

import { PHOTO_BUCKET } from "@/lib/photoPath";
import { deleteDrink, deleteTasting, removePhotos } from "./drinks";

let fake: FakeSupabase;
const mine = "me/d1/t1.jpg";

beforeEach(() => {
  state.report.mockReset();
  fake = createFakeSupabase({
    tables: {
      osake_drinks: { keys: [["id"]] },
      osake_tastings: { keys: [["id"]], refs: [{ column: "drink_id", table: "osake_drinks", to: "id", onDelete: "cascade" }] },
    },
  });
  state.client = fake.client;
  fake.rows("osake_drinks").push({ id: "d1" });
  fake.rows("osake_tastings").push({ id: "t1", drink_id: "d1", photo_path: mine });
  fake.files(PHOTO_BUCKET).add(mine);
});

describe("deleteDrink(#492)", () => {
  it("行を消してから、写真を消す", async () => {
    await deleteDrink("d1", [mine]);
    expect(fake.rows("osake_drinks")).toEqual([]);
    expect(fake.rows("osake_tastings")).toEqual([]);
    expect(fake.files(PHOTO_BUCKET).size).toBe(0);
    const order = fake.calls.map((c) => `${c.target}:${c.op}`);
    expect(order.indexOf("osake_drinks:delete")).toBeLessThan(order.indexOf(`${PHOTO_BUCKET}:remove`));
  });

  it("行の削除に失敗したら、写真は残す", async () => {
    fake.failNext("osake_drinks", "delete");
    await expect(deleteDrink("d1", [mine])).rejects.toBeTruthy();
    expect(fake.rows("osake_drinks")).toHaveLength(1);
    expect(fake.files(PHOTO_BUCKET).has(mine)).toBe(true);
  });

  it("消せる行が無かった(消されていた・消す権限が無い)ときも、写真は消さない", async () => {
    await deleteDrink("other", [mine]);
    expect(fake.files(PHOTO_BUCKET).has(mine)).toBe(true);
  });

  it("写真を消せなかったら、報告する(行の削除は成功のまま)", async () => {
    fake.failNext(PHOTO_BUCKET, "remove", { error: { message: "permission denied" } });
    await expect(deleteDrink("d1", [mine])).resolves.toBeUndefined();
    expect(state.report).toHaveBeenCalledWith("osake/remove-photos", expect.objectContaining({ message: "permission denied" }), { count: 1 });
  });
});

describe("deleteTasting(#492)", () => {
  it("行を消してから写真を消し、行を消せなければ写真は残す", async () => {
    fake.failNext("osake_tastings", "delete");
    await expect(deleteTasting("t1", [mine])).rejects.toBeTruthy();
    expect(fake.files(PHOTO_BUCKET).has(mine)).toBe(true);

    await deleteTasting("t1", [mine]);
    expect(fake.rows("osake_tastings")).toEqual([]);
    expect(fake.files(PHOTO_BUCKET).size).toBe(0);
  });
});

describe("removePhotos(#492)", () => {
  it("Storage が例外を投げても、報告して続ける", async () => {
    state.client = { storage: { from: () => ({ remove: () => Promise.reject(new Error("offline")) }) } };
    await expect(removePhotos([mine])).resolves.toBeUndefined();
    expect(state.report).toHaveBeenCalledWith("osake/remove-photos", expect.any(Error), { count: 1 });
  });
});
