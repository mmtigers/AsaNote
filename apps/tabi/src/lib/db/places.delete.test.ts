import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, type FakeSupabase } from "@note/core/platform/testing/fakeSupabase";

// 消すときの順番: 行を先に消し、消せたら写真を消す。写真の削除の失敗は報告する(#492)。
const state = vi.hoisted(() => ({ client: null as unknown, report: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.client }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: state.report }));

import { PHOTO_BUCKET } from "@/lib/photoPath";
import { deletePlace, deleteVisit, removePhotos } from "./places";

let fake: FakeSupabase;
const mine = "me/p1/v1/ph1.jpg";

beforeEach(() => {
  state.report.mockReset();
  fake = createFakeSupabase({
    tables: {
      tabi_places: { keys: [["id"]] },
      tabi_visits: { keys: [["id"]], refs: [{ column: "place_id", table: "tabi_places", to: "id", onDelete: "cascade" }] },
    },
  });
  state.client = fake.client;
  fake.rows("tabi_places").push({ id: "p1" });
  fake.rows("tabi_visits").push({ id: "v1", place_id: "p1", photo_path: mine });
  fake.files(PHOTO_BUCKET).add(mine);
});

describe("deletePlace(#492)", () => {
  it("行を消してから、写真を消す", async () => {
    await deletePlace("p1", [mine]);
    expect(fake.rows("tabi_places")).toEqual([]);
    expect(fake.rows("tabi_visits")).toEqual([]);
    expect(fake.files(PHOTO_BUCKET).size).toBe(0);
    const order = fake.calls.map((c) => `${c.target}:${c.op}`);
    expect(order.indexOf("tabi_places:delete")).toBeLessThan(order.indexOf(`${PHOTO_BUCKET}:remove`));
  });

  it("行の削除に失敗したら、写真は残す", async () => {
    fake.failNext("tabi_places", "delete");
    await expect(deletePlace("p1", [mine])).rejects.toBeTruthy();
    expect(fake.rows("tabi_places")).toHaveLength(1);
    expect(fake.files(PHOTO_BUCKET).has(mine)).toBe(true);
  });

  it("消せる行が無かった(消されていた・消す権限が無い)ときも、写真は消さない", async () => {
    await deletePlace("other", [mine]);
    expect(fake.files(PHOTO_BUCKET).has(mine)).toBe(true);
  });

  it("写真を消せなかったら、報告する(行の削除は成功のまま)", async () => {
    fake.failNext(PHOTO_BUCKET, "remove", { error: { message: "permission denied" } });
    await expect(deletePlace("p1", [mine])).resolves.toBeUndefined();
    expect(state.report).toHaveBeenCalledWith("tabi/remove-photos", expect.objectContaining({ message: "permission denied" }), { count: 1 });
  });
});

describe("deleteVisit(#492)", () => {
  it("行を消してから写真を消し、行を消せなければ写真は残す", async () => {
    fake.failNext("tabi_visits", "delete");
    await expect(deleteVisit("v1", [mine])).rejects.toBeTruthy();
    expect(fake.files(PHOTO_BUCKET).has(mine)).toBe(true);

    await deleteVisit("v1", [mine]);
    expect(fake.rows("tabi_visits")).toEqual([]);
    expect(fake.files(PHOTO_BUCKET).size).toBe(0);
  });
});

describe("removePhotos(#492)", () => {
  it("Storage が例外を投げても、報告して続ける", async () => {
    state.client = { storage: { from: () => ({ remove: () => Promise.reject(new Error("offline")) }) } };
    await expect(removePhotos([mine])).resolves.toBeUndefined();
    expect(state.report).toHaveBeenCalledWith("tabi/remove-photos", expect.any(Error), { count: 1 });
  });
});
