import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getChildProfiles: vi.fn(),
  saveCachedList: vi.fn(),
  loadCachedList: vi.fn(),
}));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } }, loading: false }) }));
vi.mock("@/lib/db/childProfiles", () => ({ getChildProfiles: mocks.getChildProfiles }));
vi.mock("@/lib/offlineCache", () => ({
  OFFLINE_NOTICE: "通信できないため、前回の内容",
  saveCachedList: mocks.saveCachedList,
  loadCachedList: mocks.loadCachedList,
}));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { useChildProfiles } from "./useChildProfiles";

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.saveCachedList.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("useChildProfiles の読み込み失敗(#642)", () => {
  it("控えも無く失敗したら loadFailed。読み直して読めたら外れる", async () => {
    mocks.getChildProfiles.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    mocks.loadCachedList.mockResolvedValue(null);
    const { result } = renderHook(() => useChildProfiles());
    await waitFor(() => expect(result.current.loadFailed).toBe(true));
    mocks.getChildProfiles.mockResolvedValue([]);
    await result.current.reload();
    await waitFor(() => expect(result.current.loadFailed).toBe(false));
    expect(result.current.profiles).toEqual([]);
  });

  it("控えがあるときは loadFailed にせず、控えを出す", async () => {
    const cached = [{ id: "c1", name: "はな" }];
    mocks.getChildProfiles.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.loadCachedList.mockResolvedValue(cached);
    const { result } = renderHook(() => useChildProfiles());
    await waitFor(() => expect(result.current.profiles).toEqual(cached));
    expect(result.current.loadFailed).toBe(false);
  });
});
