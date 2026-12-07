import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ remove: vi.fn(), replace: vi.fn() }));
vi.mock("@/lib/db/dreams", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/dreams")>()),
  deleteDream: mocks.remove,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { DreamDetail } from "./DreamDetail";
import { loadDreamDraft, saveDreamDraft } from "@/lib/dreamDraft";
import { UNDECIDED, type Dream } from "@/lib/dreams";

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

  it("確認してから削除し、一覧へ戻る。そのゆめの下書きも消す", async () => {
    mocks.remove.mockResolvedValue(undefined);
    saveDreamDraft("u-papa", "d1", { form: { ...dream, when: dream.when }, savedAt: "" });
    renderDetail();
    fireEvent.click(screen.getByRole("button", { name: "このゆめを削除する" }));
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(mocks.remove).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "このゆめを削除する" }));
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/"));
    expect(mocks.remove).toHaveBeenCalledWith("d1");
    expect(loadDreamDraft("u-papa", "d1")).toBeNull();
  });

  it("削除に失敗したら知らせ、画面に残る", async () => {
    mocks.remove.mockRejectedValue(new Error("通信できません"));
    renderDetail();
    fireEvent.click(screen.getByRole("button", { name: "このゆめを削除する" }));
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    expect((await screen.findByRole("alert")).textContent).toContain("通信できません");
    expect(mocks.replace).not.toHaveBeenCalled();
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
    expect(screen.getByRole("status").textContent).toContain("写真2枚");
    expect(screen.getByLabelText("写真とリンクを読み込んでいます")).toBeTruthy();
  });
});
