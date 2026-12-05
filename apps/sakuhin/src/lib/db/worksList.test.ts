import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ order2: vi.fn(), createSignedUrls: vi.fn(), select: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({
  getSupabaseClient: () => ({
    from: () => ({ select: mocks.select }),
    storage: { from: () => ({ createSignedUrls: mocks.createSignedUrls }) },
  }),
}));

import { getPhotoUrls, listTrashedWorks, listWorks } from "./works";

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.select.mockReturnValue({ is: () => ({ order: () => ({ order: mocks.order2 }) }), not: () => ({ order: mocks.order2 }) });
});

describe("listWorks", () => {
  it("行を、画面で使う形にして返す", async () => {
    mocks.order2.mockResolvedValue({
      data: [
        {
          id: "w1",
          child_id: "c1",
          created_by: "u1",
          made_on: "2026-11-20",
          title: "ママとうさぎ",
          kind: "drawing",
          memo: "",
          frame: "wood",
          is_featured: true,
          image_path: "u1/w1.jpg",
          thumb_path: "u1/w1_thumb.jpg",
          width: 1200,
          height: 1640,
          created_at: "2026-11-20T09:00:00Z",
          deleted_at: null,
        },
      ],
      error: null,
    });
    expect(await listWorks()).toEqual([
      expect.objectContaining({ id: "w1", childId: "c1", madeOn: "2026-11-20", isFeatured: true, thumbPath: "u1/w1_thumb.jpg" }),
    ]);
  });

  it("サーバーのエラーはそのまま投げる", async () => {
    mocks.order2.mockResolvedValue({ data: null, error: new Error("rls") });
    await expect(listWorks()).rejects.toThrow("rls");
  });
});

describe("listTrashedWorks", () => {
  it("ゴミ箱の作品を、削除日時つきで返す", async () => {
    mocks.order2.mockResolvedValue({
      data: [
        {
          id: "w1", child_id: "c1", created_by: "u1", made_on: "2026-11-20", title: "", kind: "drawing", memo: "", frame: "copper",
          is_featured: false, image_path: "u1/w1.jpg", thumb_path: "u1/w1_thumb.jpg", width: 1, height: 1,
          created_at: "2026-11-20T09:00:00Z", deleted_at: "2026-12-05T01:00:00Z",
        },
      ],
      error: null,
    });
    expect(await listTrashedWorks()).toEqual([expect.objectContaining({ id: "w1", deletedAt: "2026-12-05T01:00:00Z" })]);
  });
});

describe("getPhotoUrls", () => {
  it("署名付き URL を、パスごとに返す(読めなかった写真は含まない)", async () => {
    mocks.createSignedUrls.mockResolvedValue({
      data: [
        { path: "a.jpg", signedUrl: "https://x/a", error: null },
        { path: "b.jpg", signedUrl: null, error: "not found" },
      ],
      error: null,
    });
    const urls = await getPhotoUrls(["a.jpg", "b.jpg"]);
    expect([...urls.entries()]).toEqual([["a.jpg", "https://x/a"]]);
  });

  it("パスが無ければ問い合わせない", async () => {
    expect((await getPhotoUrls([])).size).toBe(0);
    expect(mocks.createSignedUrls).not.toHaveBeenCalled();
  });
});
