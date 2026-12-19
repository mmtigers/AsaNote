import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { reportMock } = vi.hoisted(() => ({ reportMock: vi.fn() }));
vi.mock("./clientErrors", () => ({ reportHandledError: reportMock }));
// 既定の引数(getSupabaseClient)は環境変数が要るので、テストでは使わない(必ず client を渡す)。
vi.mock("./supabase/client", () => ({
  getSupabaseClient: () => {
    throw new Error("テストでは client を渡す");
  },
}));

const { signOutThisDevice } = await import("./signOut");

const STORAGE_KEY = "test-auth-token";

// 端末に保存されたログイン(セッション)。期限内なので、読むだけなら通信しない。
function storedSession() {
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: "header.payload.signature",
    refresh_token: "refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    user: { id: "user-1", aud: "authenticated", role: "authenticated", email: "a@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
  };
}

// 本物の auth-js(GoTrueClient)を、メモリの保存先と、差し替えた fetch で動かす。ライブラリの挙動ごと固定するため。
function makeClient(fetchImpl: typeof fetch) {
  const store = new Map<string, string>([[STORAGE_KEY, JSON.stringify(storedSession())]]);
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
  const client = createClient("https://example.supabase.co", "anon-key", {
    auth: { storage, storageKey: STORAGE_KEY, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchImpl },
  });
  return { client, store };
}

const offline: typeof fetch = () => Promise.reject(new TypeError("Failed to fetch"));
const revoked: typeof fetch = () => Promise.resolve(new Response(null, { status: 204 }));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  reportMock.mockClear();
  vi.restoreAllMocks();
});

describe("signOutThisDevice", () => {
  it("通信できるときは、この端末のセッションを消し、サーバーでも local の範囲で取り消す", async () => {
    const fetchMock = vi.fn(revoked);
    const { client, store } = makeClient(fetchMock);

    await expect(signOutThisDevice(client)).resolves.toEqual({ ok: true, serverError: null });

    expect(store.has(STORAGE_KEY)).toBe(false);
    const [url] = fetchMock.mock.calls[0]!;
    // global(既定)だと、同じ人のほかの端末・ほかのノートのログインもすべて切れる(#486)。
    expect(String(url)).toContain("/auth/v1/logout?scope=local");
    expect(reportMock).not.toHaveBeenCalled();
  });

  it("通信できなくても、この端末のセッションは消える(サーバーの取り消しの失敗は serverError で返す。#486)", async () => {
    const { client, store } = makeClient(offline);

    const result = await signOutThisDevice(client);

    expect(result.ok).toBe(true);
    expect(result.ok && result.serverError).toBeTruthy();
    expect(store.has(STORAGE_KEY)).toBe(false);
    await expect(client.auth.getSession()).resolves.toMatchObject({ data: { session: null } });
    expect(reportMock).toHaveBeenCalledWith("auth/sign-out", expect.anything(), { deviceSignedOut: true });
  });

  it("(比べるため)既定の global の signOut は、通信できないと端末のセッションを残したまま error を返す", async () => {
    // 直す前の各ノートはこれを呼び、error を見ずに端末のデータを消していた(ログインしたまま、データだけが消える)。
    const { client, store } = makeClient(offline);

    const { error } = await client.auth.signOut();

    expect(error).toBeTruthy();
    expect(store.has(STORAGE_KEY)).toBe(true);
  });

  it("端末のセッションが残っているときは、失敗として返す(画面に出し、端末のデータは消さない)", async () => {
    const failure = new Error("storage is broken");
    const client = {
      auth: {
        signOut: vi.fn().mockResolvedValue({ error: failure }),
        getSession: vi.fn().mockResolvedValue({ data: { session: storedSession() }, error: null }),
      },
    } as unknown as SupabaseClient;

    await expect(signOutThisDevice(client)).resolves.toEqual({ ok: false, error: failure });
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(reportMock).toHaveBeenCalledWith("auth/sign-out", failure, { deviceSignedOut: false });
  });

  it("signOut が例外を投げ、端末のセッションを確かめられないときも、失敗として返す", async () => {
    const failure = new Error("boom");
    const client = {
      auth: {
        signOut: vi.fn().mockRejectedValue(failure),
        getSession: vi.fn().mockRejectedValue(new Error("unreadable")),
      },
    } as unknown as SupabaseClient;

    await expect(signOutThisDevice(client)).resolves.toEqual({ ok: false, error: failure });
  });
});
