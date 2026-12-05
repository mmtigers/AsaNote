import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  count: vi.fn(),
  insertSingle: vi.fn(),
  insert: vi.fn(),
  del: vi.fn(),
  order: [] as string[],
}));
vi.mock("@note/core/platform/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: { getUser: mocks.getUser },
    storage: {
      from: () => ({
        upload: (...args: unknown[]) => {
          mocks.order.push("upload");
          return mocks.upload(...args);
        },
        remove: (paths: string[]) => {
          mocks.order.push("remove");
          return mocks.remove(paths);
        },
      }),
    },
    from: () => ({
      select: () => ({ eq: () => ({ order: () => mocks.count() }) }),
      insert: (row: unknown) => {
        mocks.order.push("insert");
        mocks.insert(row);
        return { select: () => ({ single: () => mocks.insertSingle() }) };
      },
      delete: () => ({
        eq: (_c: string, id: string) => {
          mocks.order.push("delete row");
          return mocks.del(id);
        },
      }),
    }),
  }),
}));

import { MAX_WORK_PHOTOS, WORK_PHOTO_LIMIT_MESSAGE, addWorkPhoto, deleteWorkPhoto, extraPathFor } from "./works";

const photo = { blob: new Blob(["x"]), width: 800, height: 600 };
const row = { id: "p", work_id: "w1", image_path: "u1/p_extra.jpg", width: 800, height: 600, created_at: "2026-11-28" };

beforeEach(() => {
  Object.values(mocks).forEach((m) => typeof m !== "object" && m.mockReset());
  mocks.order.length = 0;
  mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  mocks.count.mockResolvedValue({ data: [], error: null });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
  mocks.insertSingle.mockResolvedValue({ data: row, error: null });
  mocks.del.mockResolvedValue({ error: null });
});

describe("補足写真", () => {
  it("置き場所は、自分のフォルダの <id>_extra.jpg", () => {
    expect(extraPathFor("u1", "p1")).toBe("u1/p1_extra.jpg");
    expect(MAX_WORK_PHOTOS).toBe(3);
  });

  it("addWorkPhoto: 写真を先に送ってから、行を作る", async () => {
    const result = await addWorkPhoto("w1", photo);
    expect(mocks.order).toEqual(["upload", "insert"]);
    expect(result).toMatchObject({ workId: "w1", imagePath: "u1/p_extra.jpg", width: 800, height: 600 });
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ work_id: "w1", width: 800, height: 600, image_path: expect.stringMatching(/^u1\/[0-9a-f-]+_extra\.jpg$/) }),
    );
  });

  it("addWorkPhoto: すでに3枚あれば、送らずに断る", async () => {
    mocks.count.mockResolvedValue({ data: [row, row, row], error: null });
    await expect(addWorkPhoto("w1", photo)).rejects.toThrow(WORK_PHOTO_LIMIT_MESSAGE);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("addWorkPhoto: 行を作れなければ、送った写真を消す(DB の上限のエラーは分かりやすい文言にする)", async () => {
    mocks.insertSingle.mockResolvedValue({ data: null, error: { code: "P0001", message: "sakuhin_work_photo_limit" } });
    await expect(addWorkPhoto("w1", photo)).rejects.toThrow(WORK_PHOTO_LIMIT_MESSAGE);
    expect(mocks.remove).toHaveBeenCalledTimes(1);
  });

  it("addWorkPhoto: ログインしていなければ、何も送らない", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    await expect(addWorkPhoto("w1", photo)).rejects.toThrow("ログインが必要です");
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("deleteWorkPhoto: 実体を先に消してから、行を消す", async () => {
    await deleteWorkPhoto({ id: "p", imagePath: "u1/p_extra.jpg" });
    expect(mocks.order).toEqual(["remove", "delete row"]);
    expect(mocks.remove).toHaveBeenCalledWith(["u1/p_extra.jpg"]);
  });

  it("deleteWorkPhoto: 実体を消せなければ、行は消さない", async () => {
    mocks.remove.mockResolvedValue({ error: new Error("network") });
    await expect(deleteWorkPhoto({ id: "p", imagePath: "x" })).rejects.toThrow("network");
    expect(mocks.del).not.toHaveBeenCalled();
  });
});
