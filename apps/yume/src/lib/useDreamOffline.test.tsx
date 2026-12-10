import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDreamMedia: vi.fn(),
  getPhotoUrls: vi.fn(),
  listComments: vi.fn(),
  members: vi.fn(),
  loadCached: vi.fn(),
  loadThumbs: vi.fn(),
  getChildProfiles: vi.fn(),
  saveCached: vi.fn(),
}));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } }, loading: false }) }));
vi.mock("@/lib/db/media", () => ({ getDreamMedia: mocks.getDreamMedia, getPhotoUrls: mocks.getPhotoUrls }));
vi.mock("@/lib/db/comments", () => ({ listComments: mocks.listComments }));
vi.mock("@/lib/db/childProfiles", () => ({ getChildProfiles: mocks.getChildProfiles }));
vi.mock("@note/core/family/db/groups", () => ({ getGroupMembers: mocks.members }));
vi.mock("@/lib/offlineCache", () => ({
  loadCached: mocks.loadCached,
  loadCachedThumbUrls: mocks.loadThumbs,
  saveCached: mocks.saveCached,
}));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { useChildProfiles } from "./useChildProfiles";
import { useDreamComments } from "./useDreamComments";
import { useDreamMedia } from "./useDreamMedia";

const photo = { id: "p1", itemId: "d1", path: "u1/d1/p1.jpg", width: 1, height: 1, forFulfilled: false };
const extras = {
  links: [
    { itemId: "d1", url: "https://e.com", title: "宿" },
    { itemId: "d2", url: "https://other.com", title: null },
  ],
  comments: [
    { id: "c1", itemId: "d1", userId: "u1", body: "いいね", createdAt: "t", updatedAt: "t" },
    { id: "c2", itemId: "d2", userId: "u1", body: "別のゆめ", createdAt: "t", updatedAt: "t" },
  ],
  photos: [photo, { ...photo, id: "p2", itemId: "d2", path: "u1/d2/p2.jpg" }],
  memberIds: ["u1"],
};

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.saveCached.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("useDreamMedia(控え)", () => {
  it("読めないときは、そのゆめの写真の行とリンク、サムネイルを控えから出す", async () => {
    mocks.getDreamMedia.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.loadCached.mockResolvedValue(extras);
    mocks.loadThumbs.mockResolvedValue(new Map([[photo.path, "blob:p1"]]));
    const { result } = renderHook(() => useDreamMedia("d1"));
    await waitFor(() => expect(result.current.media).not.toBeNull());
    expect(result.current.error).toBeNull();
    expect(result.current.media?.photos).toEqual([photo]);
    expect(result.current.media?.links).toEqual([{ id: "d1:0", url: "https://e.com", title: "宿" }]);
    expect(result.current.media?.urls.get(photo.path)).toBe("blob:p1");
    expect(mocks.loadThumbs).toHaveBeenCalledWith([photo.path]);
  });

  it("控えも無いときは、今までどおりエラーにする", async () => {
    mocks.getDreamMedia.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.loadCached.mockResolvedValue(null);
    const { result } = renderHook(() => useDreamMedia("d1"));
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.media?.photos).toEqual([]);
  });
});

describe("useDreamComments(控え)", () => {
  it("読めないときは、そのゆめのコメントと家族の id を控えから出す", async () => {
    mocks.listComments.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.members.mockResolvedValue([]);
    mocks.loadCached.mockResolvedValue(extras);
    const { result } = renderHook(() => useDreamComments("d1"));
    await waitFor(() => expect(result.current.loaded).not.toBeNull());
    expect(result.current.error).toBeNull();
    expect(result.current.loaded?.comments.map((c) => c.id)).toEqual(["c1"]);
    expect([...(result.current.loaded?.memberIds ?? [])]).toEqual(["u1"]);
  });

  it("控えも無いときは、エラーを出す", async () => {
    mocks.listComments.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.members.mockResolvedValue([]);
    mocks.loadCached.mockResolvedValue(null);
    const { result } = renderHook(() => useDreamComments("d1"));
    await waitFor(() => expect(result.current.error).toBeTruthy());
  });
});

describe("useChildProfiles(控え)", () => {
  it("読めたら控え、読めないときは控えを出す", async () => {
    mocks.getChildProfiles.mockResolvedValueOnce([{ id: "k1" }]);
    const first = renderHook(() => useChildProfiles());
    await waitFor(() => expect(first.result.current.profiles).toEqual([{ id: "k1" }]));
    expect(mocks.saveCached).toHaveBeenCalledWith("profiles", "u1", [{ id: "k1" }]);

    mocks.getChildProfiles.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.loadCached.mockResolvedValue([{ id: "k1" }]);
    const second = renderHook(() => useChildProfiles());
    await waitFor(() => expect(second.result.current.profiles).toEqual([{ id: "k1" }]));
    expect(second.result.current.error).toBeNull();
  });
});
