import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InviteCodeActions, inviteShareText } from "./InviteCodeActions";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stubNavigator(extra: Record<string, unknown>) {
  vi.stubGlobal("navigator", { ...window.navigator, onLine: true, ...extra });
}

describe("InviteCodeActions(#574)", () => {
  it("「コピー」でコードをクリップボードに入れ、そのことを知らせる", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubNavigator({ clipboard: { writeText } });
    render(<InviteCodeActions code="ABCD2345" expiry="10/18 14:05" />);
    fireEvent.click(screen.getByRole("button", { name: /コピー/ }));
    expect((await screen.findByRole("status")).textContent).toMatch(/コピーしました/);
    expect(writeText).toHaveBeenCalledWith("ABCD2345");
  });

  it("コピーできないときは、書き写すよう案内する", async () => {
    stubNavigator({ clipboard: { writeText: () => Promise.reject(new Error("denied")) } });
    render(<InviteCodeActions code="ABCD2345" expiry={null} />);
    fireEvent.click(screen.getByRole("button", { name: /コピー/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/コピーできませんでした/);
  });

  it("共有に対応した端末では「共有」を出し、本文にコード・期限・手順を入れる", async () => {
    const share = vi.fn(() => Promise.resolve());
    stubNavigator({ share });
    render(<InviteCodeActions code="ABCD2345" expiry="10/18 14:05" />);
    fireEvent.click(screen.getByRole("button", { name: "共有" }));
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const data = (share.mock.calls[0] as unknown as [ShareData])[0];
    expect(data.text).toBe(inviteShareText("ABCD2345", "10/18 14:05"));
    expect(data.text).toMatch(/ABCD2345.*10\/18 14:05まで有効.*ログインし、このコードを入力してください/);
    expect(data.url).toBe(window.location.origin);
  });

  it("共有メニューを閉じただけなら、何も出さない", async () => {
    const share = vi.fn(() => Promise.reject(Object.assign(new Error("cancel"), { name: "AbortError" })));
    stubNavigator({ share });
    render(<InviteCodeActions code="ABCD2345" expiry={null} />);
    fireEvent.click(screen.getByRole("button", { name: "共有" }));
    await vi.waitFor(() => expect(share).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("共有に対応していない端末・一覧の行(showShare=false)では「共有」を出さない", () => {
    stubNavigator({ share: undefined });
    render(<InviteCodeActions code="ABCD2345" expiry={null} />);
    expect(screen.queryByRole("button", { name: "共有" })).toBeNull();
    cleanup();
    stubNavigator({ share: vi.fn() });
    render(<InviteCodeActions code="ABCD2345" expiry={null} showShare={false} />);
    expect(screen.queryByRole("button", { name: "共有" })).toBeNull();
    expect(screen.getByRole("button", { name: /コピー/ })).toBeTruthy();
  });
});
