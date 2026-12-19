import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "@note/core/platform/testing/fakeSupabase";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  createSignedUrls: vi.fn(),
}));
vi.mock("@note/core/platform/supabase/client", () => ({
  getSupabaseClient: () => ({
    from: mocks.from,
    storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove, createSignedUrls: mocks.createSignedUrls }) },
  }),
}));

import {
  addLink,
  addPhoto,
  deletePhoto,
  getDreamMedia,
  getPhotoUrls,
  listAllPhotos,
  linkLabel,
  photoPath,
  removeAllPhotoFiles,
  removeFulfilledPhotos,
  splitPhotos,
  validateLink,
} from "./media";

const image = { blob: new Blob(["x"], { type: "image/jpeg" }), width: 1600, height: 1200 };

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset();
});

describe("getDreamMedia", () => {
  it("写真とリンクを、足した順に読む", async () => {
    const photosOrder = vi.fn().mockResolvedValue({
      data: [{ id: "p1", item_id: "d1", image_path: "u1/d1/p1.jpg", width: 10, height: 20, for_fulfilled: false }],
      error: null,
    });
    const linksOrder = vi.fn().mockResolvedValue({ data: [{ id: "l1", url: "https://example.com", title: null }], error: null });
    mocks.from.mockImplementation((table: string) => ({
      select: () => ({ eq: () => ({ order: table === "yume_item_photos" ? photosOrder : linksOrder }) }),
    }));
    expect(await getDreamMedia("d1")).toEqual({
      photos: [{ id: "p1", itemId: "d1", path: "u1/d1/p1.jpg", width: 10, height: 20, forFulfilled: false }],
      links: [{ id: "l1", url: "https://example.com", title: null }],
    });
    expect(photosOrder).toHaveBeenCalledWith("created_at", { ascending: true });
  });
});

describe("getPhotoUrls", () => {
  it("読めた写真の URL だけを返す(有効期限は10分)", async () => {
    mocks.createSignedUrls.mockResolvedValue({
      data: [
        { path: "a.jpg", signedUrl: "https://s/a", error: null },
        { path: "b.jpg", signedUrl: "", error: "not found" },
      ],
      error: null,
    });
    const urls = await getPhotoUrls(["a.jpg", "b.jpg"]);
    expect([...urls]).toEqual([["a.jpg", "https://s/a"]]);
    expect(mocks.createSignedUrls).toHaveBeenCalledWith(["a.jpg", "b.jpg"], 600);
    expect(await getPhotoUrls([])).toEqual(new Map());
  });
});

describe("addPhoto", () => {
  it("写真を先に送ってから、行を作る", async () => {
    const order: string[] = [];
    mocks.upload.mockImplementation(async () => {
      order.push("upload");
      return { error: null };
    });
    const insert = vi.fn(async () => {
      order.push("insert");
      return { error: null };
    });
    mocks.from.mockReturnValue({ insert });
    await addPhoto("u1", "d1", image);
    expect(order).toEqual(["upload", "insert"]);
    const [path, blob, options] = mocks.upload.mock.calls[0]!;
    expect(path).toMatch(/^u1\/d1\/[0-9a-f-]{36}\.jpg$/);
    expect(blob).toBe(image.blob);
    expect(options).toEqual({ contentType: "image/jpeg", upsert: false });
    const row = (insert.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(row).toEqual({
      id: expect.any(String),
      item_id: "d1",
      created_by: "u1",
      image_path: path,
      width: 1600,
      height: 1200,
      for_fulfilled: false,
    });
    expect(path).toBe(photoPath("u1", "d1", row.id as string));
  });

  it("感想の写真は for_fulfilled を付ける", async () => {
    mocks.upload.mockResolvedValue({ error: null });
    const insert = vi.fn().mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ insert });
    await addPhoto("u1", "d1", image, true);
    expect(insert.mock.calls[0]![0]).toMatchObject({ for_fulfilled: true });
  });

  it("行を作れなかったら、送った写真を消して投げる", async () => {
    mocks.upload.mockResolvedValue({ error: null });
    mocks.remove.mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ insert: vi.fn().mockResolvedValue({ error: new Error("yume_item_photo_limit") }) });
    await expect(addPhoto("u1", "d1", image)).rejects.toThrow("yume_item_photo_limit");
    expect(mocks.remove).toHaveBeenCalledWith([mocks.upload.mock.calls[0]![0]]);
  });

  it("送れなかったら、行は作らない", async () => {
    mocks.upload.mockResolvedValue({ error: new Error("通信できません") });
    await expect(addPhoto("u1", "d1", image)).rejects.toThrow("通信できません");
    expect(mocks.from).not.toHaveBeenCalled();
  });
});

describe("deletePhoto", () => {
  it("実体を先に消してから、行を消す。実体を消せなければ行は残す", async () => {
    mocks.remove.mockResolvedValue({ error: null });
    const eq = vi.fn().mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ delete: () => ({ eq }) });
    await deletePhoto({ id: "p1", path: "u1/d1/p1.jpg" });
    expect(mocks.remove).toHaveBeenCalledWith(["u1/d1/p1.jpg"]);
    expect(eq).toHaveBeenCalledWith("id", "p1");

    eq.mockClear();
    mocks.remove.mockResolvedValue({ error: new Error("boom") });
    await expect(deletePhoto({ id: "p1", path: "u1/d1/p1.jpg" })).rejects.toThrow("boom");
    expect(eq).not.toHaveBeenCalled();
  });
});

describe("removeAllPhotoFiles", () => {
  it("そのゆめの写真の実体を全部消す。写真が無ければ何もしない", async () => {
    mocks.from.mockReturnValue({
      select: () => ({ eq: vi.fn().mockResolvedValue({ data: [{ image_path: "a.jpg" }, { image_path: "b.jpg" }], error: null }) }),
    });
    mocks.remove.mockResolvedValue({ error: null });
    await removeAllPhotoFiles("d1");
    expect(mocks.remove).toHaveBeenCalledWith(["a.jpg", "b.jpg"]);

    mocks.remove.mockClear();
    mocks.from.mockReturnValue({ select: () => ({ eq: vi.fn().mockResolvedValue({ data: [], error: null }) }) });
    await removeAllPhotoFiles("d1");
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});

describe("removeFulfilledPhotos", () => {
  it("感想の写真だけを、実体を先に消してから行を消す", async () => {
    const order: string[] = [];
    const selectEq2 = vi.fn().mockResolvedValue({ data: [{ image_path: "a.jpg" }], error: null });
    const selectEq1 = vi.fn(() => ({ eq: selectEq2 }));
    const deleteEq2 = vi.fn(async () => {
      order.push("delete");
      return { error: null };
    });
    const deleteEq1 = vi.fn(() => ({ eq: deleteEq2 }));
    mocks.from.mockReturnValue({ select: () => ({ eq: selectEq1 }), delete: () => ({ eq: deleteEq1 }) });
    mocks.remove.mockImplementation(async () => {
      order.push("remove");
      return { error: null };
    });
    await removeFulfilledPhotos("d1");
    expect(selectEq1).toHaveBeenCalledWith("item_id", "d1");
    expect(selectEq2).toHaveBeenCalledWith("for_fulfilled", true);
    expect(deleteEq2).toHaveBeenCalledWith("for_fulfilled", true);
    expect(mocks.remove).toHaveBeenCalledWith(["a.jpg"]);
    expect(order).toEqual(["remove", "delete"]);
  });

  it("実体を消せなければ、行は残して投げる。写真が無ければ何もしない", async () => {
    const deleteFn = vi.fn();
    mocks.from.mockReturnValue({
      select: () => ({ eq: () => ({ eq: vi.fn().mockResolvedValue({ data: [{ image_path: "a.jpg" }], error: null }) }) }),
      delete: deleteFn,
    });
    mocks.remove.mockResolvedValue({ error: new Error("boom") });
    await expect(removeFulfilledPhotos("d1")).rejects.toThrow("boom");
    expect(deleteFn).not.toHaveBeenCalled();

    mocks.remove.mockClear();
    mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ eq: vi.fn().mockResolvedValue({ data: [], error: null }) }) }) });
    await removeFulfilledPhotos("d1");
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});

describe("splitPhotos", () => {
  it("ゆめの写真と感想の写真に分ける(順はそのまま)", () => {
    const a = { id: "a", forFulfilled: false };
    const b = { id: "b", forFulfilled: true };
    const c = { id: "c", forFulfilled: false };
    expect(splitPhotos([a, b, c])).toEqual({ dream: [a, c], fulfilled: [b] });
  });
});

describe("リンク", () => {
  it("https:// か http:// で始まる URL(2000文字まで)と、100文字までのタイトル", () => {
    expect(validateLink({ url: "https://example.com/a?b=1", title: "" })).toBeNull();
    expect(validateLink({ url: " http://example.com ", title: "公式" })).toBeNull();
    expect(validateLink({ url: "", title: "" })).toBe("リンクの URL を入力してください");
    expect(validateLink({ url: "javascript:alert(1)", title: "" })).toContain("https://");
    expect(validateLink({ url: "https://exa mple.com", title: "" })).toContain("https://");
    expect(validateLink({ url: `https://e.com/${"a".repeat(2000)}`, title: "" })).toContain("2000文字以内");
    expect(validateLink({ url: "https://e.com", title: "あ".repeat(101) })).toContain("100文字以内");
  });

  it("足すときは前後の空白を落とし、空のタイトルは null", async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ insert });
    await addLink("d1", { url: " https://example.com ", title: "  " });
    expect(insert).toHaveBeenCalledWith({ item_id: "d1", url: "https://example.com", title: null });
  });

  it("表示はタイトルがあればタイトル、無ければ URL", () => {
    expect(linkLabel({ url: "https://e.com", title: "公式サイト" })).toBe("公式サイト");
    expect(linkLabel({ url: "https://e.com", title: null })).toBe("https://e.com");
  });
});

describe("listAllPhotos", () => {
  it("見られる写真の行を、足した順に読む(並び順の最後に id を足し、ページに分ける。#490)", async () => {
    const range = vi.fn().mockResolvedValue({
      data: [{ id: "p1", item_id: "d1", image_path: "u1/d1/p1.jpg", width: 10, height: 20, for_fulfilled: true }],
      error: null,
    });
    const order = vi.fn(() => query);
    const query = { order, range };
    mocks.from.mockReturnValue({ select: () => query });
    expect(await listAllPhotos()).toEqual([{ id: "p1", itemId: "d1", path: "u1/d1/p1.jpg", width: 10, height: 20, forFulfilled: true }]);
    expect(mocks.from).toHaveBeenCalledWith("yume_item_photos");
    expect(order.mock.calls).toEqual([
      ["created_at", { ascending: true }],
      ["id", { ascending: true }],
    ]);
  });

  it("1回に返る行数の上限(1000 行)を超えても、すべての写真を返す", async () => {
    const fake = createFakeSupabase({ maxRows: 1000, unstableTies: true });
    for (let i = 0; i < 1200; i++) {
      fake.rows("yume_item_photos").push({ id: `p${i}`, item_id: "d1", image_path: `u1/d1/p${i}.jpg`, width: 1, height: 1, for_fulfilled: false, created_at: "2026-12-05T00:00:00Z" });
    }
    mocks.from.mockImplementation(fake.client.from);
    expect(await listAllPhotos()).toHaveLength(1200);
  });

  it("読めなければ投げる", async () => {
    const query = { order: () => query, range: vi.fn().mockResolvedValue({ data: null, error: new Error("boom") }) };
    mocks.from.mockReturnValue({ select: () => query });
    await expect(listAllPhotos()).rejects.toThrow("boom");
  });
});
