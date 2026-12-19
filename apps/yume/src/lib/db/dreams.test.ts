import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "@note/core/platform/testing/fakeSupabase";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => ({ from: mocks.from }) }));
const media = vi.hoisted(() => ({ removeAllPhotoFiles: vi.fn(), removeFulfilledPhotos: vi.fn() }));
vi.mock("@/lib/db/media", () => media);

import { UNDECIDED, type DreamWhen } from "@/lib/dreams";
import {
  createDream,
  deleteDream,
  fulfillDream,
  listDreams,
  normalizeWhen,
  toDream,
  unfulfillDream,
  updateDream,
  validateDreamInput,
  validateFulfillInput,
  type DreamInput,
} from "./dreams";

beforeEach(() => {
  mocks.from.mockReset();
});

function input(patch: Partial<DreamInput> = {}): DreamInput {
  return { title: "ハワイに家族旅行", memo: "", label: "family", when: UNDECIDED, color: null, emoji: "🌺", ...patch };
}

function when(patch: Partial<DreamWhen>): DreamWhen {
  return { ...UNDECIDED, ...patch };
}

const row = {
  id: "d1",
  created_by: "u1",
  title: "ハワイ",
  memo: "",
  label: "couple",
  when_kind: "age",
  when_year: null,
  when_age: 60,
  when_child_id: null,
  when_user_id: "u1",
  when_trigger: null,
  balloon_color: "pink",
  emoji: "🌺",
  fulfilled_on: null,
  fulfilled_note: null,
  created_at: "2026-12-05T00:00:00Z",
};

describe("toDream", () => {
  it("行を画面の形にする", () => {
    expect(toDream(row)).toEqual({
      id: "d1",
      createdBy: "u1",
      title: "ハワイ",
      memo: "",
      label: "couple",
      when: { kind: "age", year: null, age: 60, childId: null, userId: "u1", trigger: null },
      color: "pink",
      emoji: "🌺",
      fulfilledOn: null,
      fulfilledNote: null,
      createdAt: "2026-12-05T00:00:00Z",
    });
  });
});

describe("listDreams", () => {
  it("新しい順に読む(並び順の最後に id を足し、ページに分ける。#490)", async () => {
    const range = vi.fn().mockResolvedValue({ data: [row], error: null });
    const order = vi.fn(() => query);
    const query = { order, range };
    mocks.from.mockReturnValue({ select: () => query });
    const dreams = await listDreams();
    expect(dreams.map((d) => d.id)).toEqual(["d1"]);
    expect(mocks.from).toHaveBeenCalledWith("yume_items");
    expect(order.mock.calls).toEqual([
      ["created_at", { ascending: false }],
      ["id", { ascending: true }],
    ]);
    expect(range).toHaveBeenCalledWith(0, 999);
  });

  it("1回に返る行数の上限(1000 行)を超えても、すべてのゆめを返す", async () => {
    const fake = createFakeSupabase({ maxRows: 1000, unstableTies: true });
    for (let i = 0; i < 1500; i++) fake.rows("yume_items").push({ ...row, id: `d${String(i).padStart(4, "0")}`, created_at: "2026-12-05T00:00:00Z" });
    mocks.from.mockImplementation(fake.client.from);
    const dreams = await listDreams();
    expect(dreams).toHaveLength(1500);
    expect(new Set(dreams.map((d) => d.id)).size).toBe(1500);
  });
});

describe("normalizeWhen", () => {
  it("種類に合わない値を落とす(DB の check 制約と同じ組み合わせ)", () => {
    const messy = { kind: "year", year: 2030, age: 8, childId: "c1", userId: "u1", trigger: "x" } as const;
    expect(normalizeWhen(messy)).toEqual(when({ kind: "year", year: 2030 }));
    expect(normalizeWhen({ ...messy, kind: "age" })).toEqual(when({ kind: "age", age: 8, childId: "c1" }));
    expect(normalizeWhen({ ...messy, kind: "age", childId: null })).toEqual(when({ kind: "age", age: 8, userId: "u1" }));
    expect(normalizeWhen({ ...messy, kind: "trigger", trigger: " ボーナス " })).toEqual(when({ kind: "trigger", trigger: "ボーナス" }));
    expect(normalizeWhen({ ...messy, kind: "undecided" })).toEqual(UNDECIDED);
  });
});

describe("validateDreamInput", () => {
  it("タイトルだけで足せる", () => {
    expect(validateDreamInput(input({ emoji: null }))).toBeNull();
  });

  it("タイトルは1〜100文字、メモは2000文字まで", () => {
    expect(validateDreamInput(input({ title: "  " }))).toBe("やりたいことを入力してください");
    expect(validateDreamInput(input({ title: "あ".repeat(101) }))).toContain("100文字以内");
    expect(validateDreamInput(input({ memo: "あ".repeat(2001) }))).toContain("2000文字以内");
  });

  it("いつごろの中身", () => {
    expect(validateDreamInput(input({ when: when({ kind: "year" }) }))).toBe("年を選んでください");
    expect(validateDreamInput(input({ when: when({ kind: "age", age: 8 }) }))).toBe("誰の年齢かを選んでください");
    expect(validateDreamInput(input({ when: when({ kind: "age", childId: "c1" }) }))).toBe("年齢を選んでください");
    expect(validateDreamInput(input({ when: when({ kind: "trigger", trigger: " " }) }))).toBe("きっかけを入力してください");
    expect(validateDreamInput(input({ when: when({ kind: "trigger", trigger: "あ".repeat(51) }) }))).toContain("50文字以内");
    expect(validateDreamInput(input({ when: when({ kind: "age", age: 8, childId: "c1" }) }))).toBeNull();
  });
});

describe("createDream", () => {
  it("端末で決めた id で足す。種類に合わない値は送らない", async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ insert });
    await createDream("n1", input({ title: " ハワイ ", when: when({ kind: "year", year: 2030, trigger: "x" }) }));
    expect(insert).toHaveBeenCalledWith({
      id: "n1",
      title: "ハワイ",
      memo: "",
      label: "family",
      when_kind: "year",
      when_year: 2030,
      when_age: null,
      when_child_id: null,
      when_user_id: null,
      when_trigger: null,
      balloon_color: null,
      emoji: "🌺",
    });
  });

  it("前の試行で保存できていた(同じ id がある)ときは、その行を直す", async () => {
    const insert = vi.fn().mockResolvedValue({ error: { code: "23505", message: "duplicate" } });
    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn(() => ({ eq }));
    mocks.from.mockReturnValue({ insert, update });
    await createDream("n1", input());
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ title: "ハワイに家族旅行" }));
    expect(eq).toHaveBeenCalledWith("id", "n1");
  });

  it("ほかのエラーは投げる。入力が正しくなければ送らない", async () => {
    mocks.from.mockReturnValue({ insert: vi.fn().mockResolvedValue({ error: new Error("boom") }) });
    await expect(createDream("n1", input())).rejects.toThrow("boom");
    mocks.from.mockReset();
    await expect(createDream("n1", input({ title: "" }))).rejects.toThrow("やりたいことを入力してください");
    expect(mocks.from).not.toHaveBeenCalled();
  });
});

describe("updateDream", () => {
  it("直す", async () => {
    const select = vi.fn().mockResolvedValue({ data: [{ id: "d1" }], error: null });
    const eq = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq }));
    mocks.from.mockReturnValue({ update });
    await updateDream("d1", input({ label: "couple" }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ label: "couple" }));
    expect(eq).toHaveBeenCalledWith("id", "d1");
  });

  it("消された・見られなくなったゆめなら、そう知らせる", async () => {
    mocks.from.mockReturnValue({ update: () => ({ eq: () => ({ select: vi.fn().mockResolvedValue({ data: [], error: null }) }) }) });
    await expect(updateDream("d1", input())).rejects.toThrow("見つかりませんでした");
  });
});

describe("deleteDream", () => {
  it("写真の実体を先に消してから、ゆめを消す", async () => {
    const order: string[] = [];
    media.removeAllPhotoFiles.mockReset().mockImplementation(async () => {
      order.push("photos");
    });
    const eq = vi.fn(async () => {
      order.push("item");
      return { error: null };
    });
    mocks.from.mockReturnValue({ delete: () => ({ eq }) });
    await deleteDream("d1");
    expect(media.removeAllPhotoFiles).toHaveBeenCalledWith("d1");
    expect(eq).toHaveBeenCalledWith("id", "d1");
    expect(order).toEqual(["photos", "item"]);
  });

  it("写真を消せなければ、ゆめは消さない", async () => {
    media.removeAllPhotoFiles.mockReset().mockRejectedValue(new Error("通信できません"));
    const eq = vi.fn();
    mocks.from.mockReturnValue({ delete: () => ({ eq }) });
    await expect(deleteDream("d1")).rejects.toThrow("通信できません");
    expect(eq).not.toHaveBeenCalled();
  });
});

describe("validateFulfillInput", () => {
  const today = "2026-12-07";

  it("叶った日は今日まで。過去は制限なし", () => {
    expect(validateFulfillInput({ on: "2026-12-07", note: "" }, today)).toBeNull();
    expect(validateFulfillInput({ on: "1990-04-01", note: "" }, today)).toBeNull();
    expect(validateFulfillInput({ on: "2026-12-08", note: "" }, today)).toBe("叶った日は、今日までの日を選んでください");
    expect(validateFulfillInput({ on: "", note: "" }, today)).toBe("叶った日を選んでください");
    expect(validateFulfillInput({ on: "2026-02-30", note: "" }, today)).toBe("叶った日が正しくありません");
    expect(validateFulfillInput({ on: "2026/12/01", note: "" }, today)).toBe("叶った日が正しくありません");
  });

  it("感想は500文字まで", () => {
    expect(validateFulfillInput({ on: today, note: "あ".repeat(500) }, today)).toBeNull();
    expect(validateFulfillInput({ on: today, note: "あ".repeat(501) }, today)).toContain("500文字以内");
  });
});

describe("fulfillDream", () => {
  it("叶った日と感想を保存する。空の感想は null", async () => {
    const select = vi.fn().mockResolvedValue({ data: [{ id: "d1" }], error: null });
    const eq = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq }));
    mocks.from.mockReturnValue({ update });
    await fulfillDream("d1", { on: "2026-08-10", note: " 最高だった " }, "2026-12-07");
    expect(update).toHaveBeenCalledWith({ fulfilled_on: "2026-08-10", fulfilled_note: "最高だった" });
    expect(eq).toHaveBeenCalledWith("id", "d1");
    await fulfillDream("d1", { on: "2026-08-10", note: "  " }, "2026-12-07");
    expect(update).toHaveBeenLastCalledWith({ fulfilled_on: "2026-08-10", fulfilled_note: null });
  });

  it("入力が正しくなければ送らない。消されたゆめなら知らせる", async () => {
    await expect(fulfillDream("d1", { on: "2027-01-01", note: "" }, "2026-12-07")).rejects.toThrow("今日まで");
    expect(mocks.from).not.toHaveBeenCalled();
    mocks.from.mockReturnValue({ update: () => ({ eq: () => ({ select: vi.fn().mockResolvedValue({ data: [], error: null }) }) }) });
    await expect(fulfillDream("d1", { on: "2026-12-01", note: "" }, "2026-12-07")).rejects.toThrow("見つかりませんでした");
  });
});

describe("unfulfillDream", () => {
  it("感想の写真を先に消してから、叶った日と感想を消す", async () => {
    const order: string[] = [];
    media.removeFulfilledPhotos.mockReset().mockImplementation(async () => {
      order.push("photos");
    });
    const select = vi.fn(async () => {
      order.push("item");
      return { data: [{ id: "d1" }], error: null };
    });
    const update = vi.fn(() => ({ eq: () => ({ select }) }));
    mocks.from.mockReturnValue({ update });
    await unfulfillDream("d1");
    expect(media.removeFulfilledPhotos).toHaveBeenCalledWith("d1");
    expect(update).toHaveBeenCalledWith({ fulfilled_on: null, fulfilled_note: null });
    expect(order).toEqual(["photos", "item"]);
  });

  it("写真を消せなければ、叶ったままにする", async () => {
    media.removeFulfilledPhotos.mockReset().mockRejectedValue(new Error("通信できません"));
    const update = vi.fn();
    mocks.from.mockReturnValue({ update });
    await expect(unfulfillDream("d1")).rejects.toThrow("通信できません");
    expect(update).not.toHaveBeenCalled();
  });
});
