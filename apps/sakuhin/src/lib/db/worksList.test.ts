import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeSupabase } from "@note/core/platform/testing/fakeSupabase";

const mocks = vi.hoisted(() => ({ order2: vi.fn(), createSignedUrls: vi.fn(), select: vi.fn(), client: null as unknown }));
vi.mock("@note/core/platform/supabase/client", () => ({
  getSupabaseClient: () =>
    mocks.client ?? {
      from: () => ({ select: mocks.select }),
      storage: { from: () => ({ createSignedUrls: mocks.createSignedUrls }) },
    },
}));

import { getPhotoUrls, listTrashedWorks, listWorks } from "./works";

beforeEach(() => {
  for (const m of [mocks.order2, mocks.createSignedUrls, mocks.select]) m.mockReset();
  mocks.client = null;
  // 一覧はページに分けて読む(order を重ねて range。#490)。range が1ページ分を返す。
  const query = { order: () => query, range: mocks.order2 };
  mocks.select.mockReturnValue({ is: () => query, not: () => query });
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

describe("listWorks: 1回に返る行数の上限を超えても(#490)", () => {
  it("1000 行を超える作品を、欠けず重ならずに新しい順で返す", async () => {
    const fake = createFakeSupabase({ maxRows: 1000, unstableTies: true });
    const rows = fake.rows("sakuhin_works");
    for (let i = 0; i < 2300; i++) {
      rows.push({
        id: `w${String(i).padStart(5, "0")}`, child_id: "c1", created_by: "u1", made_on: `2026-0${(i % 9) + 1}-01`, title: "", kind: "drawing", memo: "",
        frame: "wood", is_featured: false, image_path: "p", thumb_path: "t", width: 1, height: 1, created_at: "2026-01-01T00:00:00Z", deleted_at: null,
      });
    }
    mocks.client = fake.client;
    const works = await listWorks();
    expect(works).toHaveLength(2300);
    expect(new Set(works.map((w) => w.id)).size).toBe(2300);
    expect(works[0]!.madeOn).toBe("2026-09-01");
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
