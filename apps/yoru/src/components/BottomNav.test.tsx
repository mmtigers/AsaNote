import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BottomNav } from "./BottomNav";

const pathname = vi.hoisted(() => ({ value: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));

describe("BottomNav", () => {
  afterEach(cleanup);

  it("5つのタブを表示する", () => {
    render(<BottomNav />);
    for (const label of ["ホーム", "これまで", "傾向", "試したこと", "設定"]) {
      expect(screen.getByRole("link", { name: new RegExp(label) })).toBeTruthy();
    }
  });

  it("現在地のタブだけ強調する", () => {
    pathname.value = "/timeline";
    render(<BottomNav />);
    expect(screen.getByRole("link", { name: /これまで/ }).className).toContain("font-semibold");
    expect(screen.getByRole("link", { name: /ホーム/ }).className).not.toContain("font-semibold");
  });

  it("現在地のタブに aria-current を付け、ナビに名前を付ける", () => {
    pathname.value = "/stats";
    render(<BottomNav />);
    expect(screen.getByRole("navigation", { name: "メインメニュー" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /傾向/ }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /設定/ }).getAttribute("aria-current")).toBeNull();
  });

  it("設定の下の画面(/settings/…)でも「設定」のタブを選ばれた状態にする", () => {
    pathname.value = "/settings/liaison";
    render(<BottomNav />);
    expect(screen.getByRole("link", { name: /設定/ }).getAttribute("href")).toBe("/settings");
    expect(screen.getByRole("link", { name: /設定/ }).getAttribute("aria-current")).toBe("page");
  });

  it("フォーム側が受け持ったときだけ、リンクの移動を止める(履歴を戻す動きと重ならないように)", () => {
    pathname.value = "/";
    let prevented: boolean | null = null;
    // React がリンクの移動を止めたかを見てから、jsdom の移動を止める。
    const observe = (e: Event) => {
      prevented = e.defaultPrevented;
      e.preventDefault();
      e.stopPropagation();
    };
    render(<BottomNav />);
    const link = screen.getByRole("link", { name: /ホーム/ });
    link.addEventListener("click", observe);

    fireEvent.click(link);
    expect(prevented).toBe(false);

    const handle = (e: Event) => e.preventDefault();
    window.addEventListener("yoru-note:record-flow-reset", handle);
    fireEvent.click(link);
    window.removeEventListener("yoru-note:record-flow-reset", handle);
    expect(prevented).toBe(true);
  });
});
