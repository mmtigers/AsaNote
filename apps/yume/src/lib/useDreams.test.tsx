import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listDreams: vi.fn(),
  listMemberSettings: vi.fn(),
  saveCached: vi.fn(),
  loadCached: vi.fn(),
  sync: vi.fn(),
}));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } }, loading: false }) }));
vi.mock("@/lib/db/dreams", () => ({ listDreams: mocks.listDreams, listMemberSettings: mocks.listMemberSettings }));
vi.mock("@/lib/offlineCache", () => ({ saveCached: mocks.saveCached, loadCached: mocks.loadCached }));
vi.mock("@/lib/syncOfflineExtras", () => ({ syncOfflineExtras: mocks.sync }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { useDreams } from "./useDreams";
import { setOffline, useOffline } from "./offlineState";

const dream = { id: "d1", title: "旅行" };
const members = [{ userId: "u1", displayName: "パパ", birthYear: 1985 }];

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.saveCached.mockResolvedValue(undefined);
  mocks.sync.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => setOffline(false));

describe("useDreams(通信できないときの閲覧。SPEC §9.3・Y56〜Y58)", () => {
  it("読めたら、ゆめを端末に控え、ゆめに付くものも裏で控える", async () => {
    mocks.listDreams.mockResolvedValue([dream]);
    mocks.listMemberSettings.mockResolvedValue(members);
    const { result } = renderHook(() => ({ board: useDreams(), offline: useOffline() }));
    await waitFor(() => expect(result.current.board.dreams).toEqual([dream]));
    expect(result.current.offline).toBe(false);
    expect(mocks.saveCached).toHaveBeenCalledWith("dreams", "u1", { dreams: [dream], members });
    expect(mocks.sync).toHaveBeenCalledWith("u1");
  });

  it("読めないときは、端末の控えを出し、「通信できない」の印を立てる(エラーにはしない)", async () => {
    mocks.listDreams.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.listMemberSettings.mockResolvedValue(members);
    mocks.loadCached.mockResolvedValue({ dreams: [dream], members });
    const { result } = renderHook(() => ({ board: useDreams(), offline: useOffline() }));
    await waitFor(() => expect(result.current.board.dreams).toEqual([dream]));
    expect(result.current.offline).toBe(true);
    expect(result.current.board.error).toBeNull();
    expect(mocks.saveCached).not.toHaveBeenCalled();
  });

  it("控えも無いときは、エラーを出す", async () => {
    mocks.listDreams.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.listMemberSettings.mockResolvedValue([]);
    mocks.loadCached.mockResolvedValue(null);
    const { result } = renderHook(() => ({ board: useDreams(), offline: useOffline() }));
    await waitFor(() => expect(result.current.board.error).toBeTruthy());
    expect(result.current.board.dreams).toEqual([]);
    expect(result.current.offline).toBe(false);
  });

  it("通信が戻ると読み直し、印を外す", async () => {
    mocks.listDreams.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue([dream]);
    mocks.listMemberSettings.mockResolvedValue(members);
    mocks.loadCached.mockResolvedValue({ dreams: [], members: [] });
    const { result } = renderHook(() => ({ board: useDreams(), offline: useOffline() }));
    await waitFor(() => expect(result.current.offline).toBe(true));
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(result.current.offline).toBe(false));
    expect(result.current.board.dreams).toEqual([dream]);
  });

  it("端末がオフラインと分かっているときは、通信を待たず、すぐ控えを出す", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    mocks.loadCached.mockResolvedValue({ dreams: [dream], members });
    const { result } = renderHook(() => ({ board: useDreams(), offline: useOffline() }));
    await waitFor(() => expect(result.current.board.dreams).toEqual([dream]));
    expect(mocks.listDreams).not.toHaveBeenCalled();
    expect(result.current.offline).toBe(true);
  });
});
