import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ remove: vi.fn(), unfulfill: vi.fn(), replace: vi.fn() }));
vi.mock("@/lib/db/dreams", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/dreams")>()),
  deleteDream: mocks.remove,
  unfulfillDream: mocks.unfulfill,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { DreamDetail } from "./DreamDetail";
import { loadCommentDraft, loadDreamDraft, loadFulfillDraft, saveCommentDraft, saveDreamDraft, saveFulfillDraft } from "@/lib/dreamDraft";
import { UNDECIDED, type Dream } from "@/lib/dreams";
import { setOffline } from "@/lib/offlineState";
import { commitDreamDelete, takeDreamDeleteHandoff } from "@/lib/pendingDreamDelete";
import { act } from "@testing-library/react";

const dream: Dream = {
  id: "d1",
  createdBy: "u-mama",
  title: "老後は海の近くに住みたい",
  memo: "小さな庭のある家",
  label: "self",
  when: { ...UNDECIDED, kind: "age", age: 65, userId: "u-mama" },
  color: null,
  emoji: "🏖️",
  fulfilledOn: null,
  fulfilledNote: null,
  createdAt: "2026-01-01T00:00:00Z",
};

function renderDetail() {
  render(
    <DreamDetail
      dream={dream}
      people={[{ kind: "user", id: "u-mama", name: "ママ", birthYear: 1983, currentAge: 43 }]}
      names={new Map([["u-mama", "ママ"]])}
      me="u-papa"
      media={{ photos: [], links: [], urls: new Map() }}
    />,
  );
}

beforeEach(() => {
  mocks.remove.mockReset();
  mocks.unfulfill.mockReset();
  mocks.replace.mockReset();
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("DreamDetail", () => {
  it("中身を出す。「自分」のラベルは作った人の呼び名", () => {
    renderDetail();
    expect(screen.getByRole("heading", { name: "老後は海の近くに住みたい" })).toBeTruthy();
    expect(screen.getByText("ママが65歳 → 2048年ごろ")).toBeTruthy();
    expect(screen.getByText("ママ")).toBeTruthy();
    expect(screen.getByText("小さな庭のある家")).toBeTruthy();
  });

  it("確認してから一覧へ戻り、削除を一覧へ渡す(一覧で「元に戻す」を出してから確定する。#517)", async () => {
    mocks.remove.mockResolvedValue(undefined);
    saveDreamDraft("u-papa", "d1", { form: { ...dream, when: dream.when }, savedAt: "" });
    saveCommentDraft("u-papa", "d1", "書きかけのコメント");
    renderDetail();
    fireEvent.click(screen.getByRole("button", { name: "このゆめを削除する" }));
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(takeDreamDeleteHandoff()).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "このゆめを削除する" }));
    expect(screen.getByRole("alertdialog").textContent).not.toContain("元に戻せません");
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/"));
    // まだ消さない(一覧の「元に戻す」が消えるまで待つ)。
    expect(mocks.remove).not.toHaveBeenCalled();
    const request = takeDreamDeleteHandoff();
    expect(request).toEqual({ id: "d1", title: dream.title, me: "u-papa" });

    // 確定すると、ゆめとその下書きを消す。
    await commitDreamDelete(request!);
    expect(mocks.remove).toHaveBeenCalledWith("d1");
    expect(loadDreamDraft("u-papa", "d1")).toBeNull();
    expect(loadCommentDraft("u-papa", "d1")).toBe("");
  });

  it("写真を並べ、押すと画面いっぱいに拡大する。前後へ移れ、閉じられる", () => {
    const photo = (id: string) => ({ id, itemId: "d1", path: `u/d1/${id}.jpg`, width: 10, height: 10, forFulfilled: false });
    render(
      <DreamDetail
        dream={dream}
        people={[]}
        names={new Map()}
        me="u-papa"
        media={{
          photos: [photo("p1"), photo("p2")],
          links: [
            { id: "l1", url: "https://example.com/a", title: "公式サイト" },
            { id: "l2", url: "https://example.com/b", title: null },
          ],
          urls: new Map([
            ["u/d1/p1.jpg", "https://s/p1"],
            ["u/d1/p2.jpg", "https://s/p2"],
          ]),
        }}
      />,
    );
    const official = screen.getByRole("link", { name: "公式サイト" });
    expect(official.getAttribute("href")).toBe("https://example.com/a");
    expect(official.getAttribute("target")).toBe("_blank");
    expect(official.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByRole("link", { name: "https://example.com/b" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "写真1を大きく見る" }));
    const viewer = screen.getByRole("dialog", { name: "写真 1/2" });
    expect(viewer.querySelector("img")!.getAttribute("src")).toBe("https://s/p1");
    expect(screen.queryByRole("button", { name: "前の写真" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "次の写真" }));
    expect(screen.getByRole("dialog", { name: "写真 2/2" }).querySelector("img")!.getAttribute("src")).toBe("https://s/p2");
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(screen.getByRole("dialog", { name: "写真 1/2" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("保存のあとに知らせることがあれば出す", () => {
    render(
      <DreamDetail
        dream={dream}
        people={[]}
        names={new Map()}
        me="u-papa"
        media={null}
        notice="ゆめは保存しましたが、写真2枚を保存できませんでした。"
      />,
    );
    // 写真の読み込み中の枠も role="status"(#541)なので、知らせの帯は文言で探す。
    expect(screen.getAllByRole("status").some((el) => el.textContent?.includes("写真2枚"))).toBe(true);
    expect(screen.getByRole("status", { name: "写真とリンクを読み込んでいます" }).getAttribute("aria-busy")).toBe("true");
  });

  it("本文にも「✏️ 直す」があり、直す画面へ移る(高さ44px以上。#583)", () => {
    renderDetail();
    const edit = screen.getByRole("link", { name: "✏️ 直す" });
    expect(edit.getAttribute("href")).toBe("/edit?id=d1");
    expect(edit.className).toContain("min-h-11");
  });

  it("まだ叶っていなければ「🎉 叶った!」から叶った画面へ。戻すボタンは出さない", () => {
    renderDetail();
    expect(screen.getByRole("link", { name: "🎉 叶った!" }).getAttribute("href")).toBe("/fulfill?id=d1");
    expect(screen.queryByRole("button", { name: "まだ叶っていないに戻す" })).toBeNull();
    expect(screen.queryByRole("region", { name: "叶った" })).toBeNull();
  });
});

describe("DreamDetail(叶ったゆめ)", () => {
  const photo = (id: string, forFulfilled: boolean) => ({ id, itemId: "d1", path: `u/d1/${id}.jpg`, width: 10, height: 10, forFulfilled });
  const fulfilled: Dream = { ...dream, fulfilledOn: "2026-08-10", fulfilledNote: "海が見える家に引っ越した!" };

  function renderFulfilled(onChanged = vi.fn()) {
    render(
      <DreamDetail
        dream={fulfilled}
        people={[]}
        names={new Map()}
        me="u-papa"
        media={{
          photos: [photo("p1", false), photo("f1", true)],
          links: [],
          urls: new Map([
            ["u/d1/p1.jpg", "https://s/p1"],
            ["u/d1/f1.jpg", "https://s/f1"],
          ]),
        }}
        onChanged={onChanged}
      />,
    );
    return onChanged;
  }

  it("タイトルの下に、叶った日・感想・感想の写真を出す。写真は分けて拡大する", () => {
    renderFulfilled();
    const box = screen.getByRole("region", { name: "叶った" });
    expect(box.textContent).toContain("🎉 2026年8月10日に叶った");
    expect(box.textContent).toContain("海が見える家に引っ越した!");
    expect(screen.getByRole("link", { name: "感想を直す" }).getAttribute("href")).toBe("/fulfill?id=d1");
    expect(screen.queryByRole("link", { name: "🎉 叶った!" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "叶ったときの写真1を大きく見る" }));
    expect(screen.getByRole("dialog", { name: "写真 1/1" }).querySelector("img")!.getAttribute("src")).toBe("https://s/f1");
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    fireEvent.click(screen.getByRole("button", { name: "写真1を大きく見る" }));
    expect(screen.getByRole("dialog", { name: "写真 1/1" }).querySelector("img")!.getAttribute("src")).toBe("https://s/p1");
  });

  it("確認してから「まだ叶っていない」に戻し、読み直す。叶った画面の下書きも消す", async () => {
    mocks.unfulfill.mockResolvedValue(undefined);
    saveFulfillDraft("u-papa", "d1", { on: "2026-08-10", note: "x", savedAt: "" });
    const onChanged = renderFulfilled();
    fireEvent.click(screen.getByRole("button", { name: "まだ叶っていないに戻す" }));
    expect(screen.getByText(/叶った日と感想、叶ったときの写真が消え/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "戻す" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mocks.unfulfill).toHaveBeenCalledWith("d1");
    expect(loadFulfillDraft("u-papa", "d1")).toBeNull();
  });

  it("戻せなかったら知らせる", async () => {
    mocks.unfulfill.mockRejectedValue(new Error("通信できません"));
    const onChanged = renderFulfilled();
    fireEvent.click(screen.getByRole("button", { name: "まだ叶っていないに戻す" }));
    fireEvent.click(screen.getByRole("button", { name: "戻す" }));
    expect((await screen.findByRole("alert")).textContent).toContain("通信できません");
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("コメント欄は、「叶った!」の下・削除の上に出す", () => {
    render(
      <DreamDetail
        dream={dream}
        people={[]}
        names={new Map()}
        me="u-papa"
        media={{ photos: [], links: [], urls: new Map() }}
        comments={<section aria-label="コメント">コメント欄</section>}
      />,
    );
    const fulfill = screen.getByRole("link", { name: "🎉 叶った!" });
    const comments = screen.getByRole("region", { name: "コメント" });
    const remove = screen.getByRole("button", { name: "このゆめを削除する" });
    expect(fulfill.compareDocumentPosition(comments) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(comments.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("DreamDetail(通信できないとき。SPEC §11 Y59)", () => {
  afterEach(() => setOffline(false));

  it("「叶った!」と削除は押せず、理由を出す。帯は banner で出せる", () => {
    render(
      <DreamDetail
        dream={dream}
        people={[]}
        names={new Map()}
        me="u-papa"
        media={{ photos: [], links: [], urls: new Map() }}
        banner={<p>帯</p>}
      />,
    );
    expect(screen.getByText("帯")).toBeTruthy();
    expect(screen.queryByText("通信できないため、いまは使えません")).toBeNull();
    expect(screen.getByRole("link", { name: "✏️ 直す" })).toBeTruthy();
    act(() => setOffline(true));
    expect(screen.queryByRole("link", { name: /叶った/ })).toBeNull();
    // 本文の「直す」も、通信できないときは出さない(ヘッダーと同じ。#583)。
    expect(screen.queryByRole("link", { name: "✏️ 直す" })).toBeNull();
    expect((screen.getByRole("button", { name: /叶った/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "このゆめを削除する" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("通信できないため、いまは使えません")).toBeTruthy();
  });
});
