import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ update: vi.fn(), del: vi.fn(), remove: vi.fn(), extras: vi.fn(), order: [] as string[] }));
vi.mock("@note/core/platform/supabase/client", () => ({
  getSupabaseClient: () => ({
    from: () => ({
      // 補足写真の一覧(deleteWork が、実体も消すために読む)
      select: () => ({ eq: () => ({ order: () => mocks.extras() }) }),
      update: (row: unknown) => ({ eq: (_c: string, id: string) => ({ select: () => mocks.update(row, id) }) }),
      delete: () => ({
        eq: (_c: string, id: string) => {
          mocks.order.push("delete row");
          return mocks.del(id);
        },
      }),
    }),
    storage: {
      from: () => ({
        remove: (paths: string[]) => {
          mocks.order.push("remove photos");
          return mocks.remove(paths);
        },
      }),
    },
  }),
}));

import { deleteWork, restoreWork, trashWork, updateWork } from "./works";

beforeEach(() => {
  mocks.update.mockReset();
  mocks.del.mockReset();
  mocks.remove.mockReset();
  mocks.extras.mockReset();
  mocks.extras.mockResolvedValue({ data: [], error: null });
  mocks.order.length = 0;
});

describe("updateWork", () => {
  it("変える項目だけを、DB の列名にして送る", async () => {
    mocks.update.mockResolvedValue({ data: [{ id: "w1" }], error: null });
    await updateWork("w1", { title: " にじ ", isFeatured: true });
    expect(mocks.update).toHaveBeenCalledWith({ title: "にじ", is_featured: true }, "w1");
  });

  it("RLS で0件になったら、失敗として伝える", async () => {
    mocks.update.mockResolvedValue({ data: [], error: null });
    await expect(updateWork("w1", { frame: "gold" })).rejects.toThrow("この作品は直せませんでした");
  });

  it("何も変えないなら、送らない", async () => {
    await updateWork("w1", {});
    expect(mocks.update).not.toHaveBeenCalled();
  });
});

describe("deleteWork", () => {
  const work = { id: "w1", imagePath: "u1/w1.jpg", thumbPath: "u1/w1_thumb.jpg" };

  it("写真を先に消してから、作品の行を消す", async () => {
    mocks.remove.mockResolvedValue({ data: [], error: null });
    mocks.del.mockResolvedValue({ error: null });
    await deleteWork(work);
    expect(mocks.order).toEqual(["remove photos", "delete row"]);
    expect(mocks.remove).toHaveBeenCalledWith(["u1/w1.jpg", "u1/w1_thumb.jpg"]);
    expect(mocks.del).toHaveBeenCalledWith("w1");
  });

  it("補足写真の実体も、行を消す前にまとめて消す", async () => {
    mocks.extras.mockResolvedValue({ data: [{ id: "p1", work_id: "w1", image_path: "u1/p1_extra.jpg", width: 1, height: 1, created_at: "x" }], error: null });
    mocks.remove.mockResolvedValue({ data: [], error: null });
    mocks.del.mockResolvedValue({ error: null });
    await deleteWork(work);
    expect(mocks.remove).toHaveBeenCalledWith(["u1/w1.jpg", "u1/w1_thumb.jpg", "u1/p1_extra.jpg"]);
    expect(mocks.order).toEqual(["remove photos", "delete row"]);
  });

  it("写真を消せなければ、行は消さない", async () => {
    mocks.remove.mockResolvedValue({ data: null, error: new Error("network") });
    await expect(deleteWork(work)).rejects.toThrow("network");
    expect(mocks.del).not.toHaveBeenCalled();
  });
});

describe("trashWork / restoreWork", () => {
  it("ゴミ箱に入れる: 削除日時だけを入れる(行も写真も消さない)", async () => {
    mocks.update.mockResolvedValue({ data: [{ id: "w1" }], error: null });
    await trashWork("w1");
    const [row, id] = mocks.update.mock.calls[0] as [{ deleted_at: string }, string];
    expect(id).toBe("w1");
    expect(Number.isNaN(Date.parse(row.deleted_at))).toBe(false);
    expect(mocks.del).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("元に戻す: 削除日時を null に戻す", async () => {
    mocks.update.mockResolvedValue({ data: [{ id: "w1" }], error: null });
    await restoreWork("w1");
    expect(mocks.update).toHaveBeenCalledWith({ deleted_at: null }, "w1");
  });

  it("RLS で0件になったら、失敗として伝える", async () => {
    mocks.update.mockResolvedValue({ data: [], error: null });
    await expect(trashWork("w1")).rejects.toThrow("この作品は変えられませんでした");
  });
});
