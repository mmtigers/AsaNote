import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fulfill: vi.fn(), replace: vi.fn(), save: vi.fn(), resize: vi.fn() }));
vi.mock("@/lib/db/dreams", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/dreams")>()),
  fulfillDream: mocks.fulfill,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace, push: vi.fn(), back: vi.fn() }) }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@/lib/saveDreamMedia", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/saveDreamMedia")>()),
  saveDreamMedia: mocks.save,
}));
vi.mock("@/lib/image/resize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/image/resize")>()),
  resizeToJpeg: mocks.resize,
}));

import { CELEBRATION_MS } from "./FulfillCelebration";
import { FulfillForm } from "./FulfillForm";
import { loadFulfillDraft, saveFulfillDraft } from "@/lib/dreamDraft";
import { UNDECIDED, type Dream } from "@/lib/dreams";
import type { LoadedMedia } from "@/lib/useDreamMedia";

const TODAY = "2026-12-07";
const dream: Dream = {
  id: "d1",
  createdBy: "u1",
  title: "ディズニーランドに行く",
  memo: "",
  label: "family",
  when: UNDECIDED,
  color: null,
  emoji: "🏰",
  fulfilledOn: null,
  fulfilledNote: null,
  createdAt: "2026-01-01T00:00:00Z",
};
const photo = (id: string, forFulfilled: boolean) => ({ id, itemId: "d1", path: `u1/d1/${id}.jpg`, width: 10, height: 10, forFulfilled });
const NO_MEDIA: LoadedMedia = { photos: [], links: [], urls: new Map() };

function renderForm(target: Dream = dream, media: LoadedMedia = NO_MEDIA, fulfilledCount = 1) {
  return render(<FulfillForm dream={target} media={media} me="u1" today={TODAY} fulfilledCount={fulfilledCount} />);
}

function pick(...names: string[]) {
  const files = names.map((n) => new File(["x"], n, { type: "image/jpeg" }));
  fireEvent.change(screen.getByTestId("photo-input"), { target: { files } });
}

beforeEach(() => {
  mocks.fulfill.mockReset().mockResolvedValue(undefined);
  mocks.replace.mockReset();
  mocks.save.mockReset().mockResolvedValue({ photoFailed: 0, linkFailed: 0 });
  mocks.resize.mockReset().mockImplementation(async (file: File) => ({ blob: file, width: 1600, height: 1200 }));
  URL.createObjectURL = vi.fn((blob: Blob) => `blob:${(blob as File).name}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("FulfillForm(叶ったことにする)", () => {
  it("叶った日は今日が既定で、未来は選べない。保存すると演出のあと一覧へ戻る", async () => {
    vi.useFakeTimers();
    renderForm();
    const date = screen.getByLabelText("叶った日") as HTMLInputElement;
    expect(date.value).toBe(TODAY);
    expect(date.max).toBe(TODAY);
    fireEvent.change(screen.getByLabelText(/ひとこと感想/), { target: { value: "楽しかった!" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "叶ったことにする" }));
    });
    expect(mocks.fulfill).toHaveBeenCalledWith("d1", { on: TODAY, note: "楽しかった!" }, TODAY);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(screen.getByRole("status", { name: "ディズニーランドに行く、叶った!叶った星 2こ目" })).toBeTruthy();
    expect(loadFulfillDraft("u1", "d1")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(CELEBRATION_MS);
    });
    expect(mocks.replace).toHaveBeenCalledWith("/");
  });

  it("演出は、ボタンですぐ一覧へ移れる", async () => {
    renderForm();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "叶ったことにする" }));
    });
    fireEvent.click(screen.getByRole("button", { name: /一覧へ/ }));
    expect(mocks.replace).toHaveBeenCalledWith("/");
  });

  it("未来の日は保存しない", async () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("叶った日"), { target: { value: "2026-12-08" } });
    fireEvent.click(screen.getByRole("button", { name: "叶ったことにする" }));
    expect((await screen.findByRole("alert")).textContent).toContain("今日まで");
    expect(mocks.fulfill).not.toHaveBeenCalled();
  });

  it("入力の途中は、叶った日と感想だけ端末に残し、次に開くと続きから書ける", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText(/ひとこと感想/), { target: { value: "途中" } });
    pick("a.jpg");
    expect(loadFulfillDraft("u1", "d1")).toEqual(expect.objectContaining({ on: TODAY, note: "途中" }));
    expect(JSON.stringify(loadFulfillDraft("u1", "d1"))).not.toContain("blob:");
    cleanup();
    renderForm();
    expect((screen.getByLabelText(/ひとこと感想/) as HTMLTextAreaElement).value).toBe("途中");
    fireEvent.click(screen.getByRole("button", { name: "最初からにする" }));
    fireEvent.click(screen.getByRole("button", { name: "捨てる" }));
    expect((screen.getByLabelText(/ひとこと感想/) as HTMLTextAreaElement).value).toBe("");
    expect(loadFulfillDraft("u1", "d1")).toBeNull();
  });

  it("保存に失敗したら、入力を残したまま知らせる", async () => {
    mocks.fulfill.mockRejectedValue(new Error("通信できません"));
    renderForm();
    fireEvent.change(screen.getByLabelText(/ひとこと感想/), { target: { value: "楽しかった" } });
    fireEvent.click(screen.getByRole("button", { name: "叶ったことにする" }));
    expect((await screen.findByRole("alert")).textContent).toContain("通信できません");
    expect(loadFulfillDraft("u1", "d1")?.note).toBe("楽しかった");
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("感想の写真は、ゆめの写真と合わせて5枚まで。感想の写真として保存する", async () => {
    vi.useFakeTimers();
    renderForm(dream, { photos: [photo("p1", false), photo("p2", false), photo("p3", false)], links: [], urls: new Map() });
    expect(screen.getByText(/0\/2/)).toBeTruthy();
    await act(async () => {
      pick("a.jpg", "b.jpg", "c.jpg");
    });
    expect(screen.getByAltText("写真2")).toBeTruthy();
    expect(screen.queryByAltText("写真3")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("ゆめの写真と合わせて5枚まで");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "叶ったことにする" }));
    });
    expect(mocks.save).toHaveBeenCalledWith("u1", "d1", {
      removePhotos: [],
      addPhotos: [expect.objectContaining({ width: 1600 }), expect.objectContaining({ width: 1600 })],
      photosForFulfilled: true,
      removeLinkIds: [],
      addLinks: [],
    });
  });

  it("ゆめの写真がもう5枚なら、足せないことを知らせる", () => {
    const five = ["p1", "p2", "p3", "p4", "p5"].map((id) => photo(id, false));
    renderForm(dream, { photos: five, links: [], urls: new Map() });
    expect(screen.queryByTestId("photo-input")).toBeNull();
    expect(screen.getByText(/ゆめの写真がもう5枚あるため、足せません/)).toBeTruthy();
  });

  it("写真の一部が送れなかったら、演出のあと、その数を付けて詳細へ", async () => {
    vi.useFakeTimers();
    mocks.save.mockResolvedValue({ photoFailed: 1, linkFailed: 0 });
    renderForm();
    await act(async () => {
      pick("a.jpg");
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "叶ったことにする" }));
    });
    expect(screen.getByRole("button", { name: /くわしい画面へ/ })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(CELEBRATION_MS);
    });
    expect(mocks.replace).toHaveBeenCalledWith("/item?id=d1&photoFailed=1&from=fulfill");
  });
});

describe("FulfillForm(感想を直す)", () => {
  const fulfilled: Dream = { ...dream, fulfilledOn: "2026-08-10", fulfilledNote: "最高!" };

  it("保存済みの内容を出し、直すと演出なしで詳細へ戻る。外した感想の写真は消す", async () => {
    const f1 = photo("f1", true);
    renderForm(fulfilled, { photos: [photo("p1", false), f1], links: [], urls: new Map([["u1/d1/f1.jpg", "https://s/f1"]]) });
    expect((screen.getByLabelText("叶った日") as HTMLInputElement).value).toBe("2026-08-10");
    expect((screen.getByLabelText(/ひとこと感想/) as HTMLTextAreaElement).value).toBe("最高!");
    expect(screen.getByAltText("写真1").getAttribute("src")).toBe("https://s/f1");
    expect(screen.queryByText(/「叶ったこと」に残ります/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "写真1を外す" }));
    fireEvent.change(screen.getByLabelText(/ひとこと感想/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/item?id=d1"));
    expect(mocks.fulfill).toHaveBeenCalledWith("d1", { on: "2026-08-10", note: "" }, TODAY);
    expect(mocks.save.mock.calls[0]![2].removePhotos).toEqual([f1]);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("前の下書きがあれば、それを出す", () => {
    saveFulfillDraft("u1", "d1", { on: "2026-08-11", note: "下書き", savedAt: "" });
    renderForm(fulfilled);
    expect((screen.getByLabelText("叶った日") as HTMLInputElement).value).toBe("2026-08-11");
    expect(screen.getByText("前に入力していた途中の内容を出しています(写真は残っていません)")).toBeTruthy();
  });
});

describe("FulfillForm の下の固定バー(#584)", () => {
  it("「← もどる」と保存のボタンを、画面下の固定バーに並べる。叶った日が空なら押せない", () => {
    renderForm();
    const save = screen.getByRole("button", { name: "叶ったことにする" });
    const bar = save.closest(".fixed");
    expect(bar).not.toBeNull();
    expect(bar!.textContent).toContain("← もどる");
    fireEvent.change(screen.getByLabelText("叶った日"), { target: { value: "" } });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    // 戻せることの案内は本文の最後に残す。
    expect(screen.getByText("まちがえたら、あとで「まだ叶っていない」に戻せます").closest(".fixed")).toBeNull();
  });
});
