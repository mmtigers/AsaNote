import { beforeEach, describe, expect, it, vi } from "vitest";

const media = vi.hoisted(() => ({ addLink: vi.fn(), addPhoto: vi.fn(), deleteLink: vi.fn(), deletePhoto: vi.fn() }));
vi.mock("@/lib/db/media", () => media);
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { detailHref, diffLinks, hasMediaChanges, mediaFailureMessage, saveDreamMedia } from "./saveDreamMedia";

const image = { blob: new Blob(["x"]), width: 10, height: 10 };

beforeEach(() => {
  for (const m of Object.values(media)) m.mockReset().mockResolvedValue(undefined);
});

describe("diffLinks", () => {
  const original = [
    { id: "l1", url: "https://a.example", title: null },
    { id: "l2", url: "https://b.example", title: "B" },
    { id: "l3", url: "https://c.example", title: null },
  ];

  it("そのままのものは残し、消したものは消し、変えたものは消して足す。空の行は無視する", () => {
    const result = diffLinks(original, [
      { id: "l1", url: " https://a.example ", title: "" },
      { id: "l2", url: "https://b.example", title: "Bの公式" },
      { url: "https://d.example", title: "" },
      { url: " ", title: "" },
    ]);
    expect(result.removeIds).toEqual(["l2", "l3"]);
    expect(result.add).toEqual([
      { url: "https://b.example", title: "Bの公式" },
      { url: "https://d.example", title: "" },
    ]);
  });
});

describe("saveDreamMedia", () => {
  it("消すほうを先に行い(上限を超えないように)、全部できたら失敗0", async () => {
    const order: string[] = [];
    media.deletePhoto.mockImplementation(async () => void order.push("deletePhoto"));
    media.deleteLink.mockImplementation(async () => void order.push("deleteLink"));
    media.addLink.mockImplementation(async () => void order.push("addLink"));
    media.addPhoto.mockImplementation(async () => void order.push("addPhoto"));
    const result = await saveDreamMedia("u1", "d1", {
      removePhotos: [{ id: "p1", path: "u1/d1/p1.jpg" }],
      addPhotos: [image],
      removeLinkIds: ["l1"],
      addLinks: [{ url: "https://e.com", title: "" }],
    });
    expect(result).toEqual({ photoFailed: 0, linkFailed: 0 });
    expect(order).toEqual(["deletePhoto", "deleteLink", "addLink", "addPhoto"]);
    expect(media.addPhoto).toHaveBeenCalledWith("u1", "d1", image, false);
  });

  it("一部が失敗しても残りは続け、失敗した数を返す", async () => {
    media.addPhoto.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("y"));
    media.addLink.mockRejectedValue(new Error("z"));
    const result = await saveDreamMedia("u1", "d1", {
      removePhotos: [],
      addPhotos: [image, image, image],
      removeLinkIds: [],
      addLinks: [{ url: "https://e.com", title: "" }],
    });
    expect(result).toEqual({ photoFailed: 2, linkFailed: 1 });
    expect(media.addPhoto).toHaveBeenCalledTimes(3);
  });
});

describe("saveDreamMedia(叶った画面)", () => {
  it("感想の写真として足す", async () => {
    await saveDreamMedia("u1", "d1", { removePhotos: [], addPhotos: [image], photosForFulfilled: true, removeLinkIds: [], addLinks: [] });
    expect(media.addPhoto).toHaveBeenCalledWith("u1", "d1", image, true);
  });
});

describe("hasMediaChanges・mediaFailureMessage", () => {
  it("変化の有無", () => {
    expect(hasMediaChanges({ removePhotos: [], addPhotos: [], removeLinkIds: [], addLinks: [] })).toBe(false);
    expect(hasMediaChanges({ removePhotos: [], addPhotos: [image], removeLinkIds: [], addLinks: [] })).toBe(true);
  });

  it("失敗したときの文", () => {
    expect(mediaFailureMessage({ photoFailed: 0, linkFailed: 0 })).toBeNull();
    expect(mediaFailureMessage({ photoFailed: 2, linkFailed: 0 })).toBe(
      "ゆめは保存しましたが、写真2枚を保存できませんでした。「直す」から、もう一度足してください。",
    );
    expect(mediaFailureMessage({ photoFailed: 1, linkFailed: 1 })).toContain("写真1枚とリンク1件");
    expect(mediaFailureMessage({ photoFailed: 1, linkFailed: 0 }, "fulfill")).toBe(
      "叶ったことは保存しましたが、写真1枚を保存できませんでした。「感想を直す」から、もう一度足してください。",
    );
  });

  it("詳細の URL。失敗した数と、叶った画面からかを付ける", () => {
    expect(detailHref("d1", null)).toBe("/item?id=d1");
    expect(detailHref("d1", { photoFailed: 0, linkFailed: 0 }, "fulfill")).toBe("/item?id=d1");
    expect(detailHref("d1", { photoFailed: 2, linkFailed: 1 })).toBe("/item?id=d1&photoFailed=2&linkFailed=1");
    expect(detailHref("d1", { photoFailed: 1, linkFailed: 0 }, "fulfill")).toBe("/item?id=d1&photoFailed=1&from=fulfill");
  });
});
