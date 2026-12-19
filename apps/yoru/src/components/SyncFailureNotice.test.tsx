import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportSyncOutcome } from "@/lib/db/syncStatus";
import { pullFromCloud, syncPendingChanges } from "@/lib/db/sync";
import { SyncFailureNotice } from "./SyncFailureNotice";

// 「今すぐ送る」の送り直しは、通信せずに結果だけを決める(#547)。
vi.mock("@/lib/db/sync", () => ({ syncPendingChanges: vi.fn(async () => {}), pullFromCloud: vi.fn(async () => {}) }));

beforeEach(() => {
  reportSyncOutcome(true);
});

afterEach(() => {
  cleanup();
});

describe("SyncFailureNotice", () => {
  it("失敗が閾値未満の間は何も表示しない", () => {
    act(() => {
      reportSyncOutcome(false);
    });
    render(<SyncFailureNotice />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("失敗が3回連続すると通知を表示する", () => {
    act(() => {
      reportSyncOutcome(false);
      reportSyncOutcome(false);
      reportSyncOutcome(false);
    });
    render(<SyncFailureNotice />);
    expect(screen.getByRole("status").textContent).toContain("同期がうまくいっていません");
  });

  it("「閉じる」を押すと通知が消える", () => {
    act(() => {
      reportSyncOutcome(false);
      reportSyncOutcome(false);
      reportSyncOutcome(false);
    });
    render(<SyncFailureNotice />);
    expect(screen.queryByRole("status")).not.toBeNull();

    act(() => {
      screen.getByRole("button", { name: "閉じる" }).click();
    });

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("「今すぐ送る」で送り直し、通信できないままなら知らせは残る(#547)", async () => {
    act(() => {
      reportSyncOutcome(false);
      reportSyncOutcome(false);
      reportSyncOutcome(false);
    });
    render(<SyncFailureNotice />);
    await act(async () => {
      screen.getByRole("button", { name: "今すぐ送る" }).click();
    });
    expect(syncPendingChanges).toHaveBeenCalled();
    expect(pullFromCloud).toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("まだ送れませんでした");
  });

  it("「今すぐ送る」で同期がうまくいけば、知らせは消える(#547)", async () => {
    act(() => {
      reportSyncOutcome(false);
      reportSyncOutcome(false);
      reportSyncOutcome(false);
    });
    vi.mocked(pullFromCloud).mockImplementationOnce(async () => {
      reportSyncOutcome(true);
    });
    render(<SyncFailureNotice />);
    await act(async () => {
      screen.getByRole("button", { name: "今すぐ送る" }).click();
    });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
