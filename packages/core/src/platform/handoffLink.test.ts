import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), refreshSession: vi.fn(), getSupabaseClient: vi.fn() }));
vi.mock("./supabase/client", () => ({ getSupabaseClient: mocks.getSupabaseClient }));

import { withSessionHandoff } from "./handoffLink";

const CODE = "c".repeat(43);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSupabaseClient.mockReturnValue({ functions: { invoke: mocks.invoke }, auth: { refreshSession: mocks.refreshSession } });
});

describe("withSessionHandoff(#489)", () => {
  it("ログイン中なら、1回だけ使えるコードを付ける(token そのものは付けない)", async () => {
    mocks.invoke.mockResolvedValue({ data: { code: CODE }, error: null });
    const url = await withSessionHandoff("https://yoru.example/#x", "yoru", true);
    expect(url).toBe(`https://yoru.example/#handoff-code=${CODE}`);
    expect(mocks.invoke).toHaveBeenCalledWith("session-handoff", { body: { action: "create" } });
    // 同じセッションを分け合わないので、渡す前に token を更新することもしない。
    expect(mocks.refreshSession).not.toHaveBeenCalled();
  });

  it("未ログイン・おやノートは、元の URL のまま(コードを作らない)", async () => {
    expect(await withSessionHandoff("https://a.example/", "yoru", false)).toBe("https://a.example/");
    expect(await withSessionHandoff("https://oya.example/", "oya", true)).toBe("https://oya.example/");
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("コードを作れなければ、元の URL のまま(開いた先でログインする)", async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: new Error("500") });
    expect(await withSessionHandoff("https://yoru.example/", "yoru", true)).toBe("https://yoru.example/");
  });

  it("Supabase に繋がっていなくても、元の URL で開く", async () => {
    mocks.getSupabaseClient.mockImplementation(() => {
      throw new Error("not configured");
    });
    expect(await withSessionHandoff("https://yoru.example/", "yoru", true)).toBe("https://yoru.example/");
  });
});
