import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getChildProfiles: vi.fn(), saveCachedList: vi.fn(), loadCachedList: vi.fn() }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } }, loading: false }) }));
vi.mock("@/lib/db/childProfiles", () => ({ getChildProfiles: mocks.getChildProfiles }));
vi.mock("@/lib/offlineCache", () => ({
  OFFLINE_NOTICE: "通信できないため、前回の内容",
  saveCachedList: mocks.saveCachedList,
  loadCachedList: mocks.loadCachedList,
}));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { useChildProfiles } from "./useChildProfiles";

const hana = { id: "c1", name: "はな" };

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.saveCachedList.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// #642: お子さまを読めなかったときに「まだお子さまが登録されていません」を出さないよう、失敗を空の一覧と見分ける。
describe("useChildProfiles の読み込み失敗", () => {
  it("端末にも残っていなければ、loadFailed になる(profiles は空の一覧)。読み直して読めれば戻る", async () => {
    mocks.getChildProfiles.mockRejectedValueOnce(new Error("boom"));
    mocks.loadCachedList.mockResolvedValue(null);
    const { result } = renderHook(() => useChildProfiles());
    await waitFor(() => expect(result.current.profiles).toEqual([]));
    expect(result.current.loadFailed).toBe(true);
    expect(result.current.error).toContain("お子さまの読み込みに失敗しました");

    mocks.getChildProfiles.mockResolvedValueOnce([hana]);
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.loadFailed).toBe(false);
    expect(result.current.profiles).toEqual([hana]);
  });

  it("端末に前回の一覧が残っていれば、loadFailed にしない(オフライン表示)", async () => {
    mocks.getChildProfiles.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    mocks.loadCachedList.mockResolvedValue([hana]);
    const { result } = renderHook(() => useChildProfiles());
    await waitFor(() => expect(result.current.profiles).toEqual([hana]));
    expect(result.current.loadFailed).toBe(false);
  });
});
