import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMyDisplayName, listSharedDisplayNames, saveMyDisplayName, validateDisplayName } from "./profiles";

const authGetUser = vi.fn();
const fromMock = vi.fn();

vi.mock("../../platform/supabase/client", () => ({
  getSupabaseClient: () => ({ auth: { getUser: authGetUser }, from: fromMock }),
}));

function makeQueryBuilder(result: { data?: unknown; error?: unknown }) {
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    update: vi.fn(() => builder),
    insert: vi.fn(() => builder),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (onFulfilled?: (value: typeof result) => unknown, onRejected?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(onFulfilled, onRejected),
  };
  return builder;
}

beforeEach(() => {
  authGetUser.mockReset();
  fromMock.mockReset();
  authGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
});

describe("validateDisplayName", () => {
  it("20文字までは通し、21文字は止める。空(消す)は通す", () => {
    expect(validateDisplayName("ママ")).toBeNull();
    expect(validateDisplayName("")).toBeNull();
    expect(validateDisplayName("あ".repeat(20))).toBeNull();
    expect(validateDisplayName("あ".repeat(21))).toMatch("20文字以内");
  });
});

describe("getMyDisplayName", () => {
  it("自分の行の呼び名を返し、行が無ければ null", async () => {
    const builder = makeQueryBuilder({ data: { display_name: "ママ" }, error: null });
    fromMock.mockReturnValue(builder);
    expect(await getMyDisplayName()).toBe("ママ");
    expect(fromMock).toHaveBeenCalledWith("user_profiles");
    expect(builder.eq).toHaveBeenCalledWith("user_id", "user-1");

    fromMock.mockReturnValue(makeQueryBuilder({ data: null, error: null }));
    expect(await getMyDisplayName()).toBeNull();
  });

  it("ログインしていなければ失敗する", async () => {
    authGetUser.mockResolvedValue({ data: { user: null } });
    await expect(getMyDisplayName()).rejects.toThrow("ログインが必要です");
  });
});

describe("saveMyDisplayName", () => {
  it("行があれば更新だけする(前後の空白は外す)", async () => {
    const update = makeQueryBuilder({ data: [{ user_id: "user-1" }], error: null });
    fromMock.mockReturnValue(update);
    expect(await saveMyDisplayName("  パパ ")).toBe("パパ");
    expect(update.update).toHaveBeenCalledWith({ display_name: "パパ" });
    expect(update.insert).not.toHaveBeenCalled();
  });

  it("行が無ければ追加する", async () => {
    const update = makeQueryBuilder({ data: [], error: null });
    const insert = makeQueryBuilder({ data: null, error: null });
    fromMock.mockReturnValueOnce(update).mockReturnValueOnce(insert);
    await saveMyDisplayName("ママ");
    expect(insert.insert).toHaveBeenCalledWith({ user_id: "user-1", display_name: "ママ" });
  });

  it("空にすると、呼び名を消す(null で保存する)", async () => {
    const update = makeQueryBuilder({ data: [{ user_id: "user-1" }], error: null });
    fromMock.mockReturnValue(update);
    expect(await saveMyDisplayName("   ")).toBeNull();
    expect(update.update).toHaveBeenCalledWith({ display_name: null });
  });

  it("21文字以上は保存しない", async () => {
    await expect(saveMyDisplayName("あ".repeat(21))).rejects.toThrow("20文字以内");
    expect(fromMock).not.toHaveBeenCalled();
  });
});

describe("listSharedDisplayNames", () => {
  it("呼び名のある人だけを user_id → 呼び名 にする", async () => {
    fromMock.mockReturnValue(
      makeQueryBuilder({
        data: [
          { user_id: "a", display_name: "ママ" },
          { user_id: "b", display_name: null },
          { user_id: "c", display_name: " " },
        ],
        error: null,
      }),
    );
    expect(await listSharedDisplayNames()).toEqual(new Map([["a", "ママ"]]));
  });

  it("読めなかったら失敗を返す", async () => {
    fromMock.mockReturnValue(makeQueryBuilder({ data: null, error: new Error("boom") }));
    await expect(listSharedDisplayNames()).rejects.toThrow("boom");
  });
});
