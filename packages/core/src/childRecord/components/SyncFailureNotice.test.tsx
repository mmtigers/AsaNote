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

  it("トーストの Provider の置き場に入り、トーストはその上へ積まれる(#524)", () => {
    const onDismiss = vi.fn();
    render(
      <ToastProvider>
        <Saver />
        <SyncFailureNotice failing onDismiss={onDismiss} />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    const regions = screen.getAllByRole("status");
    const toastRegion = regions.find((r) => r.textContent === "保存しました");
    const notice = regions.find((r) => r.textContent?.includes("同期がうまくいっていません"));
    expect(toastRegion?.textContent).toBe("保存しました");
    expect(notice?.textContent).toContain("同期がうまくいっていません");
    // 帯は自分では固定配置にせず、Provider の置き場(シートより下の層)に入る。トーストの層はシートより上。
    expect(notice?.className).not.toContain("fixed");
    expect(notice?.parentElement?.className).toContain("z-30");
    expect(toastRegion?.className).toContain("z-[60]");
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
