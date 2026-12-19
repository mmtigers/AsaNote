import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { signOutMock } = vi.hoisted(() => ({ signOutMock: vi.fn() }));
vi.mock("../signOut", () => ({ signOutThisDevice: signOutMock }));

const { SignOutSection } = await import("./SignOutSection");

const replace = vi.fn();

beforeEach(() => {
  vi.stubGlobal("location", { ...window.location, replace });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function renderSection() {
  const clearThisDevice = vi.fn().mockResolvedValue(undefined);
  render(<SignOutSection description="ゆめはサーバーに残ります。" clearThisDevice={clearThisDevice} />);
  fireEvent.click(screen.getByRole("button", { name: "ログアウトする" }));
  return { clearThisDevice };
}

describe("SignOutSection", () => {
  it("アプリから渡した説明を出す", () => {
    render(<SignOutSection description="ゆめはサーバーに残ります。" clearThisDevice={vi.fn()} />);
    expect(screen.getByText("ゆめはサーバーに残ります。")).toBeTruthy();
  });

  it("ログアウトできたら、この端末のデータを消して最初の画面へ戻る", async () => {
    signOutMock.mockResolvedValue({ ok: true, serverError: null });
    const { clearThisDevice } = renderSection();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(clearThisDevice).toHaveBeenCalledTimes(1);
  });

  it("通信できずサーバーの取り消しだけ失敗しても、端末のセッションが消えていれば同じように進める(#486)", async () => {
    signOutMock.mockResolvedValue({ ok: true, serverError: new TypeError("Failed to fetch") });
    const { clearThisDevice } = renderSection();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(clearThisDevice).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("端末のセッションが残っている(ログインしたまま)ときは、端末のデータを消さずに失敗を出す(#486)", async () => {
    signOutMock.mockResolvedValue({ ok: false, error: new Error("storage is broken") });
    const { clearThisDevice } = renderSection();
    expect((await screen.findByRole("alert")).textContent).toContain("ログアウトできませんでした");
    expect(clearThisDevice).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    // もう一度押せる
    expect((screen.getByRole("button", { name: "ログアウトする" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
