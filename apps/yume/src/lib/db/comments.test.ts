import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => ({ from: mocks.from }) }));

import {
  MAX_COMMENT_LENGTH,
  addComment,
  commentAuthor,
  deleteComment,
  formatCommentDate,
  isEdited,
  listComments,
  updateComment,
  validateCommentBody,
} from "./comments";

beforeEach(() => {
  mocks.from.mockReset();
});

describe("listComments", () => {
  it("そのゆめのコメントを、古い順に読む", async () => {
    const order = vi.fn().mockResolvedValue({
      data: [{ id: "c1", item_id: "d1", user_id: "u1", body: "いいね", created_at: "2026-11-20T01:00:00Z", updated_at: "2026-11-20T01:00:00Z" }],
      error: null,
    });
    const eq = vi.fn(() => ({ order }));
    mocks.from.mockReturnValue({ select: () => ({ eq }) });
    expect(await listComments("d1")).toEqual([
      { id: "c1", itemId: "d1", userId: "u1", body: "いいね", createdAt: "2026-11-20T01:00:00Z", updatedAt: "2026-11-20T01:00:00Z" },
    ]);
    expect(mocks.from).toHaveBeenCalledWith("yume_comments");
    expect(eq).toHaveBeenCalledWith("item_id", "d1");
    expect(order).toHaveBeenCalledWith("created_at", { ascending: true });
  });

  it("読めなければ投げる", async () => {
    mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ order: vi.fn().mockResolvedValue({ data: null, error: new Error("boom") }) }) }) });
    await expect(listComments("d1")).rejects.toThrow("boom");
  });
});

describe("validateCommentBody", () => {
  it("1〜200文字(前後の空白は数えない)。空白だけは不可", () => {
    expect(validateCommentBody("いいね")).toBeNull();
    expect(validateCommentBody("あ".repeat(MAX_COMMENT_LENGTH))).toBeNull();
    expect(validateCommentBody(` ${"あ".repeat(MAX_COMMENT_LENGTH)} `)).toBeNull();
    expect(validateCommentBody("")).toBe("コメントを入力してください");
    expect(validateCommentBody(" \n　")).toBe("コメントを入力してください");
    expect(validateCommentBody("あ".repeat(MAX_COMMENT_LENGTH + 1))).toBe("コメントは200文字以内で入力してください");
  });
});

describe("addComment", () => {
  it("端末で決めた id で、前後の空白を落として足す", async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ insert });
    await addComment("c1", "d1", "  ホテルはミラコスタがいいな  ");
    expect(insert).toHaveBeenCalledWith({ id: "c1", item_id: "d1", body: "ホテルはミラコスタがいいな" });
  });

  it("前の試行で保存できていた(同じ id がある)ときは、その行を直す", async () => {
    const insert = vi.fn().mockResolvedValue({ error: { code: "23505", message: "duplicate" } });
    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn(() => ({ eq }));
    mocks.from.mockReturnValue({ insert, update });
    await addComment("c1", "d1", "あとで直した文");
    expect(update).toHaveBeenCalledWith({ body: "あとで直した文" });
    expect(eq).toHaveBeenCalledWith("id", "c1");
  });

  it("ほかのエラーは投げる。入力が正しくなければ送らない", async () => {
    mocks.from.mockReturnValue({ insert: vi.fn().mockResolvedValue({ error: new Error("通信できません") }) });
    await expect(addComment("c1", "d1", "こんにちは")).rejects.toThrow("通信できません");
    mocks.from.mockReset();
    await expect(addComment("c1", "d1", "  ")).rejects.toThrow("入力してください");
    expect(mocks.from).not.toHaveBeenCalled();
  });
});

describe("updateComment", () => {
  it("本文だけを直す", async () => {
    const select = vi.fn().mockResolvedValue({ data: [{ id: "c1" }], error: null });
    const eq = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq }));
    mocks.from.mockReturnValue({ update });
    await updateComment("c1", " 直した ");
    expect(update).toHaveBeenCalledWith({ body: "直した" });
    expect(eq).toHaveBeenCalledWith("id", "c1");
  });

  it("消された・直せなくなったコメントなら、そう知らせる", async () => {
    mocks.from.mockReturnValue({ update: () => ({ eq: () => ({ select: vi.fn().mockResolvedValue({ data: [], error: null }) }) }) });
    await expect(updateComment("c1", "直した")).rejects.toThrow("見つかりませんでした");
  });
});

describe("deleteComment", () => {
  it("消す。失敗したら投げる", async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ delete: () => ({ eq }) });
    await deleteComment("c1");
    expect(eq).toHaveBeenCalledWith("id", "c1");
    eq.mockResolvedValue({ error: new Error("boom") });
    await expect(deleteComment("c1")).rejects.toThrow("boom");
  });
});

describe("commentAuthor", () => {
  const names = new Map([
    ["u-mama", "ママ"],
    ["u-me", "パパ"],
  ]);
  const members = new Set(["u-mama", "u-me", "u-new"]);

  it("呼び名があれば呼び名。自分は呼び名が無ければ「自分」、ほかの人は「家族」", () => {
    expect(commentAuthor("u-mama", "u-me", names, members)).toBe("ママ");
    expect(commentAuthor("u-me", "u-me", names, members)).toBe("パパ");
    expect(commentAuthor("u-me", "u-me", new Map(), members)).toBe("自分");
    expect(commentAuthor("u-new", "u-me", names, members)).toBe("家族");
  });

  it("退会した人(null)と、家族を抜けた人は「元メンバー」", () => {
    expect(commentAuthor(null, "u-me", names, members)).toBe("元メンバー");
    expect(commentAuthor("u-left", "u-me", names, members)).toBe("元メンバー");
  });

  it("今の家族が読めなかったときは、「元メンバー」とは言い切れないので「家族」", () => {
    expect(commentAuthor("u-left", "u-me", names, null)).toBe("家族");
    expect(commentAuthor(null, "u-me", names, null)).toBe("元メンバー");
  });
});

describe("isEdited", () => {
  it("直した(更新が足したときより1秒を超えて後)ものだけ", () => {
    expect(isEdited({ createdAt: "2026-11-20T01:00:00.000Z", updatedAt: "2026-11-20T01:00:00.000Z" })).toBe(false);
    expect(isEdited({ createdAt: "2026-11-20T01:00:00.000Z", updatedAt: "2026-11-20T01:00:00.400Z" })).toBe(false);
    expect(isEdited({ createdAt: "2026-11-20T01:00:00.000Z", updatedAt: "2026-11-21T09:30:00.000Z" })).toBe(true);
  });
});

describe("formatCommentDate", () => {
  it("今年は「月/日」、去年以前は「年/月/日」(日本時間。時刻は出さない)", () => {
    expect(formatCommentDate("2026-11-20T01:00:00Z", 2026)).toBe("11/20");
    expect(formatCommentDate("2025-11-20T01:00:00Z", 2026)).toBe("2025/11/20");
    // UTC では前日の 23:30 でも、日本時間では翌日。
    expect(formatCommentDate("2026-03-09T15:30:00Z", 2026)).toBe("3/10");
    expect(formatCommentDate("2025-12-31T15:30:00Z", 2026)).toBe("1/1");
  });
});
