import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OtpCooldown } from "../otpCooldown";

const { useAuthMock, signInWithOtp, replace } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  signInWithOtp: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("../auth", () => ({ useAuth: useAuthMock }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("../supabase/client", () => ({ getSupabaseClient: () => ({ auth: { signInWithOtp } }) }));
const reportHandledError = vi.hoisted(() => vi.fn());
vi.mock("../clientErrors", () => ({ reportHandledError }));

import { LoginView } from "./LoginView";

function cooldownStub(remaining = 0) {
  const rememberSentAt = vi.fn<OtpCooldown["rememberSentAt"]>();
  const cooldown: OtpCooldown = { getRemainingCooldown: () => remaining, rememberSentAt };
  return Object.assign(cooldown, { rememberSentAt });
}

beforeEach(() => {
  useAuthMock.mockReturnValue({ session: null, loading: false });
  signInWithOtp.mockResolvedValue({ error: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function submit(email = "a@example.com") {
  fireEvent.change(screen.getByLabelText("メールアドレス"), { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: /ログインリンクを送る/ }));
}

describe("LoginView", () => {
  it("メールを送ったら、送信時刻を記録し、案内を出す", async () => {
    const cooldown = cooldownStub();
    render(<LoginView cooldown={cooldown} />);

    submit();

    await screen.findByText(/にログインリンクを送信しました/);
    expect(signInWithOtp).toHaveBeenCalledWith(expect.objectContaining({ email: "a@example.com" }));
    expect(cooldown.rememberSentAt).toHaveBeenCalledTimes(1);
  });

  it("クールダウン中は送信できない", () => {
    render(<LoginView cooldown={cooldownStub(20)} />);

    expect((screen.getByRole("button", { name: /20秒後に再送信できます/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("送信に失敗したら、日本語のエラーを出し(英語の原文は出さない)、送信時刻は記録しない(#523)", async () => {
    const limited = Object.assign(new Error("email rate limit exceeded"), { status: 429 });
    signInWithOtp.mockResolvedValue({ error: limited });
    const cooldown = cooldownStub();
    render(<LoginView cooldown={cooldown} />);

    submit();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("ログインリンクの送信に失敗しました。しばらく時間をおいてから、もう一度お試しください。");
    expect(alert.textContent).not.toContain("rate limit");
    expect(reportHandledError).toHaveBeenCalledWith("auth/login-otp", limited);
    expect(cooldown.rememberSentAt).not.toHaveBeenCalled();
  });

  it("ログイン済みならホームへ移る", async () => {
    useAuthMock.mockReturnValue({ session: { user: { id: "u" } }, loading: false });
    render(<LoginView cooldown={cooldownStub()} />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  });

  it("メール欄に見えるラベルと autoComplete=email がある(#530)", () => {
    render(<LoginView cooldown={cooldownStub()} />);
    const input = screen.getByLabelText("メールアドレス") as HTMLInputElement;
    expect(input.getAttribute("autocomplete")).toBe("email");
    expect(input.getAttribute("inputmode")).toBe("email");
    expect(input.getAttribute("aria-label")).toBeNull();
    expect(screen.getByText("メールアドレス", { selector: "label" })).toBeTruthy();
  });

  it("エラーは role=alert で読み上げられる(#530)", async () => {
    signInWithOtp.mockResolvedValue({ error: new Error("rate limit") });
    render(<LoginView cooldown={cooldownStub()} />);
    submit();
    const alert = await screen.findByRole("alert");
    expect(alert.className).toContain("text-[var(--danger)]");
  });

  it("ログインが必須のアプリは、理由を送信ボタンより上に出す(#530)", () => {
    render(<LoginView cooldown={cooldownStub()} note="ログインして使います。" notePlacement="top" />);
    const note = screen.getByText("ログインして使います。");
    const button = screen.getByRole("button", { name: /ログインリンクを送る/ });
    expect(note.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("既定(ログインしなくても使えるアプリ)は、補足を最後に出す", () => {
    render(<LoginView cooldown={cooldownStub()} />);
    const note = screen.getByText(/ログインしなくてもこの端末での記録/);
    const button = screen.getByRole("button", { name: /ログインリンクを送る/ });
    expect(button.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("送ったあとに、届かないときに確かめることと送り直しの案内を出す(#530)", async () => {
    render(<LoginView cooldown={cooldownStub()} />);
    submit();
    const hint = await screen.findByTestId("login-not-arrived");
    expect(hint.textContent).toContain("迷惑メールのフォルダ");
    expect(hint.textContent).toContain("打ち間違い");
    expect(hint.textContent).toMatch(/30秒後に送り直せます/);
  });
});
