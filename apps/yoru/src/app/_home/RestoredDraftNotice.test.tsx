// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RESTORED_DRAFT_NOTICE_MS, RestoredDraftNotice, restoredDraftMessage } from "./RestoredDraftNotice";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("起動時に入力途中を開いたときの一言(#570)", () => {
  it("前の日の下書きなら日付を付け、今日の下書きなら付けない", () => {
    expect(restoredDraftMessage("2026-12-18", "2026-12-19")).toBe("12月18日(金)の入力途中を開きました");
    expect(restoredDraftMessage("2026-12-19", "2026-12-19")).toBe("入力途中を開きました");
  });

  it("role=status で出し、数秒で消す", () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(<RestoredDraftNotice message="12月18日(金)の入力途中を開きました" onDismiss={onDismiss} />);
    expect(screen.getByRole("status").textContent).toContain("12月18日(金)の入力途中を開きました");
    act(() => {
      vi.advanceTimersByTime(RESTORED_DRAFT_NOTICE_MS - 1);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
