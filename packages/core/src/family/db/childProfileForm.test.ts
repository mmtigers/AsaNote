import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn(), saveCore: vi.fn() }));
vi.mock("./children", () => ({ MAX_NICKNAME_LENGTH: 30 }));
vi.mock("./childProfile", () => ({ saveChildProfile: mocks.saveCore }));
vi.mock("../../platform/supabase/client", () => ({ getSupabaseClient: () => ({ from: mocks.from }) }));

import { saveChildProfileForm, validateChildProfile } from "./childProfileForm";

const TODAY = "2026-12-04";
const profile = { id: "c1", avatar_path: null };
const base = { name: "はな", nickname: "", photo: undefined, birthDate: "" };

beforeEach(() => {
  mocks.from.mockReset();
  mocks.saveCore.mockReset();
  mocks.saveCore.mockResolvedValue({});
});

describe("validateChildProfile", () => {
  const ok = { ...base, birthDate: "2021-08-20" };

  it("正しい入力なら null(誕生日は空・今日でもよい)", () => {
    expect(validateChildProfile(ok, TODAY)).toBeNull();
    expect(validateChildProfile({ ...ok, birthDate: "" }, TODAY)).toBeNull();
    expect(validateChildProfile({ ...ok, birthDate: TODAY }, TODAY)).toBeNull();
  });

  it("名前が空・長すぎる、ニックネームが長すぎる、誕生日の形が違う・未来", () => {
    expect(validateChildProfile({ ...ok, name: "  " }, TODAY)).toBe("名前を入力してください");
    expect(validateChildProfile({ ...ok, name: "あ".repeat(51) }, TODAY)).toContain("50文字以内");
    expect(validateChildProfile({ ...ok, nickname: "あ".repeat(31) }, TODAY)).toContain("ニックネームは30文字以内");
    expect(validateChildProfile({ ...ok, birthDate: "2021/08/20" }, TODAY)).toBe("誕生日の形が正しくありません");
    expect(validateChildProfile({ ...ok, birthDate: "2026-12-05" }, TODAY)).toBe("誕生日に未来の日付は入れられません");
  });
});

describe("saveChildProfileForm", () => {
  it("名前・ニックネーム・写真は共通の手順で、誕生日は children へ保存する(空は null)", async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn(() => ({ eq }));
    mocks.from.mockReturnValue({ update });

    await saveChildProfileForm(profile, { name: " はな ", nickname: "はーちゃん", photo: undefined, birthDate: "" }, TODAY);

    expect(mocks.saveCore).toHaveBeenCalledWith(profile, { name: " はな ", nickname: "はーちゃん", photo: undefined });
    expect(mocks.from).toHaveBeenCalledWith("children");
    expect(update).toHaveBeenCalledWith({ birth_date: null });
    expect(eq).toHaveBeenCalledWith("id", "c1");
  });

  it("誕生日を入れたら、その日付で保存する", async () => {
    const update = vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) }));
    mocks.from.mockReturnValue({ update });
    await saveChildProfileForm(profile, { ...base, birthDate: "2021-08-20" }, TODAY);
    expect(update).toHaveBeenCalledWith({ birth_date: "2021-08-20" });
  });

  it("入力に問題があれば、保存せずにメッセージを投げる", async () => {
    await expect(saveChildProfileForm(profile, { ...base, name: "" }, TODAY)).rejects.toThrow("名前を入力してください");
    expect(mocks.saveCore).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("サーバーのエラーはそのまま投げる", async () => {
    mocks.from.mockReturnValue({ update: () => ({ eq: vi.fn().mockResolvedValue({ error: new Error("rls denied") }) }) });
    await expect(saveChildProfileForm(profile, base, TODAY)).rejects.toThrow("rls denied");
  });
});
