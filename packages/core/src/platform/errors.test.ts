import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_EXPIRED_MESSAGE_JA, classifyError, describeErrorForUser, NETWORK_ERROR_MESSAGE_JA, userFacingDetail, userMessageOf } from "./errors";

afterEach(() => vi.restoreAllMocks());

describe("describeErrorForUser(#523)", () => {
  it("例外の英語の原文・例外名を画面の文に含めない", () => {
    const message = describeErrorForUser(new TypeError("Cannot read properties of undefined (reading 'id')"), "保存に失敗しました");
    expect(message).toBe("保存に失敗しました。時間をおいて、もう一度お試しください。");
    expect(message).not.toMatch(/[A-Za-z]/);
  });

  it("Supabase の英語の文(PostgREST の形)も含めない", () => {
    const pg = { message: 'duplicate key value violates unique constraint "x_pkey"', code: "23505", details: null, hint: null };
    expect(describeErrorForUser(pg, "保存に失敗しました")).not.toContain("duplicate");
  });

  it("通信エラーは、これまでどおりの文", () => {
    expect(describeErrorForUser(new TypeError("Failed to fetch"), "保存に失敗しました")).toBe(NETWORK_ERROR_MESSAGE_JA);
  });

  it("ログインの期限切れは、もう一度ログインする案内", () => {
    expect(describeErrorForUser({ message: "JWT expired", code: "PGRST301" }, "保存に失敗しました")).toBe(AUTH_EXPIRED_MESSAGE_JA);
    expect(describeErrorForUser({ name: "AuthSessionMissingError", message: "Auth session missing!", status: 400 }, "x")).toBe(AUTH_EXPIRED_MESSAGE_JA);
  });

  it("権限がないと断られたら、家族のグループを確かめる案内", () => {
    const rls = { message: 'new row violates row-level security policy for table "records"', code: "42501" };
    expect(describeErrorForUser(rls, "保存に失敗しました")).toBe("保存に失敗しました。変更する権限がありませんでした。家族のグループから外れていないか確かめてください。");
  });

  it("送信の回数の上限は、時間をおく案内", () => {
    const limited = { name: "AuthApiError", status: 429, code: "over_email_send_rate_limit", message: "email rate limit exceeded" };
    expect(describeErrorForUser(limited, "ログインリンクの送信に失敗しました")).toBe("ログインリンクの送信に失敗しました。しばらく時間をおいてから、もう一度お試しください。");
  });

  it("アプリが利用者向けに書いた日本語の文は、そのまま添える", () => {
    expect(describeErrorForUser(new Error("呼び名は20文字以内で入力してください"), "自分の情報の保存に失敗しました")).toBe(
      "自分の情報の保存に失敗しました(呼び名は20文字以内で入力してください)"
    );
  });

  it("原文が無いときも、次の行動を添える", () => {
    expect(describeErrorForUser("x", "読み込みに失敗しました。")).toBe("読み込みに失敗しました。時間をおいて、もう一度お試しください。");
  });
});

describe("classifyError / userFacingDetail", () => {
  it("オフラインなら通信エラー", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    expect(classifyError(new Error("whatever"))).toBe("network");
  });

  it("403 は権限、429 は回数の上限、それ以外は不明", () => {
    expect(classifyError({ statusCode: "403", message: "Forbidden" })).toBe("forbidden");
    expect(classifyError({ status: 429, message: "Too Many Requests" })).toBe("rate-limited");
    expect(classifyError(new Error("boom"))).toBe("unknown");
  });

  it("日本語を含む文だけを、利用者向けの文とみなす", () => {
    expect(userFacingDetail(new Error("写真が大きすぎて読み込めません"))).toBe("写真が大きすぎて読み込めません");
    expect(userFacingDetail(new Error("NEXT_PUBLIC_VAPID_PUBLIC_KEY is not set"))).toBeNull();
    expect(userFacingDetail(null)).toBeNull();
  });
});

describe("userMessageOf", () => {
  it("利用者向けに書いた日本語の文は、そのまま出す", () => {
    expect(userMessageOf(new Error("今週はもう作り直せません"), "下書きを作れませんでした")).toBe("今週はもう作り直せません");
  });

  it("英語の原文は出さず、次の行動を添えた文にする", () => {
    expect(userMessageOf(new Error("Edge Function returned a non-2xx status code"), "下書きを作れませんでした")).toBe(
      "下書きを作れませんでした。時間をおいて、もう一度お試しください。"
    );
  });
});
