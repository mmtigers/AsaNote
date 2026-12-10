import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => ({ from: mocks.from }) }));

import { listAllComments, listAllLinks } from "./exportData";

beforeEach(() => {
  mocks.from.mockReset();
});

describe("listAllLinks", () => {
  it("見られるリンクを、足した順に読む", async () => {
    const order = vi.fn().mockResolvedValue({ data: [{ item_id: "d1", url: "https://e.com", title: null }], error: null });
    mocks.from.mockReturnValue({ select: () => ({ order }) });
    expect(await listAllLinks()).toEqual([{ itemId: "d1", url: "https://e.com", title: null }]);
    expect(mocks.from).toHaveBeenCalledWith("yume_item_links");
    expect(order).toHaveBeenCalledWith("created_at", { ascending: true });
  });
  it("読めなければ投げる", async () => {
    mocks.from.mockReturnValue({ select: () => ({ order: vi.fn().mockResolvedValue({ data: null, error: new Error("boom") }) }) });
    await expect(listAllLinks()).rejects.toThrow("boom");
  });
});

describe("listAllComments", () => {
  it("見られるコメントを、古い順に読む", async () => {
    const order = vi.fn().mockResolvedValue({
      data: [{ id: "c1", item_id: "d1", user_id: null, body: "x", created_at: "t1", updated_at: "t2" }],
      error: null,
    });
    mocks.from.mockReturnValue({ select: () => ({ order }) });
    expect(await listAllComments()).toEqual([{ id: "c1", itemId: "d1", userId: null, body: "x", createdAt: "t1", updatedAt: "t2" }]);
    expect(mocks.from).toHaveBeenCalledWith("yume_comments");
  });
  it("読めなければ投げる", async () => {
    mocks.from.mockReturnValue({ select: () => ({ order: vi.fn().mockResolvedValue({ data: null, error: new Error("boom") }) }) });
    await expect(listAllComments()).rejects.toThrow("boom");
  });
});
