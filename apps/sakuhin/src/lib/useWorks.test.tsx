import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listWorks: vi.fn(),
  getPhotoUrls: vi.fn(),
  saveCachedList: vi.fn(),
  loadCachedList: vi.fn(),
  syncCachedThumbs: vi.fn(),
  loadCachedThumbUrls: vi.fn(),
}));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } }, loading: false }) }));
vi.mock("@/lib/db/works", () => ({ listWorks: mocks.listWorks, getPhotoUrls: mocks.getPhotoUrls }));
vi.mock("@/lib/offlineCache", () => ({
  OFFLINE_NOTICE: "通信できないため、前回の内容",
  saveCachedList: mocks.saveCachedList,
  loadCachedList: mocks.loadCachedList,
  syncCachedThumbs: mocks.syncCachedThumbs,
  loadCachedThumbUrls: mocks.loadCachedThumbUrls,
}));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { useWorks } from "./useWorks";

const work = { id: "w1", thumbPath: "u1/w1_thumb.jpg", frame: "copper" };

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.saveCachedList.mockResolvedValue(undefined);
  mocks.syncCachedThumbs.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("useWorks(通信できないときの閲覧。SPEC §11 D15)", () => {
  it("読めたら、一覧とサムネイルを端末に残す", async () => {
    const urls = new Map([["u1/w1_thumb.jpg", "https://x/w1"]]);
    mocks.listWorks.mockResolvedValue([work]);
    mocks.getPhotoUrls.mockResolvedValue(urls);
    const { result } = renderHook(() => useWorks());

    await waitFor(() => expect(result.current.thumbUrls.get("u1/w1_thumb.jpg")).toBe("https://x/w1"));
    expect(result.current.offline).toBe(false);
    expect(mocks.saveCachedList).toHaveBeenCalledWith("works", "u1", [work]);
    expect(mocks.syncCachedThumbs).toHaveBeenCalledWith(urls);
  });

  it("読めないときは、端末に残してある一覧とサムネイルを出す", async () => {
    mocks.listWorks.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.loadCachedList.mockResolvedValue([work]);
    mocks.loadCachedThumbUrls.mockResolvedValue(new Map([["u1/w1_thumb.jpg", "blob:w1"]]));
    const { result } = renderHook(() => useWorks());

    await waitFor(() => expect(result.current.offline).toBe(true));
    expect(result.current.works).toEqual([work]);
    expect(result.current.thumbUrls.get("u1/w1_thumb.jpg")).toBe("blob:w1");
    expect(result.current.error).toContain("通信できないため");
    expect(mocks.loadCachedList).toHaveBeenCalledWith("works", "u1");
  });

  it("更新前に残した一覧の、昔の額縁の値(木など)は、銅・銀・金に読み替える", async () => {
    mocks.listWorks.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.loadCachedList.mockResolvedValue([{ ...work, frame: "wood" }, { ...work, id: "w2", frame: "white" }]);
    mocks.loadCachedThumbUrls.mockResolvedValue(new Map());
    const { result } = renderHook(() => useWorks());

    await waitFor(() => expect(result.current.offline).toBe(true));
    expect(result.current.works?.map((w) => w.frame)).toEqual(["copper", "silver"]);
  });

  it("端末にも残っていなければ、エラーを伝えて空の一覧にする", async () => {
    mocks.listWorks.mockRejectedValue(new Error("boom"));
    mocks.loadCachedList.mockResolvedValue(null);
    const { result } = renderHook(() => useWorks());

    await waitFor(() => expect(result.current.works).toEqual([]));
    expect(result.current.offline).toBe(false);
    expect(result.current.error).toContain("作品の読み込みに失敗しました");
  });
});

describe("useWorks の読み込み失敗(#642)", () => {
  it("控えも無く失敗したら loadFailed。読み直して読めたら外れる", async () => {
    mocks.listWorks.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    mocks.loadCachedList.mockResolvedValue(null);
    const { result } = renderHook(() => useWorks());
    await waitFor(() => expect(result.current.loadFailed).toBe(true));
    mocks.listWorks.mockResolvedValue([work]);
    mocks.getPhotoUrls.mockResolvedValue(new Map());
    await result.current.reload();
    await waitFor(() => expect(result.current.loadFailed).toBe(false));
  });

  it("控えがあるときは loadFailed にせず、オフライン表示にする", async () => {
    mocks.listWorks.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.loadCachedList.mockResolvedValue([work]);
    mocks.loadCachedThumbUrls.mockResolvedValue(new Map());
    const { result } = renderHook(() => useWorks());
    await waitFor(() => expect(result.current.offline).toBe(true));
    expect(result.current.loadFailed).toBe(false);
  });
});
