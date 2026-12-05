import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getChildren: vi.fn(), from: vi.fn(), saveCore: vi.fn() }));
vi.mock("@note/core/family/db/children", () => ({ getChildren: mocks.getChildren, MAX_NICKNAME_LENGTH: 30 }));
vi.mock("@note/core/family/db/childProfile", () => ({ saveChildProfile: mocks.saveCore }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => ({ from: mocks.from }) }));

import { defaultMuseumName, displayNameOf, getChildProfiles, museumNameOf, saveChildProfile, validateChildProfile } from "./childProfiles";

const TODAY = "2026-11-28";
const profile = { id: "c1", avatar_path: null };
const base = { name: "はな", nickname: "", photo: undefined, birthDate: "", museumName: "" };
const hana = { id: "c1", name: "はな", created_by: "u1", created_at: "x", birth_date: "2021-08-20" };

beforeEach(() => {
  mocks.getChildren.mockReset();
  mocks.from.mockReset();
  mocks.saveCore.mockReset();
  mocks.saveCore.mockResolvedValue({});
});

describe("displayNameOf", () => {
  it("ニックネームがあればそれ、なければ名前", () => {
    expect(displayNameOf({ name: "はな", nickname: "はーちゃん" })).toBe("はーちゃん");
    expect(displayNameOf({ name: "はな", nickname: " " })).toBe("はな");
    expect(displayNameOf({ name: "はな", nickname: null })).toBe("はな");
  });
});

describe("館の名前", () => {
  it("設定が無ければ「〇〇の美術館」", () => {
    expect(defaultMuseumName("はな")).toBe("はなの美術館");
    expect(museumNameOf({ name: "はな", museum_name: null })).toBe("はなの美術館");
    expect(museumNameOf({ name: "はな", museum_name: "  " })).toBe("はなの美術館");
    expect(museumNameOf({ name: "はな", museum_name: "HANA MUSEUM" })).toBe("HANA MUSEUM");
  });
});

describe("getChildProfiles", () => {
  it("子どもの一覧に、館の名前を付けて返す", async () => {
    mocks.getChildren.mockResolvedValue([hana, { ...hana, id: "c2", name: "そうた" }]);
    const inFn = vi.fn().mockResolvedValue({ data: [{ child_id: "c1", museum_name: "HANA MUSEUM" }], error: null });
    mocks.from.mockReturnValue({ select: () => ({ in: inFn }) });

    const result = await getChildProfiles();
    expect(result.map((c) => [c.name, c.museum_name])).toEqual([
      ["はな", "HANA MUSEUM"],
      ["そうた", null],
    ]);
    expect(inFn).toHaveBeenCalledWith("child_id", ["c1", "c2"]);
  });

  it("子どもがいなければ、設定は読まない", async () => {
    mocks.getChildren.mockResolvedValue([]);
    expect(await getChildProfiles()).toEqual([]);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});

describe("validateChildProfile", () => {
  const ok = { name: "はな", nickname: "", photo: undefined, birthDate: "2021-08-20", museumName: "" };

  it("正しい入力なら null", () => {
    expect(validateChildProfile(ok, TODAY)).toBeNull();
    expect(validateChildProfile({ ...ok, birthDate: "" }, TODAY)).toBeNull();
    expect(validateChildProfile({ ...ok, birthDate: TODAY }, TODAY)).toBeNull();
  });

  it("名前が空・長すぎる、誕生日が未来、館の名前が長すぎる", () => {
    expect(validateChildProfile({ ...ok, name: "  " }, TODAY)).toBe("名前を入力してください");
    expect(validateChildProfile({ ...ok, name: "あ".repeat(51) }, TODAY)).toContain("50文字以内");
    expect(validateChildProfile({ ...ok, birthDate: "2026-11-29" }, TODAY)).toBe("誕生日に未来の日付は入れられません");
    expect(validateChildProfile({ ...ok, museumName: "あ".repeat(31) }, TODAY)).toContain("30文字以内");
    expect(validateChildProfile({ ...ok, nickname: "あ".repeat(31) }, TODAY)).toContain("ニックネームは30文字以内");
  });
});

describe("saveChildProfile", () => {
  it("名前・誕生日は children へ、館の名前は sakuhin_child_settings へ保存する(空は null)", async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn(() => ({ eq }));
    // 館の名前: まず update(行が無ければ 0 行)→ insert。upsert は child_id の更新権限が無く permission denied になる。
    const settingsEq = vi.fn(() => ({ select: vi.fn().mockResolvedValue({ data: [], error: null }) }));
    const settingsUpdate = vi.fn(() => ({ eq: settingsEq }));
    const insert = vi.fn().mockResolvedValue({ error: null });
    mocks.from.mockImplementation((table: string) => (table === "children" ? { update } : { update: settingsUpdate, insert }));

    await saveChildProfile(profile, { name: " はな ", nickname: "はーちゃん", photo: undefined, birthDate: "", museumName: " " }, TODAY);

    expect(mocks.saveCore).toHaveBeenCalledWith(profile, { name: " はな ", nickname: "はーちゃん", photo: undefined });
    expect(update).toHaveBeenCalledWith({ birth_date: null });
    expect(eq).toHaveBeenCalledWith("id", "c1");
    expect(settingsUpdate).toHaveBeenCalledWith({ museum_name: null });
    expect(settingsEq).toHaveBeenCalledWith("child_id", "c1");
    expect(insert).toHaveBeenCalledWith({ child_id: "c1", museum_name: null });
  });

  it("館の名前の行が既にあれば、更新だけで追加はしない", async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    const settingsEq = vi.fn(() => ({ select: vi.fn().mockResolvedValue({ data: [{ child_id: "c1" }], error: null }) }));
    const insert = vi.fn();
    mocks.from.mockImplementation((table: string) =>
      table === "children" ? { update: () => ({ eq }) } : { update: () => ({ eq: settingsEq }), insert },
    );

    await saveChildProfile(profile, { ...base, museumName: "HANA MUSEUM" }, TODAY);

    expect(insert).not.toHaveBeenCalled();
  });

  it("入力に問題があれば、保存せずにメッセージを投げる", async () => {
    await expect(saveChildProfile(profile, { ...base, name: "" }, TODAY)).rejects.toThrow("名前を入力してください");
    expect(mocks.saveCore).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("サーバーのエラーはそのまま投げる", async () => {
    const eq = vi.fn().mockResolvedValue({ error: new Error("rls denied") });
    mocks.from.mockReturnValue({ update: () => ({ eq }) });
    await expect(saveChildProfile(profile, base, TODAY)).rejects.toThrow("rls denied");
  });
});
