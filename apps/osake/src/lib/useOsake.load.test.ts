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
