import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => ({ from: mocks.from }) }));

import { birthYearOptions, getMyUserSettings, saveMyUserSettings, validateUserSettings } from "./userSettings";

beforeEach(() => {
  mocks.from.mockReset();
});

describe("birthYearOptions", () => {
  it("今年から1930年まで、新しい順", () => {
    const years = birthYearOptions(2026);
    expect(years[0]).toBe(2026);
    expect(years.at(-1)).toBe(1930);
    expect(years).toHaveLength(97);
  });
});

describe("validateUserSettings", () => {
  it("どちらも空でよい", () => {
    expect(validateUserSettings({ displayName: null, birthYear: null }, 2026)).toBeNull();
    expect(validateUserSettings({ displayName: "ママ", birthYear: 1990 }, 2026)).toBeNull();
  });

  it("呼び名は20文字まで、生まれ年は1930年〜今年", () => {
    expect(validateUserSettings({ displayName: "あ".repeat(21), birthYear: null }, 2026)).toContain("20文字以内");
    expect(validateUserSettings({ displayName: null, birthYear: 1929 }, 2026)).toBe("生まれ年が正しくありません");
    expect(validateUserSettings({ displayName: null, birthYear: 2027 }, 2026)).toBe("生まれ年が正しくありません");
  });
});

describe("getMyUserSettings", () => {
  it("保存してあれば、その値を返す", async () => {
    const eq = vi.fn(() => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { display_name: "ママ", birth_year: 1990 }, error: null }) }));
    mocks.from.mockReturnValue({ select: () => ({ eq }) });
    expect(await getMyUserSettings("u1")).toEqual({ displayName: "ママ", birthYear: 1990 });
    expect(mocks.from).toHaveBeenCalledWith("yume_user_settings");
    expect(eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("まだ保存していなければ、どちらも null", async () => {
    mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }) }) });
    expect(await getMyUserSettings("u1")).toEqual({ displayName: null, birthYear: null });
  });

  it("サーバーのエラーはそのまま投げる", async () => {
    mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: new Error("boom") }) }) }) });
    await expect(getMyUserSettings("u1")).rejects.toThrow("boom");
  });
});

describe("saveMyUserSettings", () => {
  function table(updatedRows: unknown[]) {
    const select = vi.fn().mockResolvedValue({ data: updatedRows, error: null });
    const eq = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq }));
    const insert = vi.fn().mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ update, insert });
    return { update, eq, insert };
  }

  it("行が無ければ、更新(0行)の後に追加する(呼び名は前後の空白を除き、空なら null)", async () => {
    const t = table([]);
    await saveMyUserSettings("u1", { displayName: "  ", birthYear: 1990 }, 2026);
    expect(t.update).toHaveBeenCalledWith({ display_name: null, birth_year: 1990 });
    expect(t.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(t.insert).toHaveBeenCalledWith({ user_id: "u1", display_name: null, birth_year: 1990 });
  });

  it("行があれば、更新だけで追加はしない", async () => {
    const t = table([{ user_id: "u1" }]);
    await saveMyUserSettings("u1", { displayName: " ママ ", birthYear: null }, 2026);
    expect(t.update).toHaveBeenCalledWith({ display_name: "ママ", birth_year: null });
    expect(t.insert).not.toHaveBeenCalled();
  });

  it("入力に問題があれば、保存しない", async () => {
    await expect(saveMyUserSettings("u1", { displayName: null, birthYear: 1800 }, 2026)).rejects.toThrow("生まれ年が正しくありません");
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
