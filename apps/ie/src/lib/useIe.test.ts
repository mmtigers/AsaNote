import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #488: ホームなどを開いたまま年をまたいだら、新しい年を読み込み、チェックも新しい年・今日で付ける。
const { useAuthMock, loadItemsMock } = vi.hoisted(() => ({ useAuthMock: vi.fn(), loadItemsMock: vi.fn() }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: useAuthMock }));
vi.mock("@/lib/db/items", () => ({
  loadItems: loadItemsMock,
  addCheck: vi.fn(),
  addItem: vi.fn(),
  addPreset: vi.fn(),
  deleteCheck: vi.fn(),
  deleteItem: vi.fn(),
  saveMemo: vi.fn(),
  setCheckDone: vi.fn(),
  updateItem: vi.fn(),
}));

import { useIe } from "./useIe";

const flush = () => act(async () => {});

beforeEach(() => {
  vi.useFakeTimers();
  useAuthMock.mockReturnValue({ session: { user: { id: "me" } }, loading: false });
  loadItemsMock.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("useIe の「いま」", () => {
  it("開いたまま 0 時に年が変わると、新しい年と今日に変わり、その年を読み込む", async () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 0));
    const { result } = renderHook(() => useIe());
    await flush();
    expect(result.current.now).toEqual({ year: 2026, month: 12, today: "2026-12-31" });
    expect(loadItemsMock).toHaveBeenLastCalledWith(2026);

    act(() => vi.advanceTimersByTime(60_000));
    await flush();

    expect(result.current.now).toEqual({ year: 2027, month: 1, today: "2027-01-01" });
    expect(loadItemsMock).toHaveBeenLastCalledWith(2027);
  });

  it("年の中で日付が変わっても、読み直しはしない(今日だけ変わる)", async () => {
    vi.setSystemTime(new Date(2026, 11, 19, 23, 59, 0));
    const { result } = renderHook(() => useIe());
    await flush();
    const calls = loadItemsMock.mock.calls.length;

    act(() => vi.advanceTimersByTime(60_000));
    await flush();

    expect(result.current.now).toEqual({ year: 2026, month: 12, today: "2026-12-20" });
    expect(loadItemsMock.mock.calls.length).toBe(calls);
  });
});

// #642: 最初の読み込みに失敗したとき、空の一覧と見分けられるようにする(いえノートは「この5つを入れる」を出してしまっていた)。
describe("useIe の読み込み失敗", () => {
  it("まだ一度も読めていないまま失敗すると、loadFailed になり、読み直して読めれば戻る", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    loadItemsMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { result } = renderHook(() => useIe());
    await flush();
    expect(result.current.loadFailed).toBe(true);
    expect(result.current.loading).toBe(false);
    expect(result.current.items).toEqual([]);
    expect(result.current.error).toContain("通信エラー");

    loadItemsMock.mockResolvedValueOnce([{ id: "i1", title: "大掃除", month: 12, checks: [], memos: {} }]);
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.loadFailed).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.items).toHaveLength(1);
  });

  it("一度読めたあとの失敗は loadFailed にしない(今の項目を出したままエラーだけ出す)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    loadItemsMock.mockResolvedValueOnce([{ id: "i1", title: "大掃除", month: 12, checks: [], memos: {} }]);
    const { result } = renderHook(() => useIe());
    await flush();
    expect(result.current.loadFailed).toBe(false);

    loadItemsMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.loadFailed).toBe(false);
    expect(result.current.items).toHaveLength(1);
    expect(result.current.error).toContain("通信エラー");
  });
});
