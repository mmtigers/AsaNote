import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ back: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { BackButton, BackHeader } from "./BackHeader";

function Frame({ children }: { children?: ReactNode }) {
  return <header data-testid="frame">{children}</header>;
}

describe("BackHeader / BackButton(#537)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    router.back.mockReset();
    router.push.mockReset();
  });

  it("「← もどる」と画面の名前を、アプリの外枠の中に出す", () => {
    render(<BackHeader title="ゆめを叶えた" frame={Frame} action={<span>右</span>} />);
    const frame = screen.getByTestId("frame");
    expect(frame.textContent).toContain("← もどる");
    expect(frame.textContent).toContain("ゆめを叶えた");
    expect(frame.textContent).toContain("右");
  });

  it("押せる高さは 44px 以上", () => {
    render(<BackHeader title="x" />);
    expect(screen.getByRole("button", { name: "← もどる" }).className).toContain("min-h-11");
  });

  it("履歴があれば1つ戻る", () => {
    vi.spyOn(window.history, "length", "get").mockReturnValue(2);
    render(<BackHeader title="x" backHref="/list" />);
    fireEvent.click(screen.getByRole("button", { name: "← もどる" }));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("履歴が無ければ(直接開いた PWA)、backHref へ移る", () => {
    vi.spyOn(window.history, "length", "get").mockReturnValue(1);
    render(<BackHeader title="x" backHref="/list" />);
    fireEvent.click(screen.getByRole("button", { name: "← もどる" }));
    expect(router.push).toHaveBeenCalledWith("/list");
    expect(router.back).not.toHaveBeenCalled();
  });

  it("href を渡すと、いつもその画面へのリンクになる(同じ形)", () => {
    render(<BackButton href="/settings" />);
    const link = screen.getByRole("link", { name: "← もどる" });
    expect(link.getAttribute("href")).toBe("/settings");
    expect(link.className).toContain("rounded-full");
  });
});

describe("BackButton と入力途中の確認(#514)", () => {
  it("入力途中の画面があれば、戻る前に確かめ、「捨てる」で戻る", async () => {
    const { useUnsavedChangesGuard } = await import("./UnsavedChanges");
    function Dirty() {
      return useUnsavedChangesGuard(true).dialog;
    }
    router.back.mockClear();
    router.push.mockClear();
    render(
      <>
        <BackButton />
        <Dirty />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: "← もどる" }));
    expect(router.back).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "捨てる" }));
    // 履歴が無い(単体テスト)ので、戻り先の画面へ移る。
    expect(router.push).toHaveBeenCalledWith("/");
  });
});
