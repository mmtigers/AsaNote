import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { msUntilNextLocalMidnight, useToday } from "./useToday";

// #488: 画面を開いたまま日付をまたいでも「今日」が前日のまま残らないこと。
// 偽のタイマー(Date も含む)で、ローカル時刻の 0 時をまたがせる。

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setVisibility("visible");
});

describe("msUntilNextLocalMidnight", () => {
  it("次のローカルの 0 時までのミリ秒を返す", () => {
    expect(msUntilNextLocalMidnight(new Date(2026, 11, 19, 23, 59, 0))).toBe(60_000);
    expect(msUntilNextLocalMidnight(new Date(2026, 11, 19, 0, 0, 0))).toBe(24 * 60 * 60 * 1000);
  });

  it("月末・年末も翌日の 0 時を指す", () => {
    expect(msUntilNextLocalMidnight(new Date(2026, 11, 31, 23, 0, 0))).toBe(60 * 60 * 1000);
  });
});

describe("useToday", () => {
  it("開いた時点のローカルの日付を返す", () => {
    vi.setSystemTime(new Date(2026, 11, 19, 8, 0, 0));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe("2026-12-19");
  });

  it("開いたまま 0 時をまたぐと、翌日の日付に変わる(年をまたぐときも)", () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 0));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe("2026-12-31");

    act(() => vi.advanceTimersByTime(59_000));
    expect(result.current).toBe("2026-12-31");

    act(() => vi.advanceTimersByTime(1_000));
    expect(result.current).toBe("2027-01-01");

    // 次の日の 0 時にも、もう一度変わる(タイマーを掛け直している)
    act(() => vi.advanceTimersByTime(24 * 60 * 60 * 1000));
    expect(result.current).toBe("2027-01-02");
  });

  it("タイマーが動かないまま日付が変わっても、アプリに戻ったとき(visibilitychange)に読み直す", () => {
    vi.setSystemTime(new Date(2026, 11, 19, 22, 0, 0));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe("2026-12-19");

    // バックグラウンドでタイマーが止まっていた想定: 時計だけ翌朝へ進める
    vi.setSystemTime(new Date(2026, 11, 20, 7, 30, 0));
    expect(result.current).toBe("2026-12-19");

    setVisibility("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current).toBe("2026-12-20");
  });

  it("隠れたとき(hidden)の visibilitychange では読み直さない", () => {
    vi.setSystemTime(new Date(2026, 11, 19, 22, 0, 0));
    const { result } = renderHook(() => useToday());
    vi.setSystemTime(new Date(2026, 11, 20, 7, 30, 0));

    setVisibility("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current).toBe("2026-12-19");
  });

  it("ウィンドウにフォーカスが戻ったときも読み直す", () => {
    vi.setSystemTime(new Date(2026, 11, 19, 22, 0, 0));
    const { result } = renderHook(() => useToday());

    vi.setSystemTime(new Date(2026, 11, 20, 7, 30, 0));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(result.current).toBe("2026-12-20");
  });

  it("外したあとはタイマーもイベントの購読も残さない", () => {
    vi.setSystemTime(new Date(2026, 11, 19, 22, 0, 0));
    const removeDoc = vi.spyOn(document, "removeEventListener");
    const removeWin = vi.spyOn(window, "removeEventListener");
    const { unmount } = renderHook(() => useToday());

    unmount();

    expect(vi.getTimerCount()).toBe(0);
    expect(removeDoc).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    expect(removeWin).toHaveBeenCalledWith("focus", expect.any(Function));
    removeDoc.mockRestore();
    removeWin.mockRestore();
  });
});
