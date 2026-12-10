import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  links: vi.fn(),
  comments: vi.fn(),
  photos: vi.fn(),
  urls: vi.fn(),
  members: vi.fn(),
  save: vi.fn(),
  thumbs: vi.fn(),
}));
vi.mock("@/lib/db/exportData", () => ({ listAllLinks: mocks.links, listAllComments: mocks.comments }));
vi.mock("@/lib/db/media", () => ({ listAllPhotos: mocks.photos, getPhotoUrls: mocks.urls }));
vi.mock("@note/core/family/db/groups", () => ({ getGroupMembers: mocks.members }));
vi.mock("@/lib/offlineCache", () => ({ saveCached: mocks.save, syncCachedThumbs: mocks.thumbs }));

import { syncOfflineExtras } from "./syncOfflineExtras";

const photo = { id: "p1", itemId: "d1", path: "u1/d1/p1.jpg", width: 1, height: 1, forFulfilled: false };

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.links.mockResolvedValue([{ itemId: "d1", url: "https://e.com", title: null }]);
  mocks.comments.mockResolvedValue([]);
  mocks.photos.mockResolvedValue([photo]);
  mocks.members.mockResolvedValue([{ user_id: "u1" }]);
  mocks.urls.mockResolvedValue(new Map([[photo.path, "https://x/p1"]]));
  mocks.save.mockResolvedValue(undefined);
  mocks.thumbs.mockResolvedValue(undefined);
});

describe("syncOfflineExtras", () => {
  it("リンク・コメント・写真の行・家族の id を控え、サムネイルも残す", async () => {
    await syncOfflineExtras("u1");
    expect(mocks.save).toHaveBeenCalledWith("extras", "u1", {
      links: [{ itemId: "d1", url: "https://e.com", title: null }],
      comments: [],
      photos: [photo],
      memberIds: ["u1"],
    });
    expect(mocks.urls).toHaveBeenCalledWith([photo.path]);
    expect(mocks.thumbs).toHaveBeenCalledWith(new Map([[photo.path, "https://x/p1"]]));
  });

  it("家族の一覧が読めなくても控える(memberIds は null)", async () => {
    mocks.members.mockRejectedValue(new Error("boom"));
    await syncOfflineExtras("u1");
    expect(mocks.save.mock.calls[0]?.[2]).toMatchObject({ memberIds: null });
  });

  it("どれかが読めなければ、控えを書き換えずに投げる", async () => {
    mocks.comments.mockRejectedValue(new Error("boom"));
    await expect(syncOfflineExtras("u1")).rejects.toThrow("boom");
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
