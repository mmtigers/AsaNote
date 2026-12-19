import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { place, visitOn } from "@/lib/testData";

// #620: コレクションの、まだ行っていない枠を押すと「まだ行っていない場所です」と知らせる。行った枠は場所の画面へ。
const iwamizawa = place({ id: "p1", name: "岩見沢SA", pref: "01", visits: [visitOn("2026-05-01", 1)] });
const m = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/lib/TabiProvider", () => ({ useTabi: () => ({ places: [iwamizawa], me: "me" }) }));
vi.mock("@/components/Screen", () => ({ Screen: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@note/core/platform/components/Toast", () => ({ useToast: () => m.toast }));

import BookPage from "./page";

afterEach(cleanup);

describe("スタンプ帳のコレクション", () => {
  it("まだ行っていない枠は名前付きのボタンで、押すと知らせる。行った枠は場所の画面へのリンク", () => {
    render(<BookPage />);
    fireEvent.click(screen.getByRole("button", { name: "コレクション" }));
    const empty = screen.getByRole("button", { name: "有珠山SA・まだ行っていない場所" });
    fireEvent.click(empty);
    expect(m.toast).toHaveBeenCalledWith("まだ行っていない場所です");
    expect(screen.getByRole("link", { name: /岩見沢SA/ }).getAttribute("href")).toBe("/place/p1");
  });
});
