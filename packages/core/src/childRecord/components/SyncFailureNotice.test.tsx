import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast } from "../../platform/components/Toast";
import { SyncFailureNotice } from "./SyncFailureNotice";

function Saver() {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast("保存しました")}>
      保存
    </button>
  );
}

describe("SyncFailureNotice", () => {
  afterEach(cleanup);

  it("失敗していなければ何も出さない", () => {
    render(<SyncFailureNotice failing={false} onDismiss={vi.fn()} />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("ToastProvider の外では、これまでどおり画面の下に固定して出す", () => {
    render(<SyncFailureNotice failing onDismiss={vi.fn()} />);
    expect(screen.getByRole("status").className).toContain("fixed");
  });

  it("トーストと同じ置き場に縦に積み、重ならない(#524)", () => {
    const onDismiss = vi.fn();
    render(
      <ToastProvider>
        <Saver />
        <SyncFailureNotice failing onDismiss={onDismiss} />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    const [toastRegion, notice] = screen.getAllByRole("status");
    expect(toastRegion?.textContent).toBe("保存しました");
    expect(notice?.textContent).toContain("同期がうまくいっていません");
    // 帯は自分では固定配置にせず、トーストの置き場(同じ fixed の容器)の中に入る。
    expect(notice?.className).not.toContain("fixed");
    expect(toastRegion?.parentElement).toBe(notice?.parentElement?.parentElement);
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
