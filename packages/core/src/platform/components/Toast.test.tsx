import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOAST_DURATION_MS, TOAST_WITH_ACTION_DURATION_MS, ToastProvider, useToast } from "./Toast";

function Saver({ message = "保存しました", undo }: { message?: string; undo?: () => void }) {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast(message, undo ? { action: { label: "元に戻す", onClick: undo } } : undefined)}>
      保存
    </button>
  );
}

// 保存して前の画面へ戻る(画面が入れ替わる)場合も、レイアウトの Provider が受け取って出す。
function Pages() {
  const [page, setPage] = useState<"edit" | "home">("edit");
  const toast = useToast();
  return page === "edit" ? (
    <button
      type="button"
      onClick={() => {
        toast("記録しました");
        setPage("home");
      }}
    >
      記録する
    </button>
  ) : (
    <p>ホーム</p>
  );
}

describe("ToastProvider / useToast(#524)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("知らせが無いときも role=status の領域を置いておく(読み上げに伝わるように)", () => {
    render(
      <ToastProvider>
        <Saver />
      </ToastProvider>
    );
    const region = screen.getByRole("status");
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(region.textContent).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(screen.getByRole("status")).toBe(region);
    expect(region.textContent).toBe("保存しました");
  });

  it("約3秒で消える", () => {
    render(
      <ToastProvider>
        <Saver />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 1));
    expect(screen.getByRole("status").textContent).toBe("保存しました");
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("ボタン付きは約5秒出し、押すと処理して閉じる", () => {
    const undo = vi.fn();
    render(
      <ToastProvider>
        <Saver undo={undo} />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS + 100));
    fireEvent.click(screen.getByRole("button", { name: "元に戻す" }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("");
    expect(TOAST_WITH_ACTION_DURATION_MS).toBeGreaterThan(TOAST_DURATION_MS);
  });

  it("画面が入れ替わっても、戻った先で知らせが出る", () => {
    render(
      <ToastProvider>
        <Pages />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "記録する" }));
    expect(screen.getByText("ホーム")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("記録しました");
  });

  it("Provider の外では何もしない(落ちない)", () => {
    render(<Saver />);
    expect(() => fireEvent.click(screen.getByRole("button", { name: "保存" }))).not.toThrow();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
