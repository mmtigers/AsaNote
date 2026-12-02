import { beforeEach, describe, expect, it, vi } from "vitest";

const { uploadMock, removeMock, makeBlobMock, updateChildMock } = vi.hoisted(() => ({
  uploadMock: vi.fn(),
  removeMock: vi.fn(),
  makeBlobMock: vi.fn(),
  updateChildMock: vi.fn(),
}));
vi.mock("./childAvatars", () => ({
  uploadChildAvatar: uploadMock,
  removeChildAvatarFile: removeMock,
  makeAvatarBlob: makeBlobMock,
}));
vi.mock("./children", () => ({ updateChild: updateChildMock }));

import { saveChildProfile } from "./childProfile";

const child = { id: "c1", avatar_path: "u/old.jpg" };

beforeEach(() => {
  vi.clearAllMocks();
  makeBlobMock.mockResolvedValue(new Blob(["x"]));
  uploadMock.mockResolvedValue("u/new.jpg");
  updateChildMock.mockResolvedValue({ id: "c1", name: "はな" });
});

describe("saveChildProfile", () => {
  it("写真を選んだら、送って、行を更新し、前の写真を片付ける", async () => {
    await saveChildProfile(child, { name: "はな", nickname: "はーちゃん", photo: new File(["x"], "a.jpg") });
    expect(updateChildMock).toHaveBeenCalledWith("c1", "はな", { nickname: "はーちゃん", avatarPath: "u/new.jpg" });
    expect(removeMock).toHaveBeenCalledWith("u/old.jpg");
  });

  it("写真を変えないときは、写真に触れない", async () => {
    await saveChildProfile(child, { name: "はな", nickname: "", photo: undefined });
    expect(uploadMock).not.toHaveBeenCalled();
    expect(updateChildMock).toHaveBeenCalledWith("c1", "はな", { nickname: "", avatarPath: undefined });
    expect(removeMock).not.toHaveBeenCalled();
  });

  it("写真を外したら、行の写真を消し、実体も片付ける", async () => {
    await saveChildProfile(child, { name: "はな", nickname: "", photo: null });
    expect(updateChildMock).toHaveBeenCalledWith("c1", "はな", { nickname: "", avatarPath: null });
    expect(removeMock).toHaveBeenCalledWith("u/old.jpg");
  });

  it("行を更新できなかったら、送った写真を消して、エラーを伝える(前の写真は残す)", async () => {
    updateChildMock.mockRejectedValue(new Error("boom"));
    await expect(saveChildProfile(child, { name: "はな", nickname: "", photo: new File(["x"], "a.jpg") })).rejects.toThrow("boom");
    expect(removeMock).toHaveBeenCalledTimes(1);
    expect(removeMock).toHaveBeenCalledWith("u/new.jpg");
  });
});
