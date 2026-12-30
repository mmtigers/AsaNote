import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(), update: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u2" } } }) },
    from: () => ({ update: (row: unknown) => ({ eq: (_c: string, id: string) => ({ select: () => mocks.update(row, id) }) }) }),
    storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove }) },
  }),
}));

import { replaceWorkPhoto } from "./works";

const images = { image: new Blob(["a"]), thumb: new Blob(["b"]), width: 80, height: 60 };

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
});

describe("replaceWorkPhoto(写真を直す)", () => {
  it("自分のフォルダへ新しい名前で送ってから、行の置き場所と大きさを変える", async () => {
    mocks.update.mockResolvedValue({ data: [{ id: "w1" }], error: null });
    await replaceWorkPhoto("w1", images);
    const [image, thumb] = mocks.upload.mock.calls.map((call) => call[0] as string);
    expect(image).toMatch(/^u2\/w1-[0-9a-f]{8}\.jpg$/);
    expect(thumb).toBe(image!.replace(".jpg", "_thumb.jpg"));
    expect(mocks.update).toHaveBeenCalledWith({ image_path: image, thumb_path: thumb, width: 80, height: 60 }, "w1");
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("写真を送れなかったら、行は変えない", async () => {
    mocks.upload.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: "down" } });
    await expect(replaceWorkPhoto("w1", images)).rejects.toBeTruthy();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalled();
  });

  it("サーバーに断られた・0件だったら、送った写真を消して失敗にする", async () => {
    mocks.update.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "denied" } });
    await expect(replaceWorkPhoto("w1", images)).rejects.toBeTruthy();
    mocks.update.mockResolvedValueOnce({ data: [], error: null });
    await expect(replaceWorkPhoto("w1", images)).rejects.toThrow("この作品は直せませんでした");
    expect(mocks.remove).toHaveBeenCalledTimes(2);
  });

  it("応答が届かなかっただけなら、送った写真は消さない(行がもう新しい写真を指しているかもしれない)", async () => {
    mocks.update.mockResolvedValue({ data: null, error: { code: "", message: "TypeError: Failed to fetch" } });
    await expect(replaceWorkPhoto("w1", images)).rejects.toBeTruthy();
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});
