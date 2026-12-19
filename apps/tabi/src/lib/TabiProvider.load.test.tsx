import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ listPlaces: vi.fn(), listDisplayNames: vi.fn(), getGroupMembers: vi.fn(), getMyGroup: vi.fn(), getChildren: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "me" } }, loading: false }) }));
vi.mock("@/lib/db/places", async (orig) => ({ ...(await orig<typeof import("@/lib/db/places")>()), listPlaces: m.listPlaces, listDisplayNames: m.listDisplayNames }));
vi.mock("@note/core/family/db/groups", () => ({ getGroupMembers: m.getGroupMembers, getMyGroup: m.getMyGroup }));
vi.mock("@note/core/family/db/children", () => ({ getChildren: m.getChildren }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { TabiProvider, useTabi } from "./TabiProvider";

function succeed() {
  m.listPlaces.mockResolvedValue([]);
  m.listDisplayNames.mockResolvedValue(new Map());
  m.getGroupMembers.mockResolvedValue([]);
  m.getMyGroup.mockResolvedValue(null);
  m.getChildren.mockResolvedValue([]);
}

const wrapper = ({ children }: { children: ReactNode }) => <TabiProvider>{children}</TabiProvider>;

beforeEach(() => {
  vi.clearAllMocks();
  succeed();
});

describe("TabiProvider の読み込みの失敗(#529)", () => {
  it("まだ一度も読めずに失敗したら loadFailed。読み直して読めたら外れる", async () => {
    m.listPlaces.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useTabi(), { wrapper });
    await waitFor(() => expect(result.current.loadFailed).toBe(true));
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.loadFailed).toBe(true);

    succeed();
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.loadFailed).toBe(false);
  });

  it("一度読めたあとの失敗は loadFailed にしない", async () => {
    const { result } = renderHook(() => useTabi(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    m.listPlaces.mockRejectedValue(new Error("offline"));
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.loadFailed).toBe(false);
    expect(result.current.error).toBeTruthy();
  });
});
