import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => ({ from: mocks.from }) }));

import { getMyUserSettings, listDisplayNames, saveMyUserSettings, validateUserSettings } from "./userSettings";

beforeEach(() => {
  mocks.from.mockReset();
});

describe("validateUserSettings", () => {
  it("空でよく、20文字まで", () => {
    expect(validateUserSettings({ displayName: null })).toBeNull();
    expect(validateUserSettings({ displayName: "あ".repeat(21) })).toContain("20文字以内");
  });
});

describe("getMyUserSettings", () => {
  it("保存してあれば、その値を返す", async () => {
    const eq = vi.fn(() => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { display_name: "ママ" }, error: null }) }));
    mocks.from.mockReturnValue({ select: () => ({ eq }) });
    expect(await getMyUserSettings("u1")).toEqual({ displayName: "ママ" });
    expect(mocks.from).toHaveBeenCalledWith("eiga_user_settings");
  });

  it("まだ無ければ null", async () => {
    mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }) }) });
    expect(await getMyUserSettings("u1")).toEqual({ displayName: null });
  });
});

describe("saveMyUserSettings", () => {
  it("行があれば更新だけ、無ければ追加する", async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    const select = vi.fn().mockResolvedValue({ data: [], error: null });
    mocks.from.mockReturnValue({ update: () => ({ eq: () => ({ select }) }), insert });
    await saveMyUserSettings("u1", { displayName: " パパ " });
    expect(insert).toHaveBeenCalledWith({ user_id: "u1", display_name: "パパ" });

    insert.mockClear();
    select.mockResolvedValue({ data: [{ user_id: "u1" }], error: null });
    await saveMyUserSettings("u1", { displayName: "" });
    expect(insert).not.toHaveBeenCalled();
  });
});

describe("listDisplayNames(#545)", () => {
  it("呼び名を保存した人だけを、user_id → 呼び名で返す", async () => {
    const select = vi.fn().mockResolvedValue({ data: [{ user_id: "u1", display_name: "ママ" }, { user_id: "u2", display_name: null }], error: null });
    mocks.from.mockReturnValue({ select });
    const names = await listDisplayNames();
    expect(mocks.from).toHaveBeenCalledWith("eiga_user_settings");
    expect(select).toHaveBeenCalledWith("user_id, display_name");
    expect([...names]).toEqual([["u1", "ママ"]]);
  });
});
