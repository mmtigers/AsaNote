import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ listRecipes: vi.fn(), listLogs: vi.fn(), listDisplayNames: vi.fn(), getGroupMembers: vi.fn(), getChildProfiles: vi.fn() }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "me" } }, loading: false }) }));
vi.mock("@/lib/db/recipes", () => ({ listRecipes: m.listRecipes, listLogs: m.listLogs, listDisplayNames: m.listDisplayNames }));
vi.mock("@note/core/family/db/groups", () => ({ getGroupMembers: m.getGroupMembers }));
vi.mock("@/lib/db/childProfiles", async (orig) => ({ ...(await orig<typeof import("@/lib/db/childProfiles")>()), getChildProfiles: m.getChildProfiles }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { useCookbook } from "./useCookbook";

function succeed() {
  m.listRecipes.mockResolvedValue([]);
  m.listLogs.mockResolvedValue([]);
  m.listDisplayNames.mockResolvedValue(new Map());
  m.getGroupMembers.mockResolvedValue([]);
  m.getChildProfiles.mockResolvedValue([]);
}

beforeEach(() => {
  vi.clearAllMocks();
  succeed();
});

describe("useCookbook の読み込みの失敗(#529)", () => {
  it("まだ一度も読めずに失敗したら loadFailed。読み直して読めたら外れる", async () => {
    m.listRecipes.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useCookbook());
    await waitFor(() => expect(result.current.loadFailed).toBe(true));
    expect(result.current.error).toBeTruthy();

    succeed();
    await act(() => result.current.reload());
    expect(result.current.loadFailed).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("一度読めたあとの失敗は loadFailed にしない(今の一覧を出したまま、エラーを出す)", async () => {
    const { result } = renderHook(() => useCookbook());
    await waitFor(() => expect(result.current.loading).toBe(false));
    m.listRecipes.mockRejectedValue(new Error("offline"));
    await act(() => result.current.reload());
    expect(result.current.loadFailed).toBe(false);
    expect(result.current.error).toBeTruthy();
  });
});
