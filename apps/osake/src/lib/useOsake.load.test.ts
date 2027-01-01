import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ listDrinks: vi.fn(), listTastings: vi.fn(), listDisplayNames: vi.fn(), getGroupMembers: vi.fn(), getMyGroup: vi.fn() }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "me" } }, loading: false }) }));
vi.mock("@/lib/db/drinks", () => ({
  listDrinks: m.listDrinks,
  listTastings: m.listTastings,
  listDisplayNames: m.listDisplayNames,
  createDrink: vi.fn(),
  createTasting: vi.fn(),
  deleteDrink: vi.fn(),
  deleteTasting: vi.fn(),
  removePhotos: vi.fn(),
  setDrinkShared: vi.fn(),
  setTastingPhoto: vi.fn(),
  updateDrink: vi.fn(),
  updateTasting: vi.fn(),
  uploadPhoto: vi.fn(),
}));
vi.mock("@note/core/family/db/groups", () => ({ getGroupMembers: m.getGroupMembers, getMyGroup: m.getMyGroup }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { createDrink } from "@/lib/db/drinks";
import { useOsake } from "./useOsake";

function succeed() {
  m.listDrinks.mockResolvedValue([]);
  m.listTastings.mockResolvedValue([]);
  m.listDisplayNames.mockResolvedValue(new Map());
  m.getGroupMembers.mockResolvedValue([]);
  m.getMyGroup.mockResolvedValue(null);
}

beforeEach(() => {
  vi.clearAllMocks();
  succeed();
});

describe("useOsake の読み込みの失敗(#529)", () => {
  it("まだ一度も読めずに失敗したら loadFailed。読み直して読めたら外れる", async () => {
    m.listDrinks.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useOsake());
    await waitFor(() => expect(result.current.loadFailed).toBe(true));
    // 読み直しても、まだ読めなければ loadFailed のまま。
    await act(() => result.current.reload());
    expect(result.current.loadFailed).toBe(true);

    succeed();
    await act(() => result.current.reload());
    expect(result.current.loadFailed).toBe(false);
  });

  it("一度読めたあとの失敗は loadFailed にしない", async () => {
    const { result } = renderHook(() => useOsake());
    await waitFor(() => expect(result.current.loading).toBe(false));
    m.listDrinks.mockRejectedValue(new Error("offline"));
    await act(() => result.current.reload());
    expect(result.current.loadFailed).toBe(false);
    expect(result.current.error).toBeTruthy();
  });
});

describe("useOsake の書き込みの失敗", () => {
  it("読み直しに成功しても失敗の知らせは残り、「もう一度読み込む」は出さない", async () => {
    vi.mocked(createDrink).mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => useOsake());
    await waitFor(() => expect(result.current.loading).toBe(false));
    const draft = { drinkId: null, kind: "beer", name: "テスト", wineColor: null, origin: null, shared: false, tastedOn: result.current.today, rating: 3, body: 3, axis: 3, cups: 1, scene: null, memo: "" };
    await act(async () => {
      await result.current.record(draft as never, null, { drinkId: "d1", tastingId: "t1" });
    });
    expect(createDrink).toHaveBeenCalled();
    expect(result.current.error).toBeTruthy();
    expect(result.current.reloadNeeded).toBe(false);
  });
});
