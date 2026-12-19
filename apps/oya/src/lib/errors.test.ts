import { afterEach, describe, expect, it, vi } from "vitest";
import { describeServerError, NETWORK_ERROR_MESSAGE } from "./errors";

afterEach(() => vi.unstubAllGlobals());

describe("describeServerError", () => {
  it("DB の関数が返す決まった語を、日本語の案内にする", () => {
    expect(describeServerError({ message: "invite_invalid" }, "失敗")).toMatch(/招待コードが正しくないか/);
    expect(describeServerError({ message: "last_admin" }, "失敗")).toMatch(/家族管理者が誰もいなくなる/);
    expect(describeServerError({ message: "not_admin" }, "失敗")).toMatch(/家族管理者だけ/);
  });

  it("招待コードを何度も間違えたときのロック(invite_locked)は、待つよう案内する(#291)", () => {
    expect(describeServerError({ message: "invite_locked" }, "失敗")).toMatch(/しばらく待ってから/);
  });

  it("記録のエラー(未来の日付・親以外)を案内にする", () => {
    expect(describeServerError({ message: "future_date" }, "失敗")).toMatch(/未来の日付/);
    expect(describeServerError({ message: "not_a_parent" }, "失敗")).toMatch(/親\(記録する人\)だけ/);
  });

  it("呼び名の長さの制約(check 制約名を含むメッセージ)を案内にする", () => {
    expect(
      describeServerError({ message: 'new row for relation "oya_invites" violates check constraint "oya_invites_display_name_check"' }, "失敗")
    ).toMatch(/1〜20文字/);
  });

  it("Supabase Auth のコードの誤り・期限切れ(code: otp_expired)を案内にする", () => {
    expect(describeServerError({ code: "otp_expired", message: "Token has expired or is invalid" }, "失敗")).toMatch(/コードが正しくないか/);
    expect(describeServerError(new Error("Token has expired or is invalid"), "失敗")).toMatch(/コードが正しくないか/);
  });

  it("通信エラーは、電波の良いところでもう一度、と案内する(#572)", () => {
    expect(describeServerError(new TypeError("Failed to fetch"), "失敗")).toBe(NETWORK_ERROR_MESSAGE);
    expect(NETWORK_ERROR_MESSAGE).toMatch(/電波の良いところで、もう一度/);
  });

  it("通信エラーで画面ごとの文(options.network)を渡すと、その文にする(#572)", () => {
    const network = "通信できず、保存できませんでした。入力はこの端末に残っています。";
    expect(describeServerError(new TypeError("Failed to fetch"), "失敗", { network })).toBe(network);
    expect(describeServerError(new TypeError("Load failed"), "失敗", { network })).toBe(network);
  });

  it("端末がオフラインなら、エラーの文に関係なく通信エラーの文にする(#572)", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(describeServerError({ message: "something" }, "失敗", { network: "通信できず" })).toBe("通信できず");
  });

  it("通信以外の既知の失敗は、options.network を渡していても、これまでどおりの文にする(#572)", () => {
    expect(describeServerError({ message: "future_date" }, "失敗", { network: "通信できず" })).toMatch(/未来の日付/);
  });

  it("知らないエラーは、渡した文言にする(内部の詳細は出さない)", () => {
    expect(describeServerError({ message: "something internal" }, "保存できませんでした")).toBe("保存できませんでした");
  });
});
