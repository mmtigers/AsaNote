import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ add: vi.fn(), update: vi.fn(), remove: vi.fn(), reload: vi.fn() }));
vi.mock("@/lib/db/comments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/comments")>()),
  addComment: mocks.add,
  updateComment: mocks.update,
  deleteComment: mocks.remove,
}));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { CommentSection } from "./CommentSection";
import type { DreamComment } from "@/lib/db/comments";
import { loadCommentDraft, saveCommentDraft } from "@/lib/dreamDraft";
import { setOffline } from "@/lib/offlineState";
import type { LoadedComments } from "@/lib/useDreamComments";

const ME = "u-papa";
const names = new Map([
  ["u-mama", "ママ"],
  [ME, "パパ"],
]);

function comment(patch: Partial<DreamComment> & { id: string }): DreamComment {
  return {
    itemId: "d1",
    userId: "u-mama",
    body: "コメント",
    createdAt: "2026-11-20T01:00:00.000Z",
    updatedAt: "2026-11-20T01:00:00.000Z",
    ...patch,
  };
}

const LOADED: LoadedComments = {
  comments: [
    comment({ id: "c1", userId: "u-mama", body: "ホテルはミラコスタがいいな〜" }),
    comment({ id: "c2", userId: ME, body: "その頃までに貯めておく!", createdAt: "2025-11-21T01:00:00.000Z", updatedAt: "2026-01-05T01:00:00.000Z" }),
    comment({ id: "c3", userId: null, body: "夏は暑いから秋がいいかも" }),
    comment({ id: "c4", userId: "u-left", body: "抜けた人のコメント" }),
  ],
  memberIds: new Set(["u-mama", ME]),
};

function renderSection(loaded: LoadedComments | null = LOADED, error: string | null = null) {
  return render(<CommentSection itemId="d1" me={ME} names={names} currentYear={2026} loaded={loaded} error={error} reload={mocks.reload} />);
}

function rowOf(body: string): HTMLElement {
  return screen.getByText(body).closest("li") as HTMLElement;
}

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset();
  mocks.add.mockResolvedValue(undefined);
  mocks.update.mockResolvedValue(undefined);
  mocks.remove.mockResolvedValue(undefined);
  mocks.reload.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("CommentSection(表示)", () => {
  it("読み込み中は枠だけ。読み終わったら、並んだ順に作者・日付・本文と件数を出す", () => {
    const { rerender } = renderSection(null);
    expect(screen.getByLabelText("コメントを読み込んでいます")).toBeTruthy();
    rerender(<CommentSection itemId="d1" me={ME} names={names} currentYear={2026} loaded={LOADED} error={null} reload={mocks.reload} />);

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(items[0]!.textContent).toContain("ママ");
    expect(items[0]!.textContent).toContain("11/20");
    expect(items[0]!.textContent).toContain("ホテルはミラコスタがいいな〜");
    expect(screen.getByRole("heading", { name: /コメント/ }).textContent).toContain("4");
  });

  it("作者は、呼び名・自分・元メンバー(退会した人・家族を抜けた人)で出す", () => {
    renderSection();
    expect(rowOf("その頃までに貯めておく!").textContent).toContain("パパ");
    expect(rowOf("夏は暑いから秋がいいかも").textContent).toContain("元メンバー");
    expect(rowOf("抜けた人のコメント").textContent).toContain("元メンバー");
  });

  it("日付は去年以前なら年も付け、直したコメントには「(直した)」を付ける", () => {
    renderSection();
    const mine = rowOf("その頃までに貯めておく!");
    expect(mine.textContent).toContain("2025/11/21");
    expect(mine.textContent).toContain("(直した)");
    expect(rowOf("ホテルはミラコスタがいいな〜").textContent).not.toContain("(直した)");
  });

  it("「直す」「消す」は自分のコメントにだけ出す", () => {
    renderSection();
    expect(screen.getAllByRole("button", { name: "自分のコメントを直す" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "自分のコメントを消す" })).toHaveLength(1);
    expect(within(rowOf("その頃までに貯めておく!")).getByRole("button", { name: "自分のコメントを直す" })).toBeTruthy();
    expect(within(rowOf("ホテルはミラコスタがいいな〜")).queryByRole("button")).toBeNull();
  });

  it("読み込みに失敗したら知らせる", () => {
    renderSection({ comments: [], memberIds: null }, "コメントの読み込みに失敗しました");
    expect(screen.getByText("コメントの読み込みに失敗しました")).toBeTruthy();
  });
});

describe("CommentSection(送る)", () => {
  function box() {
    return screen.getByLabelText("コメント", { selector: "textarea" }) as HTMLTextAreaElement;
  }

  it("文字が空のあいだは送れない。送れたら入力欄を空にして、下書きを消し、読み直す", async () => {
    renderSection();
    const send = screen.getByRole("button", { name: "送る" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(box(), { target: { value: "ここに行きたい!" } });
    expect(loadCommentDraft(ME, "d1")).toBe("ここに行きたい!");
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(mocks.reload).toHaveBeenCalled());
    const [id, itemId, body] = mocks.add.mock.calls[0]!;
    expect(typeof id).toBe("string");
    expect([itemId, body]).toEqual(["d1", "ここに行きたい!"]);
    expect(box().value).toBe("");
    expect(loadCommentDraft(ME, "d1")).toBe("");
  });

  it("送れなかったら、書いた文字を残したまま知らせる。やり直しは同じ id で送る", async () => {
    mocks.add.mockRejectedValueOnce(new Error("通信できません"));
    renderSection();
    fireEvent.change(box(), { target: { value: "ここに行きたい!" } });
    fireEvent.click(screen.getByRole("button", { name: "送る" }));
    expect((await screen.findByRole("alert")).textContent).toContain("通信できません");
    expect(box().value).toBe("ここに行きたい!");
    expect(loadCommentDraft(ME, "d1")).toBe("ここに行きたい!");
    expect(mocks.reload).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "送る" }));
    await waitFor(() => expect(mocks.reload).toHaveBeenCalled());
    expect(mocks.add.mock.calls[1]![0]).toBe(mocks.add.mock.calls[0]![0]);
  });

  it("送ったあとの次のコメントは、新しい id で送る", async () => {
    renderSection();
    for (const text of ["1つめ", "2つめ"]) {
      fireEvent.change(box(), { target: { value: text } });
      fireEvent.click(screen.getByRole("button", { name: "送る" }));
      await waitFor(() => expect(mocks.add).toHaveBeenCalledTimes(text === "1つめ" ? 1 : 2));
      await waitFor(() => expect((screen.getByRole("button", { name: "送る" }) as HTMLButtonElement).textContent).toBe("送る"));
    }
    expect(mocks.add.mock.calls[1]![0]).not.toBe(mocks.add.mock.calls[0]![0]);
  });

  it("書きかけは、次に開いたとき続きから出る", () => {
    saveCommentDraft(ME, "d1", "書きかけ");
    renderSection();
    expect(box().value).toBe("書きかけ");
  });

  it("200文字を超える文字は、入力欄が受けつけない(maxLength)", () => {
    renderSection();
    expect(box().maxLength).toBe(200);
  });
});

describe("CommentSection(直す・消す)", () => {
  it("「直す」でその場が入力欄に変わり、保存すると直して読み直す", async () => {
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "自分のコメントを直す" }));
    const edit = screen.getByLabelText("コメントを直す") as HTMLTextAreaElement;
    expect(edit.value).toBe("その頃までに貯めておく!");
    // 直している間は、そのコメントの「直す」「消す」は出さない。
    expect(screen.queryByRole("button", { name: "自分のコメントを直す" })).toBeNull();
    fireEvent.change(edit, { target: { value: "ボーナスで貯めておく!" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.reload).toHaveBeenCalled());
    expect(mocks.update).toHaveBeenCalledWith("c2", "ボーナスで貯めておく!");
    expect(screen.queryByLabelText("コメントを直す")).toBeNull();
  });

  it("「やめる」で何も変えずに戻る。空にしては保存できない", () => {
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "自分のコメントを直す" }));
    fireEvent.change(screen.getByLabelText("コメントを直す"), { target: { value: " " } });
    expect((screen.getByRole("button", { name: "保存" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(mocks.update).not.toHaveBeenCalled();
    expect(screen.getByText("その頃までに貯めておく!")).toBeTruthy();
  });

  it("直せなかったら、その場で知らせて入力を残す", async () => {
    mocks.update.mockRejectedValue(new Error("通信できません"));
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "自分のコメントを直す" }));
    fireEvent.change(screen.getByLabelText("コメントを直す"), { target: { value: "直した文" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect((await screen.findByRole("alert")).textContent).toContain("通信できません");
    expect((screen.getByLabelText("コメントを直す") as HTMLTextAreaElement).value).toBe("直した文");
    expect(mocks.reload).not.toHaveBeenCalled();
  });

  it("確認してから消し、読み直す。キャンセルなら消さない", async () => {
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "自分のコメントを消す" }));
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(mocks.remove).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "自分のコメントを消す" }));
    expect(screen.getByText("このコメントを消しますか?元に戻せません。")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "消す" }));
    await waitFor(() => expect(mocks.reload).toHaveBeenCalled());
    expect(mocks.remove).toHaveBeenCalledWith("c2");
  });

  it("消せなかったら知らせる", async () => {
    mocks.remove.mockRejectedValue(new Error("通信できません"));
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "自分のコメントを消す" }));
    fireEvent.click(screen.getAllByRole("button", { name: "消す" }).at(-1)!);
    expect((await screen.findByRole("alert")).textContent).toContain("通信できません");
    expect(mocks.reload).not.toHaveBeenCalled();
  });
});

describe("CommentSection(通信できないとき。SPEC §11 Y59)", () => {
  afterEach(() => setOffline(false));

  it("送る・直す・消すを押せなくして、理由を出す。コメントは読める", () => {
    setOffline(true);
    renderSection();
    expect(screen.getByText("ホテルはミラコスタがいいな〜")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "コメント" }), { target: { value: "書きかけ" } });
    expect((screen.getByRole("button", { name: "送る" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "自分のコメントを直す" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "自分のコメントを消す" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("通信できないため、いまは使えません")).toBeTruthy();
  });
});
