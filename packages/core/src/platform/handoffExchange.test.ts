import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createHandoffCode, exchangeHandoffCode } from "./handoffExchange";

function client(invoke: ReturnType<typeof vi.fn>, verifyOtp = vi.fn()) {
  return { functions: { invoke }, auth: { verifyOtp } } as unknown as SupabaseClient;
}

describe("createHandoffCode", () => {
  it("Edge Function が返したコードを返す", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { code: "abc", expiresAt: "x" }, error: null });
    expect(await createHandoffCode(client(invoke))).toBe("abc");
    expect(invoke).toHaveBeenCalledWith("session-handoff", { body: { action: "create" } });
  });

  it("失敗・形が違う・例外のときは null", async () => {
    expect(await createHandoffCode(client(vi.fn().mockResolvedValue({ data: null, error: new Error("401") })))).toBeNull();
    expect(await createHandoffCode(client(vi.fn().mockResolvedValue({ data: { code: 1 }, error: null })))).toBeNull();
    expect(await createHandoffCode(client(vi.fn().mockRejectedValue(new Error("network"))))).toBeNull();
  });
});

describe("exchangeHandoffCode", () => {
  it("交換した token_hash で verifyOtp し、新しいセッションを返す", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { tokenHash: "th", type: "email" }, error: null });
    const verifyOtp = vi.fn().mockResolvedValue({ data: { session: { access_token: "new" } }, error: null });
    expect(await exchangeHandoffCode(client(invoke, verifyOtp), "code")).toEqual({ access_token: "new" });
    expect(invoke).toHaveBeenCalledWith("session-handoff", { body: { action: "exchange", code: "code" } });
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "th", type: "email" });
  });

  it("知らない type は verifyOtp に渡さない", async () => {
    const verifyOtp = vi.fn();
    const invoke = vi.fn().mockResolvedValue({ data: { tokenHash: "th", type: "recovery" }, error: null });
    expect(await exchangeHandoffCode(client(invoke, verifyOtp), "code")).toBeNull();
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("交換・verifyOtp の失敗、例外のときは null", async () => {
    expect(await exchangeHandoffCode(client(vi.fn().mockResolvedValue({ data: null, error: new Error("410") })), "c")).toBeNull();
    const invoke = vi.fn().mockResolvedValue({ data: { tokenHash: "th", type: "magiclink" }, error: null });
    const verifyOtp = vi.fn().mockResolvedValue({ data: { session: null }, error: new Error("expired") });
    expect(await exchangeHandoffCode(client(invoke, verifyOtp), "c")).toBeNull();
    expect(await exchangeHandoffCode(client(vi.fn().mockRejectedValue(new Error("network"))), "c")).toBeNull();
  });
});
