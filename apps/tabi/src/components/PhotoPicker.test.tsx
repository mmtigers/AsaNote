import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addPhotos, PhotoPicker, type PickedPhoto } from "./PhotoPicker";

let n = 0;
beforeEach(() => {
  n = 0;
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => `blob:test/${++n}`), revokeObjectURL: vi.fn() }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const files = (k: number) => Array.from({ length: k }, (_, i) => new File([String(i)], `IMG_${i}.JPG`, { type: "image/jpeg" }));

function Harness({ max = 6 }: { max?: number }) {
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  return <PhotoPicker photos={photos} onChange={setPhotos} max={max} />;
}

function pick(k: number) {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: files(k) } });
}

describe("addPhotos(#619)", () => {
  it("上限を超えた分は足さず、その枚数を返す", () => {
    const r = addPhotos([], files(8), 6, (f) => f.name);
    expect(r.next).toHaveLength(6);
    expect(r.dropped).toBe(2);
  });
});

describe("PhotoPicker(#619)", () => {
  it("選んだ写真を小さな画像で出し、何枚目かが分かる名前の「外す」ボタンを付ける", () => {
    render(<Harness />);
    pick(2);
    expect(screen.getAllByRole("img").map((el) => el.getAttribute("src"))).toEqual(["blob:test/1", "blob:test/2"]);
    expect(screen.getByText("2 / 6")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "1枚目の写真を外す" }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test/1");
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });

  it("6枚を超えて選ぶと、足さなかった枚数を知らせ、「写真を足す」を押せなくする", () => {
    render(<Harness />);
    pick(8);
    expect(screen.getAllByRole("img")).toHaveLength(6);
    expect(screen.getByRole("status").textContent).toBe("写真は6枚までです。2枚は足しませんでした。");
    expect((screen.getByRole("button", { name: /写真を足す/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("画面を離れるときに、小さな画像の URL を捨てる", () => {
    const { unmount } = render(<Harness />);
    pick(2);
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test/1");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test/2");
  });
});
