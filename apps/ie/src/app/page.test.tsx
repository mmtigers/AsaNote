import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// #642: 読み込みに失敗したとき、初期項目の案内(「この5つを入れる」)を出さず、「もう一度読み込む」を出す。
const state = vi.hoisted(() => ({
  ie: {
    loading: false,
    signedIn: true,
    loadFailed: false,
    error: null as string | null,
    items: [] as unknown[],
    now: { year: 2026, month: 12, today: "2026-12-20" },
    reload: vi.fn(async () => {}),
    actions: { createPresets: vi.fn(async () => {}), toggle: vi.fn() },
  },
}));
vi.mock("@/lib/useIe", () => ({ useIe: () => state.ie }));
vi.mock("@/lib/releaseSeen", () => ({ useLastSeenVersion: () => "0.0.0" }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@note/core/platform/components/ReleaseNotice", () => ({ ReleaseNotice: () => null }));

import Home from "./page";

afterEach(() => {
  cleanup();
  Object.assign(state.ie, { loading: false, signedIn: true, loadFailed: false, error: null, items: [] });
  state.ie.reload.mockClear();
});

describe("いえノートのホーム(読み込みの失敗)", () => {
  it("項目が無いときは、初期項目の案内を出す", () => {
    render(<Home />);
    expect(screen.getByRole("button", { name: "この5つを入れる" })).toBeTruthy();
  });

  it("読み込みに失敗したときは、初期項目の案内を出さず、「もう一度読み込む」を出す", () => {
    Object.assign(state.ie, { loadFailed: true, error: "通信エラーが発生しました。" });
    render(<Home />);
    expect(screen.queryByRole("button", { name: "この5つを入れる" })).toBeNull();
    expect(screen.queryByText(/まだ「毎年のこと」がありません/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    expect(state.ie.reload).toHaveBeenCalledTimes(1);
  });
});
