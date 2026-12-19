// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, TOAST_WITH_ACTION_DURATION_MS } from "@note/core/platform/components/Toast";
import type { LocalRecord } from "@/lib/db/localDb";

const mocks = vi.hoisted(() => ({
  records: [] as LocalRecord[],
  deleteRecord: vi.fn(),
}));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: null, loading: false }) }));
vi.mock("@/lib/db/queries", () => ({ useRecordsTimeline: () => mocks.records }));
vi.mock("@/lib/db/children", () => ({ useChildren: () => [] }));
vi.mock("@/lib/db/photos", () => ({ useRecordPhotos: () => [] }));
vi.mock("@/lib/db/records", () => ({ deleteRecord: mocks.deleteRecord }));
vi.mock("@note/core/family/db/groups", () => ({ useGroupMembers: () => [], buildMemberEmailMap: () => new Map() }));
vi.mock("@note/core/family/db/childAvatars", () => ({ useChildAvatarUrls: () => new Map() }));
vi.mock("@note/core/childRecord/useRecordFeedback", () => ({
  useRecordFeedback: () => ({
    reads: [],
    comments: [],
    error: null,
    markRead: vi.fn(),
    saveComment: vi.fn(),
    deleteComment: vi.fn(),
  }),
}));

import TimelinePage from "./page";

function rec(over: Partial<LocalRecord>): LocalRecord {
  return {
    id: "r1",
    recordDate: "2026-12-01",
    outcome: "calm",
    times: {},
    dinner: null,
    dinnerWhy: [],
    free: [],
    friend: [],
    trigger: [],
    behavior: [],
    response: [],
    responseEffect: null,
    body: [],
    memo: null,
    userId: null,
    childId: null,
    createdAt: "2026-12-01T12:00:00Z",
    updatedAt: "2026-12-01T12:00:00Z",
    syncStatus: "pending",
    ...over,
  };
}

function renderPage() {
  return render(
    <ToastProvider>
      <TimelinePage />
    </ToastProvider>
  );
}

const filters = () => within(screen.getByRole("group", { name: "様子でしぼり込む" }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  mocks.deleteRecord.mockReset();
});

describe("これまでの記録の様子の絞り込み(#563)", () => {
  beforeEach(() => {
    mocks.records = [
      rec({ id: "a", recordDate: "2026-12-03", outcome: "calm", memo: "穏やかな日のメモ" }),
      rec({ id: "b", recordDate: "2026-12-02", outcome: "storm", memo: "大荒れの日のメモ" }),
    ];
  });

  it("様子を選ぶと、その様子の記録だけが出る。選んでいるボタンに aria-pressed が付く", () => {
    renderPage();
    expect(filters().getByRole("button", { name: /すべて/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/穏やかな日のメモ/)).toBeTruthy();
    expect(screen.getByText(/大荒れの日のメモ/)).toBeTruthy();

    fireEvent.click(filters().getByRole("button", { name: /大荒れ/ }));
    expect(filters().getByRole("button", { name: /大荒れ/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText(/穏やかな日のメモ/)).toBeNull();
    expect(screen.getByText(/大荒れの日のメモ/)).toBeTruthy();
  });

  it("絞り込みで0件なら「この条件に一致する記録がありません。」を出し、はずすと元に戻る", () => {
    renderPage();
    fireEvent.click(filters().getByRole("button", { name: /少し荒れた/ }));
    expect(screen.getByText("この条件に一致する記録がありません。")).toBeTruthy();
    expect(screen.queryByText("まだ記録がありません。")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "しぼり込みをはずす" }));
    expect(screen.getByText(/穏やかな日のメモ/)).toBeTruthy();
    expect(filters().getByRole("button", { name: /すべて/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("記録が1件も無いときは、これまでの文を出す", () => {
    mocks.records = [];
    renderPage();
    expect(screen.getByText("まだ記録がありません。")).toBeTruthy();
  });
});

describe("記録の削除の失敗(#564)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.records = [rec({ id: "a", memo: "消す記録のメモ" })];
  });

  async function deleteAndCommit() {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "削除" }));
    fireEvent.click(screen.getByRole("button", { name: "記録を削除する" }));
    // 「元に戻す」のトーストが消えたところで、本当の削除をする(#517)。
    await act(async () => {
      vi.advanceTimersByTime(TOAST_WITH_ACTION_DURATION_MS);
    });
  }

  it("削除に失敗したら、画面に失敗の文を出し、記録を一覧に戻す", async () => {
    mocks.deleteRecord.mockRejectedValue(new Error("IndexedDB is not available"));
    await deleteAndCommit();
    expect(mocks.deleteRecord).toHaveBeenCalledWith("a");
    expect(screen.getByRole("alert").textContent).toBe("削除できませんでした。もう一度お試しください。");
    expect(screen.getByText(/消す記録のメモ/)).toBeTruthy();
  });

  it("削除に成功したら、失敗の文は出ない", async () => {
    // 端末のDBから消えると、一覧の取得(liveQuery)からも外れる。
    mocks.deleteRecord.mockImplementation(async () => {
      mocks.records = [];
    });
    await deleteAndCommit();
    expect(mocks.deleteRecord).toHaveBeenCalledWith("a");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/消す記録のメモ/)).toBeNull();
  });
});
