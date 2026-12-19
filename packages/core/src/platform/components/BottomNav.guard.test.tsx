// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

// 単体テストには Next.js のルーターが無く、本物の Link は onNavigate を呼ばない。
// アプリの中の Link と同じく、押したら onNavigate を呼んで、止められなければ移る形にする。
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("next/link", () => ({
  default: ({ href, onNavigate, onClick, children, ...rest }: { href: string; onNavigate?: (e: { preventDefault: () => void }) => void; onClick?: (e: unknown) => void; children: ReactNode }) => (
    <a
      href={href}
      {...rest}
      onClick={(e) => {
        e.preventDefault();
        onClick?.(e);
        let prevented = false;
        onNavigate?.({ preventDefault: () => (prevented = true) });
        if (!prevented) push(href);
      }}
    >
      {children}
    </a>
  ),
}));

import { BottomNav } from "./BottomNav";
import { useUnsavedChangesGuard } from "./UnsavedChanges";

const items = [
  { href: "/", label: "記録する", icon: "📝", primary: true },
  { href: "/timeline", label: "これまで", icon: "📅" },
] as const;

function Form({ dirty }: { dirty: boolean }) {
  return useUnsavedChangesGuard(dirty).dialog;
}

afterEach(() => {
  cleanup();
  push.mockClear();
});

describe("BottomNav と入力途中の確認(#514)", () => {
  it("入力途中の画面があれば、タブを押しても移らずに確認を出し、「捨てる」で移る", () => {
    render(
      <>
        <BottomNav items={items} hasDraft={false} onHomeReselect={() => {}} />
        <Form dirty />
      </>
    );
    fireEvent.click(screen.getByRole("link", { name: /これまで/ }));
    expect(screen.getByRole("alertdialog", { name: "入力中の内容を捨てますか?" })).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "捨てる" }));
    expect(push).toHaveBeenCalledWith("/timeline");
  });

  it("入力を変えていなければ、そのまま移る", () => {
    render(
      <>
        <BottomNav items={items} hasDraft={false} onHomeReselect={() => {}} />
        <Form dirty={false} />
      </>
    );
    fireEvent.click(screen.getByRole("link", { name: /これまで/ }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(push).toHaveBeenCalledWith("/timeline");
  });
});
