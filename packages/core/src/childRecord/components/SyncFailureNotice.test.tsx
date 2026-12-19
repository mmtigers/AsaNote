import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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

  it("未送信の件数と「今すぐ送る」を出す(#547)", () => {
    render(<SyncFailureNotice failing onDismiss={vi.fn()} pendingCount={3} onRetry={vi.fn(async () => true)} />);
    expect(screen.getByRole("status").textContent).toContain("3件をまだ送れていません");
    expect(screen.getByRole("button", { name: "今すぐ送る" })).toBeTruthy();
  });

  it("件数が0なら件数を出さず、送り直しの案内だけを出す", () => {
    render(<SyncFailureNotice failing onDismiss={vi.fn()} pendingCount={0} onRetry={vi.fn(async () => true)} />);
    expect(screen.getByRole("status").textContent).toContain("同期がうまくいっていません。通信できる場所で「今すぐ送る」");
  });

  it("「今すぐ送る」で送り直し、送っている間は「送っています…」、成功すると知らせが消えてトーストで知らせる", async () => {
    let resolve!: (ok: boolean) => void;
    const onRetry = vi.fn(() => new Promise<boolean>((r) => (resolve = r)));
    const { rerender } = render(
      <ToastProvider>
        <SyncFailureNotice failing onDismiss={vi.fn()} pendingCount={2} onRetry={onRetry} />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "今すぐ送る" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    const sending = screen.getByRole("button", { name: "送っています…" }) as HTMLButtonElement;
    expect(sending.disabled).toBe(true);

    await act(async () => resolve(true));
    // 同期がうまくいくと、アプリの同期状態が failing=false にする。
    rerender(
      <ToastProvider>
        <SyncFailureNotice failing={false} onDismiss={vi.fn()} pendingCount={0} onRetry={onRetry} />
      </ToastProvider>
    );
    expect(screen.queryByText(/まだ送れていません/)).toBeNull();
    expect(screen.getByText("記録を送りました")).toBeTruthy();
  });

  it("送り直しに失敗すると、知らせは残り、もう一度押すよう案内する", async () => {
    const onRetry = vi.fn(async () => false);
    render(<SyncFailureNotice failing onDismiss={vi.fn()} pendingCount={2} onRetry={onRetry} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "今すぐ送る" }));
    });
    expect(screen.getByRole("status").textContent).toContain("まだ送れませんでした");
    expect(screen.getByRole("button", { name: "今すぐ送る" })).toBeTruthy();
  });

  it("送り直しが例外を投げても、失敗として知らせを残す", async () => {
    const onRetry = vi.fn(async () => {
      throw new Error("offline");
    });
    render(<SyncFailureNotice failing onDismiss={vi.fn()} onRetry={onRetry} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "今すぐ送る" }));
    });
    expect(screen.getByRole("status").textContent).toContain("まだ送れませんでした");
  });
});
