import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  remove: vi.fn(),
  insert: vi.fn(),
  getUser: vi.fn(),
}));
vi.mock("@note/core/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: { getUser: mocks.getUser },
    storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove }) },
    from: () => ({ insert: mocks.insert }),
  }),
}));

import { saveWork, validateWork, type WorkInput } from "./works";

const TODAY = "2026-11-28";
const input: WorkInput = {
  id: "w1",
  childId: "c1",
  madeOn: "2026-11-20",
  title: " ママとうさぎ ",
  kind: "drawing",
  memo: "",
  frame: "auto",
  isFeatured: false,
  keepOriginal: true,
};
const images = { image: new Blob(["a"]), thumb: new Blob(["b"]), width: 1200, height: 1640 };

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
  mocks.insert.mockResolvedValue({ error: null });
});

describe("saveWork", () => {
  it("写真(本体・サムネイル)を自分のフォルダへ送ってから、作品の行を作る", async () => {
    const order: string[] = [];
    mocks.upload.mockImplementation(async (path: string) => {
      order.push(`upload ${path}`);
      return { error: null };
    });
    mocks.insert.mockImplementation(async () => {
      order.push("insert");
      return { error: null };
    });

    await saveWork(input, images, TODAY);

    expect(order).toEqual(["upload u1/w1.jpg", "upload u1/w1_thumb.jpg", "insert"]);
    expect(mocks.upload).toHaveBeenCalledWith("u1/w1.jpg", images.image, { contentType: "image/jpeg", upsert: false });
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "w1",
        child_id: "c1",
        title: "ママとうさぎ",
        keep_original: true,
        image_path: "u1/w1.jpg",
        thumb_path: "u1/w1_thumb.jpg",
        width: 1200,
        height: 1640,
      }),
    );
  });

  it("写真を送れなければ、行を作らずに失敗する", async () => {
    mocks.upload.mockResolvedValueOnce({ error: { message: "network" } });
    await expect(saveWork(input, images, TODAY)).rejects.toEqual({ message: "network" });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("行を作れなければ、送った写真を消して失敗する", async () => {
    mocks.insert.mockResolvedValue({ error: { code: "42501", message: "row-level security" } });
    await expect(saveWork(input, images, TODAY)).rejects.toMatchObject({ code: "42501" });
    expect(mocks.remove).toHaveBeenCalledWith(["u1/w1.jpg", "u1/w1_thumb.jpg"]);
  });

  it("再試行: 前回送れていた写真・作れていた行は、成功として扱う(二重に収蔵しない)", async () => {
    mocks.upload.mockResolvedValue({ error: { statusCode: "409", message: "The resource already exists" } });
    mocks.insert.mockResolvedValue({ error: { code: "23505", message: "duplicate key" } });
    await expect(saveWork(input, images, TODAY)).resolves.toBeUndefined();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("ログインしていなければ、何も送らない", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    await expect(saveWork(input, images, TODAY)).rejects.toThrow("ログインが必要です");
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});

describe("validateWork", () => {
  it("作者・制作日・文字数を確かめる", () => {
    expect(validateWork(input, TODAY)).toBeNull();
    expect(validateWork({ ...input, childId: "" }, TODAY)).toBe("作者(お子さま)を選んでください");
    expect(validateWork({ ...input, madeOn: "" }, TODAY)).toBe("制作日を入れてください");
    expect(validateWork({ ...input, madeOn: "2026-11-29" }, TODAY)).toBe("制作日に未来の日付は入れられません");
    expect(validateWork({ ...input, title: "あ".repeat(51) }, TODAY)).toContain("50文字以内");
    expect(validateWork({ ...input, memo: "あ".repeat(201) }, TODAY)).toContain("200文字以内");
  });
});
