import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fakeCanvas = (width: number, height: number) =>
  ({ width, height, toDataURL: () => "data:image/jpeg;base64,AAAA" }) as unknown as HTMLCanvasElement;

const mocks = vi.hoisted(() => ({
  loadImageFile: vi.fn(),
  correctImage: vi.fn(),
  prepareImages: vi.fn(),
  saveWork: vi.fn(),
}));
vi.mock("@/lib/image/canvas", () => ({
  ImageError: class extends Error {},
  loadImageFile: mocks.loadImageFile,
  correctImage: mocks.correctImage,
  prepareImages: mocks.prepareImages,
  rotateClockwise: (c: HTMLCanvasElement) => c,
}));
vi.mock("@/lib/db/works", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/works")>()),
  saveWork: mocks.saveWork,
}));
vi.mock("@/components/collect/CornerCropper", () => ({ CornerCropper: () => <div>四隅合わせ</div> }));
vi.mock("@note/core/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@/lib/today", () => ({ todayString: () => "2026-11-28" }));

import { CollectFlow } from "./CollectFlow";
import type { ChildProfile } from "@/lib/db/childProfiles";

const hana: ChildProfile = { id: "c1", name: "はな", created_by: "me", created_at: "x", birth_date: "2021-08-20", museum_name: null };
const sota: ChildProfile = { id: "c2", name: "そうた", created_by: "me", created_at: "y", birth_date: null, museum_name: null };

async function goToInfo() {
  render(<CollectFlow profiles={[hana, sota]} />);
  const input = screen.getByTestId("library-input") as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(["x"], "photo.jpg", { type: "image/jpeg" })] } });
  await screen.findByText("四隅合わせ");
  fireEvent.click(screen.getByRole("button", { name: "この形で直す" }));
  await screen.findByRole("button", { name: "収蔵する" });
}

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.loadImageFile.mockResolvedValue(fakeCanvas(1000, 750));
  mocks.correctImage.mockReturnValue(fakeCanvas(800, 600));
  mocks.prepareImages.mockResolvedValue({ image: new Blob(["a"]), thumb: new Blob(["b"]), width: 800, height: 600 });
  vi.stubGlobal("crypto", { randomUUID: () => "work-1" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CollectFlow", () => {
  it("写真 → 四隅合わせ → 作品の情報 → 収蔵。保存が成功してから「手放しても大丈夫」を出す", async () => {
    mocks.saveWork.mockResolvedValue(undefined);
    await goToInfo();

    expect(screen.getByText(/5歳3か月のとき ・ はなちゃん美術館の年中の部屋に飾ります/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("例: ママとうさぎ"), { target: { value: "ママとうさぎ" } });
    fireEvent.click(screen.getByRole("button", { name: "収蔵する" }));

    await screen.findByText("収蔵しました", { selector: "h2" });
    expect(screen.getByText(/実物は手放しても大丈夫です/)).toBeTruthy();
    expect(mocks.saveWork).toHaveBeenCalledWith(
      expect.objectContaining({ id: "work-1", childId: "c1", madeOn: "2026-11-28", title: "ママとうさぎ", kind: "drawing", frame: "auto" }),
      expect.objectContaining({ width: 800, height: 600 }),
      "2026-11-28",
    );
  });

  it("実物保管をオンにすると、手放してよいとは言わない", async () => {
    mocks.saveWork.mockResolvedValue(undefined);
    await goToInfo();
    fireEvent.click(screen.getByRole("checkbox", { name: /実物保管/ }));
    fireEvent.click(screen.getByRole("button", { name: "収蔵する" }));

    await screen.findByText("収蔵しました", { selector: "h2" });
    expect(screen.getByText(/実物も大切に保管しましょう/)).toBeTruthy();
    expect(screen.queryByText(/手放しても大丈夫/)).toBeNull();
  });

  it("保存に失敗したら、完了の案内を出さず、入力を残して同じ id で再試行できる", async () => {
    mocks.saveWork.mockRejectedValueOnce(new Error("network down")).mockResolvedValueOnce(undefined);
    await goToInfo();
    fireEvent.change(screen.getByPlaceholderText("例: ママとうさぎ"), { target: { value: "にじ" } });
    fireEvent.click(screen.getByRole("button", { name: "収蔵する" }));

    await screen.findByText(/収蔵できませんでした.*入力はそのまま残っています/);
    expect(screen.queryByText(/手放しても大丈夫/)).toBeNull();
    expect((screen.getByPlaceholderText("例: ママとうさぎ") as HTMLInputElement).value).toBe("にじ");

    fireEvent.click(screen.getByRole("button", { name: "収蔵する" }));
    await screen.findByText("収蔵しました", { selector: "h2" });
    expect(mocks.saveWork.mock.calls.map((call) => (call[0] as { id: string }).id)).toEqual(["work-1", "work-1"]);
    // 画像は1回だけ作る(再試行で作り直さない)
    expect(mocks.prepareImages).toHaveBeenCalledTimes(1);
  });

  it("続けて収蔵するときは、作者・制作日・種類を引き継ぐ", async () => {
    mocks.saveWork.mockResolvedValue(undefined);
    await goToInfo();
    fireEvent.click(screen.getByRole("button", { name: "そうた" }));
    fireEvent.click(screen.getByRole("button", { name: "工作" }));
    fireEvent.click(screen.getByRole("button", { name: "収蔵する" }));
    await screen.findByText("収蔵しました", { selector: "h2" });

    fireEvent.click(screen.getByRole("button", { name: /続けて収蔵する/ }));
    expect(screen.getByText("作者・制作日・種類は、前の作品と同じにします。")).toBeTruthy();
    const input = screen.getByTestId("library-input") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["y"], "photo2.jpg", { type: "image/jpeg" })] } });
    await screen.findByText("四隅合わせ");
    fireEvent.click(screen.getByRole("button", { name: "この形で直す" }));
    await screen.findByRole("button", { name: "収蔵する" });

    expect(screen.getByRole("button", { name: "そうた" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "工作" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("読み込めない写真は、理由を伝えて選び直してもらう", async () => {
    mocks.loadImageFile.mockRejectedValue(new Error("bad"));
    render(<CollectFlow profiles={[hana]} />);
    fireEvent.change(screen.getByTestId("library-input"), { target: { files: [new File(["x"], "a.heic")] } });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("この写真は読み込めませんでした"));
  });
});
