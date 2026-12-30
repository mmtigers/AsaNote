import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fakeCanvas = (width: number, height: number) =>
  ({ width, height, toDataURL: () => "data:image/jpeg;base64,AAAA" }) as unknown as HTMLCanvasElement;

const mocks = vi.hoisted(() => ({
  loadImageFile: vi.fn(),
  correctImage: vi.fn(),
  prepareImages: vi.fn(),
  saveWork: vi.fn(),
  readPhotoDate: vi.fn(),
  loadDraft: vi.fn(),
  saveDraft: vi.fn(),
  clearDraft: vi.fn(),
}));
vi.mock("@/lib/image/canvas", () => ({
  ImageError: class extends Error {},
  loadImageFile: mocks.loadImageFile,
  correctImage: mocks.correctImage,
  prepareImages: mocks.prepareImages,
  rotateClockwise: (c: HTMLCanvasElement) => c,
  toJpeg: async () => new Blob(["jpeg"]),
}));
vi.mock("@/lib/image/exif", () => ({ readPhotoDate: mocks.readPhotoDate }));
vi.mock("@/lib/collectDraft", () => ({ loadCollectDraft: mocks.loadDraft, saveCollectDraft: mocks.saveDraft, clearCollectDraft: mocks.clearDraft }));
vi.mock("@/lib/db/works", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/works")>()),
  saveWork: mocks.saveWork,
}));
vi.mock("@/components/collect/CornerCropper", () => ({ CornerCropper: () => <div>四隅合わせ</div> }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@/lib/today", () => ({ todayString: () => "2026-11-28" }));

import { CollectFlow } from "./CollectFlow";
import type { ChildProfile } from "@/lib/db/childProfiles";

const hana: ChildProfile = { id: "c1", name: "はな", created_by: "me", created_at: "x", birth_date: "2021-08-20", museum_name: null };
const sota: ChildProfile = { id: "c2", name: "そうた", created_by: "me", created_at: "y", birth_date: null, museum_name: null };

async function goToInfo() {
  render(<CollectFlow profiles={[hana, sota]} userId="me" />);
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
  mocks.readPhotoDate.mockResolvedValue(null);
  mocks.loadDraft.mockResolvedValue(null);
  mocks.saveDraft.mockResolvedValue(undefined);
  mocks.clearDraft.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CollectFlow", () => {
  it("写真 → 四隅合わせ → 作品の情報 → 収蔵。保存が成功してから完了の案内と記念の判子を出す", async () => {
    mocks.saveWork.mockResolvedValue(undefined);
    await goToInfo();

    expect(screen.getByText(/5歳3か月のとき ・ はなの美術館の年中の部屋に飾ります/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("例: ママとうさぎ"), { target: { value: "ママとうさぎ" } });
    fireEvent.click(screen.getByRole("button", { name: "収蔵する" }));

    await screen.findByText("収蔵しました", { selector: "h2" });
    expect(screen.getByText(/ずっとここで、いつでも見返せます/)).toBeTruthy();
    expect(screen.getByTestId("collected-work")).toBeTruthy();
    expect(mocks.saveWork).toHaveBeenCalledWith(
      expect.objectContaining({ id: "work-1", childId: "c1", madeOn: "2026-11-28", title: "ママとうさぎ", kind: "drawing", frame: "copper" }),
      expect.objectContaining({ width: 800, height: 600 }),
      "2026-11-28",
    );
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

  it("収蔵の記念の演出: 初回は full、続けて収蔵する2回目以降は short。札に題名と制作日を出す", async () => {
    mocks.saveWork.mockResolvedValue(undefined);
    await goToInfo();
    fireEvent.change(screen.getByPlaceholderText("例: ママとうさぎ"), { target: { value: "ママとうさぎ" } });
    fireEvent.click(screen.getByRole("button", { name: "収蔵する" }));
    await screen.findByText("収蔵しました", { selector: "h2" });
    const first = screen.getByTestId("collected-stage");
    expect(first.getAttribute("data-variant")).toBe("full");
    expect(first.textContent).toContain("ママとうさぎ");
    expect(first.textContent).toContain("2026/11/28");

    fireEvent.click(screen.getByRole("button", { name: /続けて収蔵する/ }));
    fireEvent.change(screen.getByTestId("library-input"), { target: { files: [new File(["y"], "photo2.jpg", { type: "image/jpeg" })] } });
    await screen.findByText("四隅合わせ");
    fireEvent.click(screen.getByRole("button", { name: "この形で直す" }));
    await screen.findByRole("button", { name: "収蔵する" });
    fireEvent.click(screen.getByRole("button", { name: "収蔵する" }));
    await screen.findByText("収蔵しました", { selector: "h2" });
    const second = screen.getByTestId("collected-stage");
    expect(second.getAttribute("data-variant")).toBe("short");
    // 題名が空なら「無題」
    expect(second.textContent).toContain("無題");
  });

  it("収蔵の記念の演出は、舞台をタップすると飛ばして完成の姿にする", async () => {
    mocks.saveWork.mockResolvedValue(undefined);
    await goToInfo();
    fireEvent.click(screen.getByRole("button", { name: "収蔵する" }));
    await screen.findByText("収蔵しました", { selector: "h2" });
    const stage = screen.getByTestId("collected-stage");
    expect(stage.className).not.toContain("is-skipped");
    fireEvent.pointerDown(stage);
    expect(stage.className).toContain("is-skipped");
  });

  it("読み込めない写真は、理由を伝えて選び直してもらう", async () => {
    mocks.loadImageFile.mockRejectedValue(new Error("bad"));
    render(<CollectFlow profiles={[hana]} userId="me" />);
    fireEvent.change(screen.getByTestId("library-input"), { target: { files: [new File(["x"], "a.heic")] } });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("この写真は読み込めませんでした"));
  });

  it("写真の撮影日が読めれば、それを制作日にする(未来の日付は使わない)", async () => {
    mocks.readPhotoDate.mockResolvedValue("2026-10-04");
    await goToInfo();
    expect((screen.getByLabelText(/制作日/) as HTMLInputElement).value).toBe("2026-10-04");
    cleanup();
    mocks.readPhotoDate.mockResolvedValue("2027-01-01");
    await goToInfo();
    expect((screen.getByLabelText(/制作日/) as HTMLInputElement).value).toBe("2026-11-28");
  });

  it("作品の情報の画面では、入力途中の内容を端末に残し、収蔵できたら消す", async () => {
    mocks.saveWork.mockResolvedValue(undefined);
    await goToInfo();
    fireEvent.change(screen.getByPlaceholderText("例: ママとうさぎ"), { target: { value: "にじ" } });
    await waitFor(() => expect(mocks.saveDraft).toHaveBeenLastCalledWith(expect.objectContaining({ userId: "me", form: expect.objectContaining({ title: "にじ" }) })));
    fireEvent.click(screen.getByRole("button", { name: "収蔵する" }));
    await screen.findByText("収蔵しました", { selector: "h2" });
    expect(mocks.clearDraft).toHaveBeenCalled();
  });

  it("前回の入力途中の作品があれば、続きから収蔵できる", async () => {
    const draftForm = { id: "work-old", childId: "c2", madeOn: "2026-11-01", title: "どんぐり", kind: "craft", memo: "", frame: "auto", isFeatured: false };
    mocks.loadDraft.mockResolvedValue({ userId: "me", form: draftForm, image: new Blob(["x"]), wasCorrected: true, savedAt: "2026-11-01T10:00:00Z" });
    mocks.saveWork.mockResolvedValue(undefined);
    render(<CollectFlow profiles={[hana, sota]} userId="me" />);

    expect(await screen.findByText("入力途中の作品があります")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "続きから収蔵する" }));
    await screen.findByRole("button", { name: "収蔵する" });
    expect((screen.getByPlaceholderText("例: ママとうさぎ") as HTMLInputElement).value).toBe("どんぐり");
    fireEvent.click(screen.getByRole("button", { name: "収蔵する" }));
    await screen.findByText("収蔵しました", { selector: "h2" });
    // 同じ作品の id のまま収蔵する(前回の保存が届いていても二重にならない)
    expect((mocks.saveWork.mock.calls[0]![0] as { id: string }).id).toBe("work-old");
  });

  it("入力途中の作品は、確かめてから破棄できる(#514)", async () => {
    mocks.loadDraft.mockResolvedValue({ userId: "me", form: { id: "x", childId: "c1", madeOn: "2026-11-01", title: "", kind: "drawing", memo: "", frame: "auto", isFeatured: false }, image: new Blob(["x"]), wasCorrected: true, savedAt: "x" });
    render(<CollectFlow profiles={[hana]} userId="me" />);
    fireEvent.click(await screen.findByRole("button", { name: "破棄する" }));
    expect(mocks.clearDraft).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "捨てる" }));
    await waitFor(() => expect(mocks.clearDraft).toHaveBeenCalled());
    expect(screen.queryByText("入力途中の作品があります")).toBeNull();
  });
});

describe("CollectFlow の続きからの再開と「もどる」(#581)", () => {
  it("続きから再開した作品で「もどる」を押すと、空の画面ではなく写真選びに戻る", async () => {
    const draftForm = { id: "work-old", childId: "c1", madeOn: "2026-11-01", title: "どんぐり", kind: "craft", memo: "", frame: "copper", isFeatured: false };
    mocks.loadDraft.mockResolvedValue({ userId: "me", form: draftForm, image: new Blob(["x"]), wasCorrected: true, savedAt: "2026-11-01T10:00:00Z" });
    render(<CollectFlow profiles={[hana]} userId="me" />);
    fireEvent.click(await screen.findByRole("button", { name: "続きから収蔵する" }));
    await screen.findByRole("button", { name: "収蔵する" });

    fireEvent.click(screen.getByRole("button", { name: "← 写真を選び直す" }));
    expect(screen.getByRole("button", { name: /撮影する/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /写真から選ぶ/ })).toBeTruthy();
    expect(screen.queryByText("四隅を合わせる")).toBeNull();

    // 写真を選び直すと、四隅合わせ → 作品の情報。入力した題名は残っている。
    fireEvent.change(screen.getByTestId("library-input"), { target: { files: [new File(["x"], "photo.jpg", { type: "image/jpeg" })] } });
    await screen.findByText("四隅合わせ");
    fireEvent.click(screen.getByRole("button", { name: "この形で直す" }));
    await screen.findByRole("button", { name: "収蔵する" });
    expect((screen.getByPlaceholderText("例: ママとうさぎ") as HTMLInputElement).value).toBe("どんぐり");
  });

  it("再開していない通常の流れでは、作品の情報の「もどる」で四隅合わせに戻る", async () => {
    await goToInfo();
    fireEvent.click(screen.getByRole("button", { name: "← もどる" }));
    expect(await screen.findByText("四隅合わせ")).toBeTruthy();
  });
});

describe("CollectFlow の写真選びの説明(#582)", () => {
  it("初めて収蔵するときは「収蔵」の意味を添える", () => {
    render(<CollectFlow profiles={[hana]} userId="me" />);
    expect(screen.getByText(/「収蔵」は、作品の写真を額に入れて、美術館に飾って残すことです。/)).toBeTruthy();
  });

  it("続けて収蔵するときは、前の作品と同じにする文だけ", async () => {
    mocks.saveWork.mockResolvedValue(undefined);
    await goToInfo();
    fireEvent.click(screen.getByRole("button", { name: "収蔵する" }));
    await screen.findByText("収蔵しました", { selector: "h2" });
    fireEvent.click(screen.getByRole("button", { name: /続けて収蔵する/ }));
    expect(await screen.findByText("作者・制作日・種類は、前の作品と同じにします。")).toBeTruthy();
    expect(screen.queryByText(/「収蔵」は、作品の写真を/)).toBeNull();
  });
});

describe("CollectFlow の写真のまとめ選び", () => {
  const file = (name: string) => new File([name], name, { type: "image/jpeg" });
  const pick = (names: string[]) => fireEvent.change(screen.getByTestId("library-input"), { target: { files: names.map(file) } });
  const loadedNames = () => mocks.loadImageFile.mock.calls.map((call) => (call[0] as File).name);

  it("複数選ぶと、1枚ずつ順番に収蔵できる(作品の id は別々)", async () => {
    let n = 0;
    vi.stubGlobal("crypto", { randomUUID: () => `work-${++n}` });
    mocks.saveWork.mockResolvedValue(undefined);
    render(<CollectFlow profiles={[hana]} userId="me" />);
    expect((screen.getByTestId("library-input") as HTMLInputElement).multiple).toBe(true);
    pick(["a.jpg", "b.jpg"]);

    expect(await screen.findByText("選んだ写真 1 / 2枚目")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "この形で直す" }));
    fireEvent.click(await screen.findByRole("button", { name: "収蔵する" }));
    fireEvent.click(await screen.findByRole("button", { name: "次の写真へ(残り1枚)" }));

    expect(await screen.findByText("選んだ写真 2 / 2枚目")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "この形で直す" }));
    fireEvent.click(await screen.findByRole("button", { name: "収蔵する" }));
    // 最後の1枚のあとは、いつもの「続けて収蔵する」
    expect(await screen.findByRole("button", { name: /続けて収蔵する/ })).toBeTruthy();
    expect(loadedNames()).toEqual(["a.jpg", "b.jpg"]);
    const ids = mocks.saveWork.mock.calls.map((call) => (call[0] as { id: string }).id);
    expect(new Set(ids).size).toBe(2);
  });

  it("いらない写真はとばせる。最後の1枚では出さない", async () => {
    render(<CollectFlow profiles={[hana]} userId="me" />);
    pick(["a.jpg", "b.jpg"]);
    fireEvent.click(await screen.findByRole("button", { name: "この写真はとばす" }));
    expect(await screen.findByText("選んだ写真 2 / 2枚目")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "この写真はとばす" })).toBeNull();
    expect(mocks.saveWork).not.toHaveBeenCalled();
  });

  it("読み込めない写真は、とばして知らせる", async () => {
    mocks.loadImageFile.mockRejectedValueOnce(new Error("bad"));
    render(<CollectFlow profiles={[hana]} userId="me" />);
    pick(["bad.heic", "b.jpg"]);
    expect(await screen.findByText("選んだ写真 2 / 2枚目")).toBeTruthy();
    expect(screen.getByText("読み込めない写真が1枚あったので、とばしました。")).toBeTruthy();
  });

  it("四隅合わせから写真選びへ戻っても、選んだ写真の続きへ戻れる", async () => {
    render(<CollectFlow profiles={[hana]} userId="me" />);
    pick(["a.jpg", "b.jpg"]);
    await screen.findByText("四隅合わせ");
    fireEvent.click(screen.getByRole("button", { name: "← もどる" }));
    fireEvent.click(screen.getByRole("button", { name: "選んだ写真の続きへ(残り2枚)" }));
    expect(screen.getByText("選んだ写真 1 / 2枚目")).toBeTruthy();
  });
});

describe("CollectFlow の下書きからの補正のやり直し", () => {
  const quad = [[1, 2], [90, 3], [91, 80], [2, 81]];

  it("補正前の写真と四隅の点も、下書きに残す", async () => {
    await goToInfo();
    await waitFor(() => expect(mocks.saveDraft).toHaveBeenLastCalledWith(expect.objectContaining({ original: { image: expect.any(Blob), quad: expect.any(Array) } })));
  });

  it("続きから再開した作品も、「もどる」で前の点のまま補正し直せる", async () => {
    const form = { id: "work-old", childId: "c1", madeOn: "2026-11-01", title: "どんぐり", kind: "craft", memo: "", frame: "copper", isFeatured: false };
    mocks.loadDraft.mockResolvedValue({ userId: "me", form, image: new Blob(["x"]), original: { image: new Blob(["o"]), quad }, wasCorrected: true, savedAt: "x" });
    render(<CollectFlow profiles={[hana]} userId="me" />);
    fireEvent.click(await screen.findByRole("button", { name: "続きから収蔵する" }));
    await screen.findByRole("button", { name: "収蔵する" });
    fireEvent.click(screen.getByRole("button", { name: "← もどる" }));
    await screen.findByText("四隅合わせ");
    fireEvent.click(screen.getByRole("button", { name: "この形で直す" }));
    await screen.findByRole("button", { name: "収蔵する" });
    expect(mocks.correctImage).toHaveBeenLastCalledWith(expect.anything(), quad);
    expect((screen.getByPlaceholderText("例: ママとうさぎ") as HTMLInputElement).value).toBe("どんぐり");
  });
});
