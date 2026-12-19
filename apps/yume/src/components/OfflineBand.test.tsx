import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OfflineBand, OfflineUnavailable } from "./OfflineBand";
import { ToastProvider } from "@note/core/platform/components/Toast";
import { AppBottomNav, OFFLINE_ADD_REASON } from "./AppBottomNav";
import { setOffline } from "@/lib/offlineState";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

afterEach(() => {
  cleanup();
  setOffline(false);
});

describe("OfflineBand", () => {
  it("控えを出しているときだけ、帯と「読み直す」を出す", () => {
    const retry = vi.fn();
    render(<OfflineBand onRetry={retry} />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => setOffline(true));
    expect(screen.getByRole("status").textContent).toContain("通信できないため、前に読めた内容を出しています");
    fireEvent.click(screen.getByRole("button", { name: "読み直す" }));
    expect(retry).toHaveBeenCalledTimes(1);
    act(() => setOffline(false));
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("OfflineUnavailable", () => {
  it("使えない理由と、もどる先を出す", () => {
    render(<OfflineUnavailable backHref="/item?id=d1" />);
    expect(screen.getByText("通信できないため、いまは使えません")).toBeTruthy();
    expect(screen.getByRole("link", { name: "もどる" }).getAttribute("href")).toBe("/item?id=d1");
  });
});

describe("AppBottomNav", () => {
  it("控えを出しているあいだは、「足す」をリンクにせず、押すと足せない理由を出す(#531)", () => {
    render(
      <ToastProvider>
        <AppBottomNav />
      </ToastProvider>,
    );
    expect(screen.getByRole("link", { name: /足す/ }).getAttribute("href")).toBe("/add");
    act(() => setOffline(true));
    expect(screen.queryByRole("link", { name: /足す/ })).toBeNull();
    const add = screen.getByRole("button", { name: /足す/ });
    expect(add.getAttribute("aria-disabled")).toBe("true");
    // 読み上げでも、ラベルのあとに理由を読む。
    expect(add.textContent).toContain(OFFLINE_ADD_REASON);
    fireEvent.click(add);
    expect(screen.getAllByRole("status").some((el) => el.textContent?.includes(OFFLINE_ADD_REASON))).toBe(true);
  });
});
