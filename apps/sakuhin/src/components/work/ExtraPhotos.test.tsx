import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkPhoto } from "@/lib/db/works";

const mocks = vi.hoisted(() => ({
  listWorkPhotos: vi.fn(),
  getPhotoUrls: vi.fn(),
  addWorkPhoto: vi.fn(),
  deleteWorkPhoto: vi.fn(),
  prepareExtraPhoto: vi.fn(),
}));
vi.mock("@/lib/db/works", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/works")>()),
  listWorkPhotos: mocks.listWorkPhotos,
  getPhotoUrls: mocks.getPhotoUrls,
  addWorkPhoto: mocks.addWorkPhoto,
  deleteWorkPhoto: mocks.deleteWorkPhoto,
}));
vi.mock("@/lib/image/canvas", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/image/canvas")>()),
  prepareExtraPhoto: mocks.prepareExtraPhoto,
}));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { ExtraPhotos } from "./ExtraPhotos";

const photo = (n: number): WorkPhoto => ({ id: `p${n}`, workId: "w1", imagePath: `u/p${n}_extra.jpg`, width: 10, height: 10, createdAt: `2026-11-0${n}` });

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.getPhotoUrls.mockImplementation(async (paths: string[]) => new Map(paths.map((p) => [p, `https://example.com/${p}`])));
  mocks.prepareExtraPhoto.mockResolvedValue({ blob: new Blob(["x"]), width: 10, height: 10 });
});
afterEach(cleanup);

describe("ExtraPhotos(補足写真)", () => {
  it("補足写真が無ければ、案内と「写真を足す」を出す", async () => {
    mocks.listWorkPhotos.mockResolvedValue([]);
    render(<ExtraPhotos workId="w1" />);
    expect(await screen.findByText(/3枚まで足せます/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "＋ 写真を足す" })).toBeTruthy();
    expect(screen.getByText("0 / 3")).toBeTruthy();
  });

  it("3枚そろったら、足すボタンを出さない", async () => {
    mocks.listWorkPhotos.mockResolvedValue([photo(1), photo(2), photo(3)]);
    render(<ExtraPhotos workId="w1" />);
    expect(await screen.findByRole("img", { name: "補足写真 3" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "＋ 写真を足す" })).toBeNull();
    expect(screen.getByText("3 / 3")).toBeTruthy();
  });

  it("写真を選ぶと、補正せずに送って、一覧を読み直す", async () => {
    mocks.listWorkPhotos.mockResolvedValueOnce([]).mockResolvedValue([photo(1)]);
    mocks.addWorkPhoto.mockResolvedValue(photo(1));
    render(<ExtraPhotos workId="w1" />);
    await screen.findByText(/3枚まで足せます/);
    const file = new File(["x"], "a.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("補足写真を選ぶ"), { target: { files: [file] } });
    expect(await screen.findByRole("img", { name: "補足写真 1" })).toBeTruthy();
    expect(mocks.prepareExtraPhoto).toHaveBeenCalledWith(file);
    expect(mocks.addWorkPhoto).toHaveBeenCalledWith("w1", { blob: expect.any(Blob), width: 10, height: 10 });
  });

  it("まとめて選べる。上限を超えた分は足さずに知らせ、1枚が失敗しても残りは足す", async () => {
    mocks.listWorkPhotos.mockResolvedValue([photo(1)]);
    mocks.addWorkPhoto.mockRejectedValueOnce(new Error("network down")).mockResolvedValue(photo(2));
    render(<ExtraPhotos workId="w1" />);
    await screen.findByRole("img", { name: "補足写真 1" });
    const input = screen.getByLabelText("補足写真を選ぶ") as HTMLInputElement;
    expect(input.multiple).toBe(true);
    fireEvent.change(input, { target: { files: ["a", "b", "c"].map((n) => new File([n], `${n}.jpg`)) } });
    expect((await screen.findByRole("alert")).textContent).toContain("1枚は足していません");
    expect(screen.getByRole("alert").textContent).toContain("補足写真を追加できませんでした");
    expect(mocks.addWorkPhoto).toHaveBeenCalledTimes(2);
  });

  it("追加に失敗したら、エラーを伝える", async () => {
    mocks.listWorkPhotos.mockResolvedValue([]);
    mocks.addWorkPhoto.mockRejectedValue(new Error("補足写真は1つの作品に3枚までです"));
    render(<ExtraPhotos workId="w1" />);
    await screen.findByText(/3枚まで足せます/);
    fireEvent.change(screen.getByLabelText("補足写真を選ぶ"), { target: { files: [new File(["x"], "a.jpg")] } });
    expect((await screen.findByRole("alert")).textContent).toContain("3枚まで");
  });

  it("タップで大きく見られ、「とじる」で閉じる", async () => {
    mocks.listWorkPhotos.mockResolvedValue([photo(1)]);
    render(<ExtraPhotos workId="w1" />);
    fireEvent.click(await screen.findByRole("button", { name: "補足写真 1 を大きく見る" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "とじる" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("削除は確認の後に行い、一覧を読み直す", async () => {
    mocks.listWorkPhotos.mockResolvedValueOnce([photo(1)]).mockResolvedValue([]);
    mocks.deleteWorkPhoto.mockResolvedValue(undefined);
    render(<ExtraPhotos workId="w1" />);
    fireEvent.click(await screen.findByRole("button", { name: "補足写真 1 を削除" }));
    expect(mocks.deleteWorkPhoto).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() => expect(mocks.deleteWorkPhoto).toHaveBeenCalledWith(photo(1)));
    expect(await screen.findByText(/3枚まで足せます/)).toBeTruthy();
  });
});
