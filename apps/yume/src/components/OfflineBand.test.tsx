import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OfflineBand, OfflineUnavailable } from "./OfflineBand";
import { AppBottomNav } from "./AppBottomNav";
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
  it("控えを出しているあいだは、「足す」をリンクにしない", () => {
    render(<AppBottomNav />);
    expect(screen.getByRole("link", { name: /足す/ }).getAttribute("href")).toBe("/add");
    act(() => setOffline(true));
    expect(screen.queryByRole("link", { name: /足す/ })).toBeNull();
    expect(screen.getByText("足す").closest("[aria-disabled]")).not.toBeNull();
  });
});
