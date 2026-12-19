import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { addPhoto, removePhoto, useRecordPhotos, reportHandledError, LimitError } = vi.hoisted(() => {
  class LimitError extends Error {}
  return { addPhoto: vi.fn(), removePhoto: vi.fn(), useRecordPhotos: vi.fn(() => [] as unknown[]), reportHandledError: vi.fn(), LimitError };
});
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError }));
vi.mock("@/lib/db/photos", () => ({
  addPhoto,
  getPhotoUrl: vi.fn(() => Promise.resolve(null)),
  removePhoto,
  useRecordPhotos,
  PhotoLimitError: LimitError,
}));

import { PhotoStrip } from "./PhotoStrip";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function pick(container: HTMLElement) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File(["x"], "a.jpg", { type: "image/jpeg" });
  fireEvent.change(input, { target: { files: [file] } });
}

describe("PhotoStrip の失敗の記録(#213)", () => {
  it("縮小・保存に失敗したら、photo/process を記録する", async () => {
    const failure = new Error("canvas failed");
    addPhoto.mockRejectedValue(failure);
    const { container } = render(<PhotoStrip recordId="r1" />);

    pick(container);

    await waitFor(() => expect(reportHandledError).toHaveBeenCalledWith("photo/process", failure));
  });

  it("上限(想定どおりの案内)は記録しない", async () => {
    addPhoto.mockRejectedValue(new LimitError("上限です"));
    const { container } = render(<PhotoStrip recordId="r1" />);

    pick(container);

    await screen.findByText("上限です");
    expect(reportHandledError).not.toHaveBeenCalled();
  });
});

describe("写真の「×」(#516)", () => {
  const photo = (id: string) => ({ id, recordId: "r1", blob: null, storagePath: "", createdAt: "", syncStatus: "synced" });

  it("保存済みの写真は消さずに外す印を付け、「元に戻す」で印を外す", () => {
    useRecordPhotos.mockReturnValue([photo("p1")]);
    const onRemovedChange = vi.fn();
    const { rerender } = render(<PhotoStrip recordId="r1" keepIds={["p1"]} removedIds={[]} onRemovedChange={onRemovedChange} />);

    fireEvent.click(screen.getByRole("button", { name: "写真を外す" }));
    expect(onRemovedChange).toHaveBeenCalledWith(["p1"]);
    expect(removePhoto).not.toHaveBeenCalled();

    rerender(<PhotoStrip recordId="r1" keepIds={["p1"]} removedIds={["p1"]} onRemovedChange={onRemovedChange} />);
    fireEvent.click(screen.getByRole("button", { name: "写真を外すのをやめる" }));
    expect(onRemovedChange).toHaveBeenLastCalledWith([]);
  });

  it("今回追加した写真(まだ記録に入っていない)は、すぐ消す", () => {
    useRecordPhotos.mockReturnValue([photo("new")]);
    render(<PhotoStrip recordId="r1" keepIds={["p1"]} removedIds={[]} onRemovedChange={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "写真を外す" }));
    expect(removePhoto).toHaveBeenCalledWith("new");
  });
});

describe("PhotoStrip の写真の追加をキーボード・読み上げから(#569)", () => {
  it("写真を追加の入力は hidden でなく、名前つきでフォーカスを受けられる", () => {
    render(<PhotoStrip recordId="r1" />);
    const input = screen.getByLabelText("📷 写真を追加(カメラ / アルバム)") as HTMLInputElement;
    expect(input.type).toBe("file");
    expect(input.hidden).toBe(false);
    expect(input.disabled).toBe(false);
    input.focus();
    expect(document.activeElement).toBe(input);
  });

  it("処理中は選ぶ画面を開かず、処理中であることを読み上げる", async () => {
    let finish: () => void = () => {};
    addPhoto.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    const { container } = render(<PhotoStrip recordId="r1" />);
    pick(container);
    const input = await screen.findByLabelText("処理しています…");
    expect(input.getAttribute("aria-disabled")).toBe("true");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    input.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(screen.getByRole("status").textContent).toBe("写真を処理しています");
    finish();
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(""));
  });
});
