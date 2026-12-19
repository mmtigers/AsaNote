import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), replace: vi.fn() }));
vi.mock("@/lib/db/dreams", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/dreams")>()),
  createDream: mocks.create,
  updateDream: mocks.update,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace, push: vi.fn(), back: vi.fn() }) }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
const media = vi.hoisted(() => ({ save: vi.fn(), resize: vi.fn() }));
vi.mock("@/lib/saveDreamMedia", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/saveDreamMedia")>()),
  saveDreamMedia: media.save,
}));
vi.mock("@/lib/image/resize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/image/resize")>()),
  resizeToJpeg: media.resize,
}));

import { DreamForm } from "./DreamForm";
import type { DreamInput } from "@/lib/db/dreams";
import { loadDreamDraft } from "@/lib/dreamDraft";
import { UNDECIDED, type AgePerson } from "@/lib/dreams";
import { ImageResizeError } from "@/lib/image/resize";

const EMPTY: DreamInput = { title: "", memo: "", label: "family", when: UNDECIDED, color: null, emoji: null };
const momo: AgePerson = { kind: "child", id: "c1", name: "もも", birthYear: 2020, currentAge: 6 };
const me: AgePerson = { kind: "user", id: "u1", name: "自分", birthYear: 1983, currentAge: 43 };

function renderNew(people: AgePerson[] = []) {
  return render(<DreamForm mode="new" initial={EMPTY} me="u1" people={people} currentYear={2026} />);
}

function title() {
  return screen.getByLabelText(/やりたいこと/) as HTMLInputElement;
}

beforeEach(() => {
  media.save.mockReset().mockResolvedValue({ photoFailed: 0, linkFailed: 0 });
  media.resize.mockReset().mockImplementation(async (file: File) => ({ blob: file, width: 1600, height: 1200 }));
  URL.createObjectURL = vi.fn((blob: Blob) => `blob:${(blob as File).name}`);
  URL.revokeObjectURL = vi.fn();
  mocks.create.mockReset();
  mocks.update.mockReset();
  mocks.replace.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("DreamForm(足す)", () => {
  it("タイトルだけで足せる。保存できたら一覧へ戻る", async () => {
    mocks.create.mockResolvedValue(undefined);
    renderNew();
    const button = screen.getByRole("button", { name: "🎈 空へ放つ" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(title(), { target: { value: "ディズニーランドに行く" } });
    expect(loadDreamDraft("u1", "new")?.form.title).toBe("ディズニーランドに行く");

    await act(async () => {
      fireEvent.click(button);
    });
    const [id, input] = mocks.create.mock.calls[0]!;
    expect(typeof id).toBe("string");
    // 絵を選ばなければ、書いた言葉から選んだ最初の候補。
    expect(input).toEqual({ ...EMPTY, title: "ディズニーランドに行く", emoji: "🏰" });
    expect(loadDreamDraft("u1", "new")).toBeNull();
    expect(mocks.replace).toHaveBeenCalledWith("/");
  });

  it("保存に失敗したら、入力を残したまま知らせる。下書きも残る", async () => {
    mocks.create.mockRejectedValue(new Error("通信できません"));
    renderNew();
    fireEvent.change(title(), { target: { value: "ハワイ" } });
    fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    expect((await screen.findByRole("alert")).textContent).toContain("通信できません");
    expect(title().value).toBe("ハワイ");
    expect(loadDreamDraft("u1", "new")?.form.title).toBe("ハワイ");
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("再試行しても同じ id で送る(二重に足さない)", async () => {
    mocks.create.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(undefined);
    renderNew();
    fireEvent.change(title(), { target: { value: "ハワイ" } });
    fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2));
    expect(mocks.create.mock.calls[0]![0]).toBe(mocks.create.mock.calls[1]![0]);
  });

  it("閉じても入力が残り、次に開くと続きから書ける。「最初からにする」で消せる", () => {
    const first = renderNew();
    fireEvent.change(title(), { target: { value: "温泉旅行" } });
    fireEvent.change(screen.getByLabelText(/メモ/), { target: { value: "祖父母と" } });
    first.unmount();

    renderNew();
    expect(title().value).toBe("温泉旅行");
    expect(screen.getByText("前に入力していた途中の内容を出しています(写真は残っていません)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "最初からにする" }));
    fireEvent.click(screen.getByRole("button", { name: "捨てる" }));
    expect(title().value).toBe("");
    expect(loadDreamDraft("u1", "new")).toBeNull();
  });

  it("年齢を選べる人がいなければ、年齢の種類を出さない", () => {
    renderNew();
    expect(screen.queryByRole("button", { name: "年齢" })).toBeNull();
    expect(screen.getByText(/設定でお子さまの誕生日か、自分の生まれ年を入れてください/)).toBeTruthy();
  });

  it("年齢: 誰かと年齢(今の年齢の次から)を選ぶと、目安の年を出す", async () => {
    mocks.create.mockResolvedValue(undefined);
    renderNew([momo, me]);
    fireEvent.change(title(), { target: { value: "ディズニー" } });
    fireEvent.click(screen.getByRole("button", { name: "年齢" }));
    const age = screen.getByLabelText("年齢") as HTMLSelectElement;
    expect(age.value).toBe("7");
    fireEvent.change(age, { target: { value: "8" } });
    expect(screen.getByText(/→ 2028年ごろ/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("誰が"), { target: { value: "user:u1" } });
    // 自分は今年43歳なので、8歳は選べない。いちばん近い44歳になる。
    expect((screen.getByLabelText("年齢") as HTMLSelectElement).value).toBe("44");
    expect(screen.getByText(/→ 2027年ごろ/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0]![1].when).toEqual({ ...UNDECIDED, kind: "age", age: 44, userId: "u1", childId: null });
  });

  it("年は今年〜60年先から選ぶ。きっかけは文字で書く", () => {
    renderNew();
    fireEvent.click(screen.getByRole("button", { name: "年" }));
    const year = screen.getByLabelText("年") as HTMLSelectElement;
    expect(year.value).toBe("2026");
    expect(year.options[year.options.length - 1]!.value).toBe("2086");
    fireEvent.click(screen.getByRole("button", { name: "きっかけ" }));
    expect(screen.getByLabelText("きっかけ")).toBeTruthy();
  });

  it("絵は選ばせず、書いた言葉から自動で選ぶ", async () => {
    mocks.create.mockResolvedValue(undefined);
    renderNew();
    expect(screen.queryByRole("group", { name: "絵の種類" })).toBeNull();
    expect(screen.queryByText("風船の絵")).toBeNull();
    fireEvent.change(title(), { target: { value: "みんなでワイン" } });
    fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0]![1].emoji).toBe("🍷");
  });

  it("入力画面に、見本の風船と、金額・見える人・写真についての説明は出さない", () => {
    renderNew();
    expect(screen.queryByText(/書くほど、風船がふくらみます/)).toBeNull();
    expect(screen.queryByText(/見える人は変わりません/)).toBeNull();
    expect(screen.queryByText("入力の途中は、この端末に残ります")).toBeNull();
    expect(screen.queryByText(/金額もここに/)).toBeNull();
    expect(screen.queryByText(/写真は、入力の途中の内容としては残りません/)).toBeNull();
  });

  it("「もどる」と保存のボタンを、画面の下に並べる", () => {
    renderNew();
    expect(screen.getByRole("button", { name: "← もどる" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "🎈 空へ放つ" })).toBeTruthy();
  });

  it("色を選べる", async () => {
    mocks.create.mockResolvedValue(undefined);
    renderNew();
    fireEvent.change(title(), { target: { value: "ハワイ" } });
    fireEvent.click(screen.getByRole("button", { name: "夫婦" }));
    fireEvent.click(screen.getByRole("button", { name: "緑" }));
    expect(screen.getByRole("button", { name: "緑" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0]![1]).toEqual(expect.objectContaining({ label: "couple", color: "green", emoji: "🌺" }));
  });
});

describe("DreamForm(直す)", () => {
  const initial: DreamInput = { ...EMPTY, title: "ハワイ", emoji: "🌺", when: { ...UNDECIDED, kind: "year", year: 2030 } };

  it("「保存」で直し、詳細へ戻る", async () => {
    mocks.update.mockResolvedValue(undefined);
    render(<DreamForm mode="edit" dreamId="d1" initial={initial} me="u1" people={[]} currentYear={2026} />);
    expect((screen.getByLabelText("年") as HTMLSelectElement).value).toBe("2030");
    fireEvent.change(title(), { target: { value: "ハワイに家族旅行" } });
    expect(loadDreamDraft("u1", "d1")?.form.title).toBe("ハワイに家族旅行");
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/item?id=d1"));
    expect(mocks.update).toHaveBeenCalledWith("d1", { ...initial, title: "ハワイに家族旅行" });
    expect(loadDreamDraft("u1", "d1")).toBeNull();
  });
});

describe("DreamForm(写真・リンク)", () => {
  function pick(...names: string[]) {
    const files = names.map((n) => new File(["x"], n, { type: "image/jpeg" }));
    fireEvent.change(screen.getByTestId("photo-input"), { target: { files } });
  }

  it("写真を選ぶと小さくして並べ、5枚で ＋ を隠す。下書きには残さない", async () => {
    renderNew();
    fireEvent.change(title(), { target: { value: "ハワイ" } });
    pick("a.jpg", "b.jpg", "c.jpg", "d.jpg", "e.jpg", "f.jpg");
    expect(await screen.findByAltText("写真5")).toBeTruthy();
    expect(screen.queryByAltText("写真6")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("写真は5枚までです。");
    expect(screen.queryByRole("button", { name: "写真を足す" })).toBeNull();
    expect(media.resize).toHaveBeenCalledTimes(5);
    expect(screen.getByText("5/5")).toBeTruthy();
    expect(JSON.stringify(loadDreamDraft("u1", "new"))).not.toContain("blob:");

    fireEvent.click(screen.getByRole("button", { name: "写真2を外す" }));
    expect(screen.queryByAltText("写真5")).toBeNull();
    expect(screen.getByRole("button", { name: "写真を足す" })).toBeTruthy();
  });

  it("読み込めない写真は知らせる", async () => {
    media.resize.mockRejectedValue(new ImageResizeError("unreadable"));
    renderNew();
    pick("a.heic");
    expect((await screen.findByRole("alert")).textContent).toBe("読み込めない写真がありました。");
  });

  it("「🎈 空へ放つ」で、ゆめを保存してから写真とリンクを保存する。リンクは下書きに残る", async () => {
    mocks.create.mockResolvedValue(undefined);
    renderNew();
    fireEvent.change(title(), { target: { value: "ハワイ" } });
    fireEvent.click(screen.getByRole("button", { name: "＋ リンクを足す" }));
    fireEvent.change(screen.getByLabelText("リンク1の URL"), { target: { value: "https://example.com" } });
    fireEvent.change(screen.getByLabelText("リンク1のタイトル"), { target: { value: "公式" } });
    expect(loadDreamDraft("u1", "new")?.links?.[0]).toEqual(expect.objectContaining({ url: "https://example.com", title: "公式" }));
    await act(async () => {
      pick("a.jpg");
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    });
    const id = mocks.create.mock.calls[0]![0];
    expect(media.save).toHaveBeenCalledWith("u1", id, {
      removePhotos: [],
      addPhotos: [expect.objectContaining({ width: 1600 })],
      removeLinkIds: [],
      addLinks: [{ url: "https://example.com", title: "公式" }],
    });
    expect(mocks.replace).toHaveBeenCalledWith("/");
  });

  it("写真の一部が送れなかったら、その数を付けて詳細へ", async () => {
    mocks.create.mockResolvedValue(undefined);
    media.save.mockResolvedValue({ photoFailed: 2, linkFailed: 0 });
    renderNew();
    fireEvent.change(title(), { target: { value: "ハワイ" } });
    await act(async () => {
      pick("a.jpg", "b.jpg");
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    });
    const id = mocks.create.mock.calls[0]![0];
    expect(mocks.replace).toHaveBeenCalledWith(`/item?id=${id}&photoFailed=2`);
  });

  it("正しくない URL は保存しない", async () => {
    renderNew();
    fireEvent.change(title(), { target: { value: "ハワイ" } });
    fireEvent.click(screen.getByRole("button", { name: "＋ リンクを足す" }));
    fireEvent.change(screen.getByLabelText("リンク1の URL"), { target: { value: "example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    expect((await screen.findByRole("alert")).textContent).toContain("https://");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("直す: 保存済みの写真・リンクを出し、外したもの・変えたものを「保存」でまとめて反映する", async () => {
    mocks.update.mockResolvedValue(undefined);
    const photos = [
      { id: "p1", itemId: "d1", path: "u1/d1/p1.jpg", width: 10, height: 10, forFulfilled: false },
      { id: "p2", itemId: "d1", path: "u1/d1/p2.jpg", width: 10, height: 10, forFulfilled: false },
    ];
    render(
      <DreamForm
        mode="edit"
        dreamId="d1"
        initial={{ ...EMPTY, title: "ハワイ" }}
        initialMedia={{
          photos,
          links: [{ id: "l1", url: "https://a.example", title: null }],
          urls: new Map([["u1/d1/p1.jpg", "https://s/p1"]]),
        }}
        me="u1"
        people={[]}
        currentYear={2026}
      />,
    );
    expect(screen.getByAltText("写真1").getAttribute("src")).toBe("https://s/p1");
    expect((screen.getByLabelText("リンク1の URL") as HTMLInputElement).value).toBe("https://a.example");
    fireEvent.click(screen.getByRole("button", { name: "写真1を外す" }));
    fireEvent.change(screen.getByLabelText("リンク1のタイトル"), { target: { value: "A" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/item?id=d1"));
    expect(media.save).toHaveBeenCalledWith("u1", "d1", {
      removePhotos: [photos[0]],
      addPhotos: [],
      removeLinkIds: ["l1"],
      addLinks: [{ url: "https://a.example", title: "A" }],
    });
  });

  it("直す: 写真・リンクを変えなければ、写真とリンクは送らない", async () => {
    mocks.update.mockResolvedValue(undefined);
    render(<DreamForm mode="edit" dreamId="d1" initial={{ ...EMPTY, title: "ハワイ" }} me="u1" people={[]} currentYear={2026} />);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/item?id=d1"));
    expect(media.save).not.toHaveBeenCalled();
  });

  it("直す: 叶ったときの写真は出さず、外さず、合わせて5枚までにする", async () => {
    mocks.update.mockResolvedValue(undefined);
    const photo = (id: string, forFulfilled: boolean) => ({ id, itemId: "d1", path: `u1/d1/${id}.jpg`, width: 10, height: 10, forFulfilled });
    render(
      <DreamForm
        mode="edit"
        dreamId="d1"
        initial={{ ...EMPTY, title: "ハワイ" }}
        initialMedia={{ photos: [photo("p1", false), photo("f1", true), photo("f2", true)], links: [], urls: new Map() }}
        me="u1"
        people={[]}
        currentYear={2026}
      />,
    );
    expect(screen.getByText("1/3")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "写真2を外す" })).toBeNull();
    expect(screen.getByText(/叶ったときの写真\(2枚\)と合わせて5枚まで/)).toBeTruthy();
    pick("a.jpg", "b.jpg", "c.jpg");
    expect(await screen.findByAltText("写真3")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("叶ったときの写真と合わせて5枚まで");
    fireEvent.click(screen.getByRole("button", { name: "写真1を外す" }));
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalled());
    expect(media.save.mock.calls[0]![2].removePhotos).toEqual([photo("p1", false)]);
  });
});

describe("DreamForm の押せない理由(#585)", () => {
  it("やりたいことが空の間は、ボタンの近くに理由を出し、ボタンに結び付ける。書くと消える", () => {
    renderNew();
    const button = screen.getByRole("button", { name: "🎈 空へ放つ" }) as HTMLButtonElement;
    const hint = screen.getByText("やりたいことを書くと、空へ放てます");
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-describedby")).toBe(hint.id);
    fireEvent.change(title(), { target: { value: "  " } });
    expect(screen.getByText("やりたいことを書くと、空へ放てます")).toBeTruthy();
    fireEvent.change(title(), { target: { value: "キャンプ" } });
    expect(screen.queryByText("やりたいことを書くと、空へ放てます")).toBeNull();
    expect(button.disabled).toBe(false);
    expect(button.getAttribute("aria-describedby")).toBeNull();
  });

  it("直す画面では「保存できます」と出す", () => {
    render(<DreamForm mode="edit" dreamId="d1" initial={{ ...EMPTY, title: "" }} initialMedia={{ photos: [], links: [], urls: new Map() }} me="u1" people={[]} currentYear={2026} />);
    expect(screen.getByText("やりたいことを書くと、保存できます")).toBeTruthy();
  });
});

describe("DreamForm の写真と下書き(#586)", () => {
  it("写真を選ぶと、写真は入力の途中の内容に残らないことを写真の欄に書く(叶った画面と同じ言葉)", async () => {
    renderNew();
    expect(screen.queryByText("写真は、入力の途中の内容としては残りません。")).toBeNull();
    fireEvent.change(screen.getByTestId("photo-input"), { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByText("写真は、入力の途中の内容としては残りません。")).toBeTruthy();
  });
});
