import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ loadAll: vi.fn(), isInGroup: vi.fn(), getChildProfiles: vi.fn() }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "me" } }, loading: false }) }));
vi.mock("@/lib/db/store", async (orig) => ({ ...(await orig<typeof import("@/lib/db/store")>()), loadAll: m.loadAll, isInGroup: m.isInGroup }));
vi.mock("@/lib/db/childProfiles", () => ({ getChildProfiles: m.getChildProfiles }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { EigaProvider, useEiga } from "./EigaProvider";

function succeed() {
  m.loadAll.mockResolvedValue({ movies: [], watches: [], rank: [] });
  m.isInGroup.mockResolvedValue(false);
  m.getChildProfiles.mockResolvedValue([]);
}

const wrapper = ({ children }: { children: ReactNode }) => <EigaProvider>{children}</EigaProvider>;

beforeEach(() => {
  vi.clearAllMocks();
  succeed();
});

describe("EigaProvider の読み込みの失敗(#529)", () => {
  it("まだ一度も読めずに失敗したら loadFailed。読み直して読めたら外れる", async () => {
    m.loadAll.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useEiga(), { wrapper });
    await waitFor(() => expect(result.current.loadFailed).toBe(true));

    succeed();
    await act(() => result.current.reload());
    expect(result.current.loadFailed).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("一度読めたあとの失敗は loadFailed にしない", async () => {
    const { result } = renderHook(() => useEiga(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    m.loadAll.mockRejectedValue(new Error("offline"));
    await act(() => result.current.reload());
    expect(result.current.loadFailed).toBe(false);
    expect(result.current.error).toBeTruthy();
  });
});
